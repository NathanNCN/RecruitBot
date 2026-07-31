import { Pool } from "pg";
import { loadEnvConfig } from "@next/env";
import path from "path";

// Ensure repo-root `.env` is visible even if next.config hasn't run yet
loadEnvConfig(path.join(process.cwd(), ".."));
loadEnvConfig(process.cwd());

const globalForPg = globalThis as unknown as { pgPool?: Pool };

/**
 * Uses DATABASE_URL from env (repo-root `.env` / `web/.env` symlink).
 * Falls back to local Docker Postgres only when unset.
 */
export function getPool(): Pool {
  if (!globalForPg.pgPool) {
    const connectionString =
      (process.env.DATABASE_URL || "").trim() ||
      "postgresql://recruitbot:recruitbot@localhost:5432/recruitbot";
    const isSupabase = /supabase\.com/i.test(connectionString);
    globalForPg.pgPool = new Pool({
      connectionString,
      ssl: isSupabase ? { rejectUnauthorized: false } : undefined,
    });
  }
  return globalForPg.pgPool;
}
