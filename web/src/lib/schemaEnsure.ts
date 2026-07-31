import type { Pool } from "pg";

export async function ensureJobColumns(pool: Pool) {
  await pool.query(
    `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS scan_context TEXT NOT NULL DEFAULT ''`,
  );
  await pool.query(
    `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS interview_depth TEXT NOT NULL DEFAULT 'medium'`,
  );
  await pool.query(
    `ALTER TABLE jobs ADD COLUMN IF NOT EXISTS application_questions JSONB NOT NULL DEFAULT '[]'::jsonb`,
  );
}

export async function ensureApplicationAnswerColumn(pool: Pool) {
  await pool.query(
    `ALTER TABLE applications ADD COLUMN IF NOT EXISTS application_answers JSONB NOT NULL DEFAULT '{}'::jsonb`,
  );
}
