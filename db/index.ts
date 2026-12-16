import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '@/db/schema';

const databaseUrl = process.env.DATABASE_URL || 'postgresql://placeholder-url';

function sslForDatabaseUrl(raw: string) {
  try {
    const host = new URL(raw).hostname;
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return undefined;
  } catch {
    return 'verify-full';
  }
  // Never let sslmode=require in the URL silently disable peer verification.
  return 'verify-full';
}

// Neon's pooler does not answer the SSLRequest pre-handshake, so connect with TLS directly.
const client = postgres(databaseUrl, {
  prepare: false,
  ssl: sslForDatabaseUrl(databaseUrl),
  sslnegotiation: 'direct',
  max: 5,
  idle_timeout: 20,
  max_lifetime: 180,
  connect_timeout: 30,
} as Parameters<typeof postgres>[1]);
export const db = drizzle({ client, schema });
export * from '@/db/schema';
