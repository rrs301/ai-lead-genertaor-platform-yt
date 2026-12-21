import { WaitlistAction } from "@/components/app/landing/waitlist-action";

export const metadata = { title: "Unsubscribe | FlowMuse", robots: { index: false, follow: false } };

export default async function UnsubscribeWaitlistPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const token = (await searchParams).token ?? "";
  return <main className="grid min-h-[80dvh] place-items-center bg-black px-5 text-white"><section className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#0b0b0b] p-8"><p className="text-xs font-bold tracking-[.18em] text-[#C3F432]">FLOWMUSE · EMAIL PREFERENCES</p><h1 className="mt-4 text-3xl font-semibold tracking-tight">Unsubscribe from launch updates</h1><p className="mt-3 leading-7 text-zinc-400">You can stop FlowMuse launch announcements and early-access emails at any time.</p>{token ? <WaitlistAction token={token} action="unsubscribe" /> : <p className="mt-6 text-sm text-zinc-400">This unsubscribe link is invalid.</p>}</section></main>;
}
