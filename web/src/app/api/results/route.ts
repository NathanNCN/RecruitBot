import { NextRequest, NextResponse } from "next/server";
import { requireRecruiter } from "@/lib/auth";
import { getPool } from "@/lib/db";

export async function GET(req: NextRequest) {
  try {
    requireRecruiter(req);
    const pool = getPool();
    const { rows } = await pool.query(
      `SELECT i.id AS interview_id,
              i.status,
              i.completed_at,
              p.name AS candidate_name,
              p.email AS candidate_email,
              j.title AS job_title,
              c.name AS company_name,
              r.overall_score,
              r.summary,
              r.per_answer_grades
       FROM interviews i
       LEFT JOIN applications a ON a.id = i.application_id
       LEFT JOIN people p ON p.id = a.person_id
       LEFT JOIN jobs j ON j.id = a.job_id
       LEFT JOIN companies c ON c.id = j.company_id
       LEFT JOIN interview_results r ON r.interview_id = i.id
       ORDER BY COALESCE(r.overall_score, -1) DESC, i.created_at DESC
       LIMIT 100`,
    );
    return NextResponse.json({ results: rows });
  } catch (e) {
    const status = (e as { status?: number }).status || 500;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}
