import "server-only";
import OpenAI from "openai";
/**
 * Model requests go through Requesty using its OpenAI-compatible API. Server-only: the key never reaches the browser.
 *
 * Env:
 *   REQUESTY_API_KEY          required
 *   REQUESTY_BASE_URL         default https://router.requesty.ai/v1
 *   REQUESTY_MODEL            default moonshot/kimi-k3.1-pro
 *   REQUESTY_REASONING_EFFORT low | high | max (K3 only; default low)
 */

const DEFAULT_BASE_URL = "https://router.requesty.ai/v1";
const DEFAULT_MODEL = "moonshot/kimi-k3.1-pro";

export function kimiConfig() {
  const apiKey = process.env.REQUESTY_API_KEY;
  if (!apiKey) throw new Error("REQUESTY_API_KEY is not set");
  const effort = process.env.REQUESTY_REASONING_EFFORT;
  return {
    apiKey,
    baseURL: (process.env.REQUESTY_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, ""),
    model: process.env.REQUESTY_MODEL || DEFAULT_MODEL,
    reasoningEffort: (effort === "high" || effort === "max" ? effort : "low") as "low" | "high" | "max",
  };
}

let client: OpenAI | null = null;

export function kimi() {
  if (!client) {
    const { apiKey, baseURL } = kimiConfig();
    client = new OpenAI({ apiKey, baseURL, timeout: 120_000, maxRetries: 2 });
  }
  return client;
}

/** True for the K3 family, which rejects custom temperature/top_p and uses `reasoning_effort`. */
export function isK3(model: string) {
  return /kimi-k3/i.test(model);
}
