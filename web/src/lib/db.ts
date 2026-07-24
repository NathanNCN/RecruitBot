import { Pool } from "pg";

const globalForPg = globalThis as unknown as { pgPool?: Pool };

export function getPool(): Pool {
  if (!globalForPg.pgPool) {
    globalForPg.pgPool = new Pool({
      connectionString:
        process.env.DATABASE_URL ||
        "postgresql://recruitbot:recruitbot@localhost:5432/recruitbot",
    });
  }
  return globalForPg.pgPool;
}
