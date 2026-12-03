import "server-only";
import { createHmac } from "node:crypto";
import type { UserJotUser } from "@/types/userjot";

export function userjotConfig() {
  const projectId = process.env.NEXT_PUBLIC_USERJOT_PROJECT_ID?.trim() || null;
  const boardUrl = process.env.NEXT_PUBLIC_USERJOT_BOARD_URL?.trim() || null;
  return { projectId, boardUrl };
}

/**
 * Signs the user's stable ID with HMAC-SHA256 when USERJOT_PROJECT_SECRET is configured,
 * allowing UserJot "Require signed tokens" mode without exposing the secret to the browser.
 */
export function buildUserJotUser(input: {
  id: string | number;
  email: string;
  name?: string | null;
  avatar?: string | null;
}): UserJotUser {
  const userId = String(input.id);
  const parts = input.name?.trim().split(/\s+/).filter(Boolean) ?? [];
  const firstName = parts[0] || undefined;
  const lastName = parts.length > 1 ? parts.slice(1).join(" ") : undefined;
  const secret = process.env.USERJOT_PROJECT_SECRET?.trim();
  const signature = secret ? createHmac("sha256", secret).update(userId).digest("hex") : undefined;

  return {
    id: userId,
    email: input.email,
    ...(firstName ? { firstName } : {}),
    ...(lastName ? { lastName } : {}),
    ...(input.avatar ? { avatar: input.avatar } : {}),
    ...(signature ? { signature } : {}),
  };
}
