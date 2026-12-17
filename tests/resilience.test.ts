import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CircuitOpenError,
  HttpStatusError,
  getBreaker,
  isTransient,
  parseRetryAfter,
  withResilience,
  withRetry,
} from "../lib/resilience";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const transient = (message = "fetch failed") => Object.assign(new Error(message), { code: "ECONNRESET" });

describe("isTransient", () => {
  it("classifies transient and permanent faults", () => {
    assert.equal(isTransient(new HttpStatusError(503, "HTTP 503")), true);
    assert.equal(isTransient(new HttpStatusError(429, "HTTP 429")), true);
    assert.equal(isTransient(new HttpStatusError(404, "HTTP 404")), false);
    assert.equal(isTransient(transient()), true);
    assert.equal(isTransient(Object.assign(new Error("slow"), { name: "TimeoutError" })), true);
    assert.equal(isTransient(Object.assign(new Error("gone"), { name: "AbortError" })), false);
    assert.equal(isTransient(new Error("DuckDuckGo bot check")), false);
    assert.equal(isTransient(new TypeError("fetch failed")), true);
    assert.equal(isTransient(null), false);
  });

  it("looks through fetch's wrapped cause", () => {
    const err = Object.assign(new TypeError("fetch failed"), {
      cause: Object.assign(new Error("connect"), { code: "ECONNREFUSED" }),
    });
    assert.equal(isTransient(err), true);
  });
});

describe("parseRetryAfter", () => {
  it("parses seconds and rejects nonsense", () => {
    assert.equal(parseRetryAfter("3"), 3000);
    assert.equal(parseRetryAfter(null), undefined);
    assert.equal(parseRetryAfter("not-a-date"), undefined);
    assert.ok((parseRetryAfter(new Date(Date.now() + 5_000).toUTCString()) ?? -1) > 0);
  });
});

describe("withRetry", () => {
  it("retries transient failures until success", async () => {
    let attempts = 0;
    const result = await withRetry(
      async () => {
        attempts++;
        if (attempts < 3) throw transient();
        return "ok";
      },
      { retries: 3, baseDelayMs: 1, maxDelayMs: 2 }
    );
    assert.equal(result, "ok");
    assert.equal(attempts, 3);
  });

  it("does not retry non-transient errors", async () => {
    let attempts = 0;
    await assert.rejects(
      withRetry(
        async () => {
          attempts++;
          throw new HttpStatusError(404, "HTTP 404 from x");
        },
        { retries: 3, baseDelayMs: 1 }
      ),
      /HTTP 404/
    );
    assert.equal(attempts, 1);
  });

  it("throws the last transient error when retries are exhausted", async () => {
    let attempts = 0;
    await assert.rejects(
      withRetry(
        async () => {
          attempts++;
          throw transient(`fail ${attempts}`);
        },
        { retries: 2, baseDelayMs: 1, maxDelayMs: 2 }
      ),
      /fail 3/
    );
    assert.equal(attempts, 3);
  });

  it("stops retrying as soon as the caller aborts", async () => {
    const controller = new AbortController();
    let attempts = 0;
    const pending = withRetry(
      async () => {
        attempts++;
        throw transient();
      },
      { retries: 5, baseDelayMs: 50, signal: controller.signal }
    );
    controller.abort();
    await assert.rejects(pending);
    assert.equal(attempts, 1);
  });

  it("reports each retry through onRetry", async () => {
    const delays: number[] = [];
    let attempts = 0;
    await withRetry(
      async () => {
        attempts++;
        if (attempts < 3) throw transient();
        return "ok";
      },
      { retries: 3, baseDelayMs: 1, maxDelayMs: 4, onRetry: (_err, _attempt, delayMs) => delays.push(delayMs) }
    );
    assert.equal(delays.length, 2);
    assert.ok(delays.every((d) => d >= 1 && d <= 4));
  });
});

describe("circuit breaker via withResilience", () => {
  it("opens after consecutive transient failures and fails fast", async () => {
    const key = "test:opens";
    getBreaker(key, { failureThreshold: 2, resetMs: 60 });
    let calls = 0;
    const boom = async () => {
      calls++;
      throw transient();
    };

    await assert.rejects(withResilience(key, boom, { retries: 0 }));
    await assert.rejects(withResilience(key, boom, { retries: 0 }));
    assert.equal(calls, 2);
    assert.equal(getBreaker(key).state, "open");

    // Fail-fast: the function must not run while the breaker is open.
    await assert.rejects(withResilience(key, boom, { retries: 0 }), CircuitOpenError);
    assert.equal(calls, 2);

    // After the reset window a probe runs; success closes the breaker.
    await sleep(100);
    const ok = await withResilience(
      key,
      async () => {
        calls++;
        return "recovered";
      },
      { retries: 0 }
    );
    assert.equal(ok, "recovered");
    assert.equal(getBreaker(key).state, "closed");
    assert.equal(calls, 3);
  });

  it("re-opens when the half-open probe fails", async () => {
    const key = "test:reopens";
    getBreaker(key, { failureThreshold: 1, resetMs: 40 });
    await assert.rejects(
      withResilience(key, async () => {
        throw transient();
      }, { retries: 0 })
    );
    assert.equal(getBreaker(key).state, "open");

    await sleep(80);
    await assert.rejects(
      withResilience(key, async () => {
        throw transient();
      }, { retries: 0 })
    );
    assert.equal(getBreaker(key).state, "open");

    // Still failing fast during the new open window.
    await assert.rejects(
      withResilience(key, async () => {
        throw new Error("should not run");
      }, { retries: 0 }),
      CircuitOpenError
    );
  });

  it("stays closed on non-transient errors", async () => {
    const key = "test:business-errors";
    getBreaker(key, { failureThreshold: 1, resetMs: 40 });
    for (let i = 0; i < 3; i++) {
      await assert.rejects(
        withResilience(key, async () => {
          throw new HttpStatusError(404, "HTTP 404");
        }, { retries: 0 }),
        /HTTP 404/
      );
    }
    assert.equal(getBreaker(key).state, "closed");
    const ok = await withResilience(key, async () => "yes", { retries: 0 });
    assert.equal(ok, "yes");
  });
});
