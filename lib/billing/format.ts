/**
 * Client-safe formatting helpers for billing values.
 * Keep this file free of database, server-only and Node API imports.
 */

export function formatMicrosUsd(micros: number): string {
  return `$${(micros / 1_000_000).toFixed(2)}`;
}
