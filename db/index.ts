import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '@/db/schema';

const databaseUrl = process.env.DATABASE_URL || 'postgresql://placeholder-url';

// Neon's pooler does not answer the SSLRequest pre-handshake, so connect with TLS directly.
const client = postgres(databaseUrl, { prepare: false, sslnegotiation: 'direct' } as Parameters<typeof postgres>[1]);
export const db = drizzle({ client, schema });
export * from '@/db/schema';
