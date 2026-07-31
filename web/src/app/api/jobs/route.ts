import { NextRequest, NextResponse } from "next/server";
import { requireRecruiter } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { normalizeApplicationQuestions } from "@/lib/applicationQuestions";
import type { ApplicationQuestion } from "@/lib/applicationQuestions";
import { ensureJobColumns } from "@/lib/schemaEnsure";

/** Static temp company for v1 — all jobs attach here. */
export const STATIC_COMPANY_ID = "00000000-0000-4000-8000-000000000001";
export const STATIC_COMPANY_NAME = "Canopy";

const DEPTHS = new Set(["easy", "medium", "hard"]);

async function ensureStaticCompany(pool: ReturnType<typeof getPool>): Promise<string> {
  // Free the display name if another row already owns it
  await pool.query(
    `UPDATE companies
     SET name = name || ' (legacy)'
     WHERE lower(name) = lower($1) AND id <> $2::uuid`,
    [STATIC_COMPANY_NAME, STATIC_COMPANY_ID],
  );
  await pool.query(
    `INSERT INTO companies (id, name)
     VALUES ($1, $2)
     ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name`,
    [STATIC_COMPANY_ID, STATIC_COMPANY_NAME],
  );
  return STATIC_COMPANY_ID;
}

export async function POST(req: NextRequest) {
  try {
    requireRecruiter(req);
    const body = await req.json();
    const job_description = String(body.job_description || "").trim();
    const notes = String(body.notes || "");
    const scan_context = String(body.scan_context || "").trim();
    const rawDepth = String(body.interview_depth || "medium").trim().toLowerCase();
    const interview_depth = DEPTHS.has(rawDepth) ? rawDepth : "medium";
    const title = String(body.title || "Open role").trim() || "Open role";
    if (!job_description) {
      return NextResponse.json({ error: "job_description required" }, { status: 400 });
    }

    let application_questions: ApplicationQuestion[];
    try {
      application_questions = normalizeApplicationQuestions(body.application_questions);
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 400 });
    }

    const pool = getPool();
    await ensureJobColumns(pool);
    const companyId = await ensureStaticCompany(pool);

    const { rows } = await pool.query(
      `INSERT INTO jobs (company_id, title, job_description, notes, scan_context, interview_depth, application_questions)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
       RETURNING *`,
      [
        companyId,
        title,
        job_description,
        notes,
        scan_context,
        interview_depth,
        JSON.stringify(application_questions),
      ],
    );
    return NextResponse.json({ ...rows[0], company_name: STATIC_COMPANY_NAME });
  } catch (e) {
    const status = (e as { status?: number }).status || 500;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}

export async function GET(req: NextRequest) {
  try {
    requireRecruiter(req);
    const pool = getPool();
    await ensureJobColumns(pool);
    await ensureStaticCompany(pool);
    const { rows } = await pool.query(
      `SELECT
         j.*,
         c.name AS company_name,
         (
           SELECT COUNT(*)::int FROM applications a WHERE a.job_id = j.id
         ) AS application_count
       FROM jobs j
       JOIN companies c ON c.id = j.company_id
       WHERE j.company_id = $1
       ORDER BY j.created_at DESC
       LIMIT 50`,
      [STATIC_COMPANY_ID],
    );
    return NextResponse.json({ jobs: rows });
  } catch (e) {
    const status = (e as { status?: number }).status || 500;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}
