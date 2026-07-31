import { NextRequest, NextResponse } from "next/server";
import { requireRecruiter } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { ensureApplicationAnswerColumn } from "@/lib/schemaEnsure";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    requireRecruiter(req);
    const { id } = await ctx.params;
    const pool = getPool();
    await ensureApplicationAnswerColumn(pool);
    const { rows } = await pool.query(
      `SELECT
         a.id,
         a.status,
         a.fit_score,
         a.fit_rationale,
         a.created_at,
         a.updated_at,
         a.application_answers,
         p.name,
         p.email,
         r.content_hash,
         r.id AS resume_id,
         r.structured_profile,
         LEFT(r.resume_text, 1200) AS resume_excerpt,
         a.person_id,
         a.job_id
       FROM applications a
       JOIN people p ON p.id = a.person_id
       JOIN resumes r ON r.id = a.resume_id
       WHERE a.job_id = $1
       ORDER BY a.fit_score DESC NULLS LAST, a.created_at ASC`,
      [id],
    );
    return NextResponse.json({ applications: rows });
  } catch (e) {
    const status = (e as { status?: number }).status || 500;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}
