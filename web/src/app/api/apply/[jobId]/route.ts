import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import {
  normalizeApplicationQuestions,
  type ApplicationQuestion,
} from "@/lib/applicationQuestions";
import { ensureJobColumns } from "@/lib/schemaEnsure";

type Ctx = { params: Promise<{ jobId: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const { jobId } = await ctx.params;
    const pool = getPool();
    await ensureJobColumns(pool);
    const { rows } = await pool.query(
      `SELECT j.id, j.title, j.job_description, j.created_at, j.application_questions, c.name AS company_name
       FROM jobs j
       JOIN companies c ON c.id = j.company_id
       WHERE j.id = $1`,
      [jobId],
    );
    if (!rows[0]) {
      return NextResponse.json({ error: "job not found" }, { status: 404 });
    }

    const row = rows[0];
    let application_questions: ApplicationQuestion[] = [];
    try {
      application_questions = normalizeApplicationQuestions(row.application_questions || []);
    } catch {
      application_questions = [];
    }

    return NextResponse.json({
      id: row.id,
      title: row.title,
      job_description: row.job_description,
      created_at: row.created_at,
      company_name: row.company_name,
      application_questions,
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
