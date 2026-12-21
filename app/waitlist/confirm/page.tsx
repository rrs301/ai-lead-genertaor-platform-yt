import { WaitlistAction } from "@/components/app/landing/waitlist-action";

export const metadata = { title: "Confirm early access | FlowMuse", robots: { index: false, follow: false } };

export default function ConfirmWaitlistPage() {
  return <main className="grid min-h-[80dvh] place-items-center bg-black px-5 text-white"><section className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#0b0b0b] p-8"><p className="text-xs font-bold tracking-[.18em] text-[#C3F432]">FLOWMUSE · EARLY ACCESS</p><h1 className="mt-4 text-3xl font-semibold tracking-tight">Confirm your email</h1><p className="mt-3 leading-7 text-zinc-400">Confirm your address to join the FlowMuse early-access list. This link can only be used once and expires after 48 hours.</p><WaitlistAction action="confirm" /></section></main>;
}
