-- Add recruiter interview-control fields to jobs (safe to re-run).
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS scan_context TEXT NOT NULL DEFAULT '';
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS interview_depth TEXT NOT NULL DEFAULT 'medium';
