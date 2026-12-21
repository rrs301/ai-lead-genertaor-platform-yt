"use client";

import { useEffect, useState } from "react";

type Data = {
  totals: { total: number; confirmed: number; pending: number; unsubscribed: number };
  growth: { month: string; signups: number }[];
  campaign: { status: string; startedAt: string; completedAt: string | null } | null;
};

export function AdminWaitlistDashboard() {
  const [data, setData] = useState<Data | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const response = await fetch("/api/waitlist/admin", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? "Could not load waitlist.");
    setData(result);
  }
  useEffect(() => {
    let active = true;
    void fetch("/api/waitlist/admin", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Could not load waitlist.");
        if (active) setData(result);
      })
      .catch((error: unknown) => { if (active) setMessage(error instanceof Error ? error.message : "Could not load waitlist."); });
    return () => { active = false; };
  }, []);

  async function startCampaign() {
    if (!window.confirm("Queue the one-time launch announcement for every confirmed subscriber? This action cannot be repeated.")) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/waitlist/admin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "send_launch_announcement" }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not start campaign.");
      setMessage(result.message);
      await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not start campaign."); }
    finally { setBusy(false); }
  }

  const cards = data ? [["Total signups", data.totals.total], ["Confirmed", data.totals.confirmed], ["Pending confirmation", data.totals.pending], ["Unsubscribed", data.totals.unsubscribed]] as const : [];
  const max = Math.max(1, ...(data?.growth.map((point) => point.signups) ?? []));

  return <div className="space-y-8">
    <header className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[.18em] text-lime-300">Admin</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Launch waitlist</h1><p className="mt-2 text-sm text-muted-foreground">Consent-based early-access subscribers and launch delivery.</p></div><a href="/api/waitlist/admin?format=csv" className="rounded-lg border px-4 py-2 text-sm font-medium transition hover:border-lime-400 hover:text-lime-300">Export confirmed CSV</a></header>
    {message && <p role="status" className="rounded-lg border p-3 text-sm">{message}</p>}
    {data ? <>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Waitlist totals">{cards.map(([label, value]) => <article key={label} className="rounded-xl border bg-card p-5"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-3 text-3xl font-semibold">{value.toLocaleString()}</p></article>)}</section>
      <section className="rounded-xl border bg-card p-5"><h2 className="text-lg font-semibold">Signup growth over time</h2>{data.growth.length ? <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">{data.growth.map((point) => <div key={point.month} className="min-w-0"><div className="flex h-28 items-end rounded-md bg-muted/40 p-2"><div title={`${point.signups} signups`} className="w-full rounded-sm bg-[#C3F432]" style={{ height: `${Math.max(6, point.signups / max * 100)}%` }} /></div><p className="mt-2 truncate text-xs text-muted-foreground">{point.month}</p><p className="text-sm font-medium">{point.signups.toLocaleString()}</p></div>)}</div> : <p className="mt-4 text-sm text-muted-foreground">No signups yet.</p>}</section>
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-5"><div><h2 className="font-semibold">Launch announcement</h2><p className="mt-1 text-sm text-muted-foreground">{data.campaign ? `Status: ${data.campaign.status}` : "Not queued"}. Only confirmed, subscribed addresses are included.</p></div><button type="button" onClick={startCampaign} disabled={busy || !!data.campaign} className="rounded-lg bg-[#C3F432] px-4 py-2.5 text-sm font-semibold text-black transition hover:bg-lime-300 disabled:cursor-not-allowed disabled:opacity-50">{data.campaign ? "Announcement queued" : busy ? "Queuing…" : "Queue launch announcement"}</button></section>
    </> : !message && <p className="text-sm text-muted-foreground">Loading waitlist…</p>}
  </div>;
}
