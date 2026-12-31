#!/usr/bin/env node
/**
 * You.com Inference Router — list the models available to YOUR key.
 *
 *   npm run youcom:models
 *
 * Reads YDC_API_KEY from the environment or .env.local (never prints it) and
 * calls GET {YOU_BASE_URL||https://api.you.com/v1}/models with a 15s timeout.
 * This is the only live You.com call the repo ships; it is billed as a plain
 * API request by your account (model listing is not a completion).
 *
 * Exits 0 on success (even for an empty list), 1 on auth/config failure,
 * 2 on a transient/network failure.
 */
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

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

const fileEnv = loadEnvFile(join(root, ".env.local"));
const key = process.env.YDC_API_KEY || fileEnv.YDC_API_KEY;
const baseURL = (process.env.YOU_BASE_URL || fileEnv.YOU_BASE_URL || "https://api.you.com/v1").replace(/\/+$/, "");

if (!key) {
  console.error("YDC_API_KEY is not set (env or .env.local) — nothing to query.");
  process.exit(1);
}

try {
  const res = await fetch(`${baseURL}/models`, {
    method: "GET",
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
    headers: { authorization: `Bearer ${key}`, accept: "application/json" },
  });
  if (res.status === 401 || res.status === 403) {
    // Status only — never echo headers or the response body (may echo the key).
    console.error(`You.com rejected the key (HTTP ${res.status}). Check YDC_API_KEY.`);
    process.exit(1);
  }
  if (!res.ok) {
    console.error(`Model listing failed: HTTP ${res.status} (transient?). Try again later.`);
    process.exit(2);
  }
  const data = await res.json();
  const models = Array.isArray(data?.data) ? data.data : [];
  if (!models.length) {
    console.log("The key is valid but the router reports no models.");
    process.exit(0);
  }
  console.log(`${models.length} model(s) available to this key:\n`);
  const idW = Math.max(2, ...models.map((m) => String(m.id ?? "").length));
  for (const m of models) {
    const caps = Array.isArray(m?.capabilities?.input) ? m.capabilities.input.join(",") : "-";
    const maxIn = Number.isFinite(m?.max_input_tokens) ? `ctx ${m.max_input_tokens}` : "ctx -";
    const maxOut = Number.isFinite(m?.max_tokens) ? `out ${m.max_tokens}` : "out -";
    console.log(
      `${String(m.id ?? "").padEnd(idW)}  ${String(m.display_name ?? "").padEnd(28).slice(0, 28)}  ${maxIn}  ${maxOut}  in: ${caps}`
    );
  }
  console.log("\nUse an id with AI_ROUTE_<TASK>=youcom:<id> (see .env.example).");
} catch (err) {
  console.error(`Model listing failed: ${err?.message ?? err}`);
  process.exit(2);
}
