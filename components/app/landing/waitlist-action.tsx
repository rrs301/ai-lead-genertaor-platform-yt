"use client";

import { useState } from "react";

export function WaitlistAction({ token = "", action }: { token?: string; action: "confirm" | "unsubscribe" }) {
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  async function run() {
    const linkToken = token || new URLSearchParams(window.location.hash.slice(1)).get("token") || "";
    if (!linkToken) {
      setError(true);
      setMessage(action === "confirm" ? "This confirmation link is invalid or expired." : "This unsubscribe link is invalid.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/waitlist", { method: action === "confirm" ? "PUT" : "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: linkToken }) });
      const result = await response.json();
      setMessage(result.message ?? result.error ?? "Please try again.");
      setError(!response.ok);
      if (response.ok && action === "confirm") window.history.replaceState(null, "", window.location.pathname);
    } catch {
      setMessage("We could not update your preferences right now. Please try again.");
      setError(true);
    } finally { setBusy(false); }
  }
  return <div className="mt-6">
    {!message && <button onClick={run} disabled={busy} className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#C3F432] px-6 font-semibold text-black transition hover:-translate-y-0.5 hover:bg-[#d4ff4a] disabled:opacity-60">{busy ? "Please wait…" : action === "confirm" ? "Confirm my email" : "Unsubscribe"}</button>}
    {message && <p role="status" aria-live="polite" className={error ? "text-sm text-red-300" : "text-sm text-[#C3F432]"}>{message}</p>}
  </div>;
}
