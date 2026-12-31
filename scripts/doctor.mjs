#!/usr/bin/env node
/**
 * Flowmuse doctor — one command that answers "is my environment launch-ready?"
 *
 *   npm run doctor        local dev requirements
 *   npm run doctor:prod   production requirements (+ jobs, email, monitoring)
 *   --strict              warnings also fail (exit 1)
 *
 * It only prints variable NAMES and OK/MISSING status — never secret values.
 * Reads real environment first, then .env.local, then .env.
 */
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = new Set(process.argv.slice(2));
const PROD = args.has("--prod");
const STRICT = args.has("--strict");

function loadEnvFile(file) {
  if (!existsSync(file)) return {};
  const out = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)?$/);
    if (!m) continue;
    let v = (m[2] ?? "").trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[m[1]] = v;
  }
  return out;
}

const env = { ...loadEnvFile(join(root, ".env")), ...loadEnvFile(join(root, ".env.local")), ...process.env };
const isLocalEnvFile = existsSync(join(root, ".env.local")) || existsSync(join(root, ".env"));

const PLACEHOLDER = /your_password|example\.com|placeholder|build-secret|ep-example|localhost:5432\/build/i;
const get = (key) => env[key]?.trim() || "";
function status(key) {
  const v = get(key);
  if (!v) return "missing";
  if (PLACEHOLDER.test(v)) return "placeholder";
  return "ok";
}

let failures = 0;
let warnings = 0;
const line = (mark, text) => console.log(`  ${mark} ${text}`);
function check(key, { required = false, note = "" } = {}) {
  const s = status(key);
  if (s === "ok") line("✓", `${key}${note ? ` — ${note}` : ""}`);
  else if (s === "placeholder") {
    warnings++;
    line("! ", `${key} looks like a placeholder value${note ? ` (${note})` : ""}`);
  } else {
    if (required) failures++;
    else warnings++;
    line(required ? "✗" : "! ", `${key} is MISSING${note ? ` — ${note}` : ""}`);
  }
  return s;
}
function checkAnyOf(keys, opts = {}) {
  const found = keys.find((k) => status(k) === "ok");
  if (found) {
    line("✓", `Any of ${keys.join(" / ")} — using ${found}`);
    return found;
  }
  if (opts.required) failures++;
  else warnings++;
  line(opts.required ? "✗" : "! ", `None of ${keys.join(" / ")} set${opts.note ? ` — ${opts.note}` : ""}`);
  return null;
}
function group(title) {
  console.log(`\n${title}`);
}
function warn(text) {
  warnings++;
  line("! ", text);
}

// ---- Feature flags (code state, not env) ----
group("Feature flags");
let deepFlag = "unknown";
try {
  const src = readFileSync(join(root, "lib/plans-config.ts"), "utf8");
  const m = src.match(/DEEP_SEARCH_ENABLED\s*=\s*(true|false)/);
  if (m) deepFlag = m[1];
} catch {}
console.log(
  deepFlag === "false"
    ? "  Deep search / cloud computer agent: PAUSED (Coming Soon) — intended for launch."
    : deepFlag === "true"
      ? "  Deep search / cloud computer agent: ENABLED in code."
      : "  Deep search flag: could not be read from lib/plans-config.ts."
);
if (deepFlag === "true") {
  check("ENABLE_CLOUD_COMPUTER", { required: true, note: 'set to "true" to relaunch the computer agent' });
  check("COMPUTERS_API_URL", { required: true });
  check("COMPUTERS_API_KEY", { required: true });
} else if (get("ENABLE_CLOUD_COMPUTER") === "true") {
  warn("ENABLE_CLOUD_COMPUTER=true but DEEP_SEARCH_ENABLED=false — computer stays off until both are on.");
}

// ---- Required to run at all ----
group("Required to run the app");
check("DATABASE_URL", { required: true, note: "pooled Neon URL (-pooler) for app traffic" });
check("DIRECT_URL", { required: true, note: "direct Neon URL for migrations (npm run db:migrate)" });
check("NEON_AUTH_BASE_URL", { required: true, note: "Neon Console → project → Auth" });
check("NEON_AUTH_COOKIE_SECRET", { required: true, note: "32+ random chars" });
check("REQUESTY_API_KEY", { required: true, note: "AI gateway — without it no business analysis or lead runs" });
const appUrlKey = checkAnyOf(["APP_URL", "NEXT_PUBLIC_APP_URL", "NEXT_PUBLIC_SITE_URL"], {
  required: true,
  note: "public base URL (CloudHike callbacks, emails, invites)",
});
if (appUrlKey && PROD && /localhost|127\.0\.0\.1/.test(get(appUrlKey))) {
  failures++;
  line("✗", `${appUrlKey} points at localhost — production callbacks will never arrive`);
}

// ---- Required to sell ----
group("Required to sell plans (Bachs)");
check("BACHS_API_KEY", { required: PROD, note: "sandbox key locally, live key in production" });
const products = [
  "BACHS_STARTER_MONTHLY_PRODUCT_ID",
  "BACHS_STARTER_YEARLY_PRODUCT_ID",
  "BACHS_GROWTH_MONTHLY_PRODUCT_ID",
  "BACHS_GROWTH_YEARLY_PRODUCT_ID",
  "BACHS_AGENCY_MONTHLY_PRODUCT_ID",
  "BACHS_AGENCY_YEARLY_PRODUCT_ID",
  "BACHS_TOPUP_5_PRODUCT_ID",
  "BACHS_TOPUP_15_PRODUCT_ID",
  "BACHS_TOPUP_40_PRODUCT_ID",
];
for (const p of products) check(p, { required: PROD, note: "missing = that exact checkout fails" });
check("BACHS_WEBHOOK_SECRET", { required: PROD, note: "without it paid upgrades never sync" });
check("BACHS_CHECKOUT_SUCCESS_URL", { note: "public HTTPS URL (never localhost)" });
check("BACHS_CHECKOUT_CANCEL_URL", { note: "public HTTPS URL (never localhost)" });

// ---- Background jobs ----
group(PROD ? "Required for background jobs in production (CloudHike Jobs)" : "Background jobs (production only — local runs in-process)");
check("JOBS_API_URL", { required: PROD, note: "CloudHike Jobs API; without it prod runs use the local after() runner" });
check("JOBS_API_KEY", { required: PROD, note: "also signs CloudHike callbacks to /api/jobs/*" });
if (PROD) check("CRON_SECRET", { note: "fallback Bearer auth for /api/jobs/billing-reconcile and /api/jobs/dunning" });

// ---- Email, monitoring, admin ----
group("Email, monitoring & admin");
check("RESEND_API_KEY", { required: PROD, note: "in-app notification emails" });
check("RESEND_FROM_EMAIL", { required: PROD, note: "must be on a verified Resend domain" });
check("NEXT_PUBLIC_SENTRY_DSN", { note: "error monitoring + in-app feedback form; hidden without it" });
check("ADMIN_EMAILS", { note: "your email here unlocks /admin/billing" });

// ---- Optional enhancements ----
group("Optional enhancements (feature stays off / falls back without these)");
for (const [key, note] of [
  ["TAVILY_API_KEY", "paid-quality web search; falls back to DuckDuckGo HTML"],
  ["YDC_API_KEY", "You.com Inference Router + Web Search API (opt-in via AI_ROUTE_* / YOUCOM_* switches)"],
  ["HUNTER_API_KEY", "email finder fallback"],
  ["REDDIT_CLIENT_ID", "Reddit search fallback when public JSON is blocked"],
  ["GITHUB_TOKEN", "higher GitHub search rate limits"],
  ["COMPOSIO_API_KEY", "CRM/Sheets/Notion/Slack/Gmail integrations"],
  ["COMPOSIO_WEBHOOK_SECRET", "integration webhook verification"],
  ["ALLOW_PLAN_TOGGLE", "plan switcher on test deployments (leave false in public prod)"],
]) {
  check(key, { note });
}

console.log("\n" + "=".repeat(60));
if (!isLocalEnvFile && Object.keys(process.env).length > 0) {
  console.log("Note: no .env / .env.local found — values above come from the shell environment only.");
}
if (failures > 0) {
  console.log(`✗ ${failures} required variable(s) missing${PROD ? " for production" : ""}. Fix those before launch.`);
  process.exit(1);
}
if (warnings > 0 && STRICT) {
  console.log(`✗ ${warnings} warning(s) in --strict mode.`);
  process.exit(1);
}
console.log(
  `✓ Launch essentials present.${warnings ? ` ${warnings} warning(s) above — check before launch (npm run doctor${PROD ? "" : ":prod"}).` : ""}`
);
