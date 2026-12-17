import "server-only";

/**
 * Self-healing primitives for outbound calls (Phase 1 of the resilience plan):
 *
 *  - withRetry:      exponential backoff + equal jitter for transient faults,
 *                    optionally bounded by a totalBudgetMs watchdog.
 *  - CircuitBreaker: fail fast while a dependency is down, then probe for recovery.
 *  - withResilience: both composed — retry runs *inside* the breaker, so the
 *                    breaker only sees the final outcome of an operation.
 *
 * Only *transient* faults (socket errors, timeouts, 408/425/429/5xx) are retried
 * or counted toward opening a breaker. Business errors (404, 400, bot checks) and
 * caller-initiated aborts pass straight through: a failing dependency must never
 * be "healed" by hiding a real error, and an aborted run is not a dependency
 * failure.
 *
 * Breakers are process-local by design (no external state). On serverless they
 * protect the warm instance and the current run — exactly where a down gateway
 * otherwise burns the whole job budget one hanging call at a time.
 */

/** Transient HTTP statuses: retry-worthy (and breaker-worthy). */
const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

/** Socket-level codes (Node/undici) that indicate a transient network fault. */
const TRANSIENT_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "EPIPE",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "ENETDOWN",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
  "UND_ERR_SOCKET",
  "UND_ERR_CLOSED",
]);

/** Message fallback for wrapped errors (fetch TypeError, OpenAI APIConnectionError…). */
const TRANSIENT_MESSAGE =
  /fetch failed|socket hang up|other side closed|connection (error|reset|refused|aborted)|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|getaddrinfo|network error|UND_ERR_/i;

/** Never wait longer than this on a Retry-After hint. */
const MAX_RETRY_AFTER_MS = 10_000;

export class HttpStatusError extends Error {
  readonly status: number;
  /** Parsed Retry-After header, when the server sent one. */
  readonly retryAfterMs?: number;

  constructor(status: number, message: string, retryAfterMs?: number) {
    super(message);
    this.name = "HttpStatusError";
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

export class CircuitOpenError extends Error {
  readonly key: string;
  readonly retryInMs: number;

  constructor(key: string, retryInMs: number) {
    super(`Circuit "${key}" is open after repeated failures; failing fast for another ${Math.max(1, Math.ceil(retryInMs / 1000))}s.`);
    this.name = "CircuitOpenError";
    this.key = key;
    this.retryInMs = retryInMs;
  }
}

/** Retry-After header → milliseconds (delta-seconds form or HTTP-date form). */
export function parseRetryAfter(header: string | null | undefined): number | undefined {
  if (!header) return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(header);
  if (!Number.isNaN(date)) return Math.max(0, date - Date.now());
  return undefined;
}

/** True when `err` looks like a transient dependency fault worth retrying. */
export function isTransient(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { name?: string; message?: string; status?: number; code?: string; cause?: unknown };
  if (e.name === "AbortError") return false; // caller cancelled — not a dependency signal
  if (e.name === "TimeoutError") return true; // dependency too slow
  if (typeof e.status === "number") return RETRYABLE_STATUS.has(e.status); // HttpStatusError, OpenAI SDK errors
  if (e.code && TRANSIENT_CODES.has(e.code)) return true;
  if (e.name === "APIConnectionError") return true;
  if (TRANSIENT_MESSAGE.test(e.message ?? "")) return true;
  // fetch wraps the real socket error in `cause`.
  const cause = e.cause;
  if (cause && typeof cause === "object" && cause !== err) {
    const c = cause as { name?: string; message?: string; code?: string };
    if (c.name === "AbortError") return false;
    if (c.name === "TimeoutError") return true;
    if (c.code && TRANSIENT_CODES.has(c.code)) return true;
    if (TRANSIENT_MESSAGE.test(c.message ?? "")) return true;
  }
  return false;
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message || err.name;
  return String(err);
}

/**
 * Surface a breaker trip where an operator will actually see it: a Sentry error
 * event (the project's alerting channel, when a DSN is configured) plus
 * console.error — Vercel log-based alerts can catch that too. Never throws:
 * alerting must not affect the failure path it is reporting.
 */
function alertCircuitOpen(key: string, detail: string) {
  console.error(`[resilience:${key}] ${detail}`);
  if (!process.env.SENTRY_DSN && !process.env.NEXT_PUBLIC_SENTRY_DSN) return;
  void import("@sentry/nextjs")
    .then((sentry) => sentry.captureMessage(`[resilience] "${key}": ${detail}`, "error"))
    .catch(() => {});
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!signal) {
      setTimeout(resolve, ms);
      return;
    }
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export type RetryOptions = {
  /** Extra attempts after the first. Default 2. */
  retries?: number;
  /** First backoff base in ms; attempt n waits ~base·2^(n-1), jittered. Default 400. */
  baseDelayMs?: number;
  /** Backoff cap in ms. Default 4000. */
  maxDelayMs?: number;
  /**
   * Hard wall-clock budget for the whole operation (all attempts + backoff).
   * `fn` receives a signal that fires at the deadline, so a hung attempt is cut
   * off — not just the gaps between attempts — and expiry throws a TimeoutError
   * (transient, so it counts toward opening the breaker). Only bounds attempts
   * that honour the signal they are given.
   */
  totalBudgetMs?: number;
  /** Caller cancellation: stops retrying immediately. */
  signal?: AbortSignal;
  /** Defaults to isTransient — non-transient errors are thrown at once. */
  isRetryable?: (err: unknown) => boolean;
  /** Observability hook (`attempt` is 1-based). */
  onRetry?: (err: unknown, attempt: number, delayMs: number) => void;
  /** Log prefix. Default "resilience". */
  label?: string;
};

/** Retries transient failures with exponential backoff + equal jitter.
 *  When `totalBudgetMs` is set, a watchdog bounds the whole operation: `fn`
 *  gets a signal that fires at the deadline and the retry loop never starts an
 *  attempt (or sleeps) that would outlive the budget. */
export async function withRetry<T>(fn: (signal?: AbortSignal) => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const {
    retries = 2,
    baseDelayMs = 400,
    maxDelayMs = 4_000,
    totalBudgetMs,
    signal,
    isRetryable = isTransient,
    onRetry,
    label = "resilience",
  } = opts;

  // Watchdog for the whole operation. It aborts with a TimeoutError reason, so a
  // hung attempt rejects with exactly the transient error the breaker counts.
  let timer: ReturnType<typeof setTimeout> | undefined;
  let watchdog: AbortController | undefined;
  let budgetErr: Error | undefined;
  if (totalBudgetMs != null) {
    budgetErr = new Error(`Operation exceeded its ${totalBudgetMs}ms time budget.`);
    budgetErr.name = "TimeoutError";
    watchdog = new AbortController();
    timer = setTimeout(() => watchdog?.abort(budgetErr), totalBudgetMs);
  }
  // What fn and the backoff sleep observe: caller cancellation and the watchdog.
  const stop: AbortSignal | undefined = watchdog ? (signal ? AbortSignal.any([signal, watchdog.signal]) : watchdog.signal) : signal;
  const startedAt = Date.now();

  try {
    for (let attempt = 0; ; attempt++) {
      if (signal?.aborted) throw signal.reason;
      if (watchdog?.signal.aborted) throw watchdog.signal.reason;
      try {
        return await fn(stop);
      } catch (err) {
        if (signal?.aborted) throw err; // caller cancelled — propagate its reason untouched
        if (watchdog?.signal.aborted) throw watchdog.signal.reason; // budget expired mid-attempt
        const remaining = retries - attempt;
        if (remaining <= 0 || !isRetryable(err)) throw err;
        const exp = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
        let delay = Math.round(exp / 2 + Math.random() * (exp / 2)); // equal jitter
        const retryAfter = err instanceof HttpStatusError ? err.retryAfterMs : undefined;
        if (retryAfter != null) delay = Math.min(Math.max(delay, retryAfter), MAX_RETRY_AFTER_MS);
        if (watchdog && budgetErr) {
          // Sleeping past the deadline only defers the same failure — fail now.
          if (delay >= totalBudgetMs! - (Date.now() - startedAt)) throw budgetErr;
        }
        console.warn(`[resilience:${label}] attempt ${attempt + 1}/${retries + 1} failed (${errorMessage(err)}); retrying in ${delay}ms`);
        onRetry?.(err, attempt + 1, delay);
        await sleep(delay, stop);
      }
    }
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export type BreakerState = "closed" | "open" | "half-open";

export type BreakerOptions = {
  /** Consecutive transient failures before opening. Default 5. */
  failureThreshold?: number;
  /** Open → half-open probe delay in ms. Default 30000. */
  resetMs?: number;
};

/**
 * Three-state breaker (closed → open → half-open → closed).
 * Only transient failures count toward opening; a business-level error means the
 * dependency answered, so it closes the breaker instead of holding it open.
 */
export class CircuitBreaker {
  readonly key: string;
  private readonly failureThreshold: number;
  private readonly resetMs: number;
  private currentState: BreakerState = "closed";
  private consecutiveFailures = 0;
  private openedAt = 0;
  private probing = false;
  private successes = 0;
  private failures = 0;
  private lastError: string | null = null;

  constructor(key: string, opts: BreakerOptions = {}) {
    this.key = key;
    this.failureThreshold = opts.failureThreshold ?? 5;
    this.resetMs = opts.resetMs ?? 30_000;
  }

  get state(): BreakerState {
    return this.currentState;
  }

  snapshot() {
    return {
      state: this.currentState,
      consecutiveFailures: this.consecutiveFailures,
      successes: this.successes,
      failures: this.failures,
      lastError: this.lastError,
    };
  }

  /** Runs `fn` unless the breaker is open (then fails fast with CircuitOpenError). */
  async exec<T>(fn: () => Promise<T>): Promise<T> {
    const now = Date.now();
    if (this.currentState === "open") {
      const elapsed = now - this.openedAt;
      if (elapsed < this.resetMs) throw new CircuitOpenError(this.key, this.resetMs - elapsed);
      this.currentState = "half-open";
      this.probing = true;
      console.warn(`[resilience:${this.key}] circuit half-open — probing the dependency`);
    } else if (this.probing) {
      // Only one trial request at a time; concurrent callers fail fast.
      throw new CircuitOpenError(this.key, this.resetMs);
    }

    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (err) {
      this.onFailure(err);
      throw err;
    }
  }

  private onSuccess() {
    if (this.currentState !== "closed") {
      console.warn(`[resilience:${this.key}] circuit closed — dependency recovered`);
    }
    this.successes++;
    this.consecutiveFailures = 0;
    this.currentState = "closed";
    this.probing = false;
    this.lastError = null;
  }

  private onFailure(err: unknown) {
    if (err instanceof Error && err.name === "AbortError") return; // caller cancelled
    this.failures++;
    this.lastError = errorMessage(err);
    if (!isTransient(err)) {
      // The dependency answered — a business-level error must not hold the breaker open.
      if (this.currentState !== "closed") {
        console.warn(`[resilience:${this.key}] circuit closed — dependency answered (${this.lastError})`);
      }
      this.consecutiveFailures = 0;
      this.currentState = "closed";
      this.probing = false;
      return;
    }
    this.consecutiveFailures++;
    if (this.currentState === "open") return; // a parallel failure after a trip keeps the original window
    if (this.currentState === "half-open" || this.consecutiveFailures >= this.failureThreshold) {
      this.currentState = "open";
      this.openedAt = Date.now();
      this.probing = false;
      alertCircuitOpen(
        this.key,
        `circuit opened after ${this.consecutiveFailures} consecutive failure(s) (${this.lastError}); failing fast for ${this.resetMs / 1000}s`
      );
    }
  }
}

const breakers = new Map<string, CircuitBreaker>();
const MAX_BREAKERS = 500;

export function getBreaker(key: string, opts?: BreakerOptions): CircuitBreaker {
  let breaker = breakers.get(key);
  if (!breaker) {
    // Per-host keys are theoretically unbounded; evict the oldest settled breaker first.
    if (breakers.size >= MAX_BREAKERS) {
      for (const [oldKey, old] of breakers) {
        if (old.state === "closed") {
          breakers.delete(oldKey);
          break;
        }
      }
    }
    breaker = new CircuitBreaker(key, opts);
    breakers.set(key, breaker);
  }
  return breaker;
}

export type ResilienceOptions = RetryOptions & {
  /** Applied only when the breaker for this key is first created. */
  breaker?: BreakerOptions;
};

/** Retry inside the circuit breaker: transient faults retried, open breaker fails fast. */
export function withResilience<T>(key: string, fn: (signal?: AbortSignal) => Promise<T>, opts: ResilienceOptions = {}): Promise<T> {
  const { breaker, ...retry } = opts;
  return getBreaker(key, breaker).exec(() => withRetry(fn, retry));
}

/** Per-key breaker states (for /api/health and tests). */
export function resilienceSnapshot(): Record<string, ReturnType<CircuitBreaker["snapshot"]>> {
  const out: Record<string, ReturnType<CircuitBreaker["snapshot"]>> = {};
  for (const [key, breaker] of breakers) out[key] = breaker.snapshot();
  return out;
}
