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
              c.name AS candidate_name,
              c.email AS candidate_email,
              r.overall_score,
              r.summary,
              r.per_answer_grades
       FROM interviews i
       LEFT JOIN candidates c ON c.id = i.candidate_id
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
