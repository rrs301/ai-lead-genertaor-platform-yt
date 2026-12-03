export const DRAFT_TONES = [
  { id: "helpful", label: "Helpful peer", instruction: "Warm, peer-to-peer tone. Lead with practical advice or a helpful perspective; mention the product softly at most once if relevant." },
  { id: "direct", label: "Direct founder", instruction: "Confident, candid founder-to-buyer tone. Get straight to why your product solves their exact problem with a clear, low-friction CTA." },
  { id: "concise", label: "Concise", instruction: "Ultra-short, punchy 2-3 sentence note with zero fluff or filler." },
  { id: "curious", label: "Curious", instruction: "Lead with a thoughtful diagnostic question about their current workflow before softly offering context." },
] as const;

export type DraftTone = (typeof DRAFT_TONES)[number]["id"];
export type DraftChannel = "replyComment" | "directMessage" | "coldEmail";

export function gmailComposeUrl(email: string, subject: string, body: string) {
  const params = new URLSearchParams({
    view: "cm",
    fs: "1",
    to: email,
    su: subject,
    body,
  });
  return `https://mail.google.com/mail/?${params.toString()}`;
}

export function mailtoComposeUrl(email: string, subject: string, body: string) {
  const params = new URLSearchParams({
    subject,
    body,
  });
  return `mailto:${encodeURIComponent(email)}?${params.toString()}`;
}
