import { loadEnvConfig } from '@next/env';
import { defineConfig } from 'drizzle-kit';

// Load .env.local so drizzle-kit uses the same database as the app.
loadEnvConfig(process.cwd());

function withVerifyFull(raw: string): string {
  try {
    const url = new URL(raw);
    const host = url.hostname;
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return raw;
    url.searchParams.set('sslmode', 'verify-full');
    return url.toString();
  } catch {
    return raw;
  }
}

export default defineConfig({
  schema: './db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    // Migrations use the direct connection; the app uses the pooled DATABASE_URL.
    url: withVerifyFull(process.env.DIRECT_URL || process.env.DATABASE_URL || 'postgresql://postgres:password@localhost:5432/mydb'),
  },
  tablesFilter: ['!pg_stat_monitor*', '!pg_stat_statements*'],
});
