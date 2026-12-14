/**
 * Resolve a post-authentication `next`/`continueTo` value to a same-origin
 * path. Rejects protocol-relative forms (`//evil`, `/\evil`) and any
 * backslash, which browsers/routers can resolve off-origin.
 */
export function safeContinuePath(value: string | null | undefined): string {
  if (!value) return "/dashboard";
  const trimmed = value.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return "/dashboard";
  }
  try {
    const url = new URL(trimmed, "https://flowmuse.invalid");
    if (url.origin !== "https://flowmuse.invalid") return "/dashboard";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/dashboard";
  }
}
