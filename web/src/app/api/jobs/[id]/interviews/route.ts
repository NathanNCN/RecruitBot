import { NextRequest, NextResponse } from "next/server";
import { requireRecruiter } from "@/lib/auth";
import { getPool } from "@/lib/db";

type Ctx = { params: Promise<{ id: string }> };

function progressFromRow(row: {
  interview_status: string;
  completed_at: string | null;
  overall_score: number | null;
}): "opened" | "in_progress" | "completed" {
  const status = String(row.interview_status || "").toLowerCase();
  if (
    row.completed_at ||
    row.overall_score != null ||
    status === "awaiting_score" ||
    status === "completed" ||
    status === "scored"
  ) {
    return "completed";
  }
  if (status === "in_progress") {
    return "in_progress";
  }
  return "opened";
}

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    requireRecruiter(req);
    const { id } = await ctx.params;
    const pool = getPool();

    const job = await pool.query(`SELECT id FROM jobs WHERE id = $1`, [id]);
    if (!job.rows[0]) {
      return NextResponse.json({ error: "job not found" }, { status: 404 });
    }

    const { rows } = await pool.query(
      `SELECT
         i.id AS interview_id,
         i.status AS interview_status,
         i.started_at,
         i.completed_at,
         i.created_at AS invited_at,
         a.id AS application_id,
         p.name,
         p.email,
         r.overall_score,
         r.summary
       FROM interviews i
       JOIN applications a ON a.id = i.application_id
       JOIN people p ON p.id = a.person_id
       LEFT JOIN interview_results r ON r.interview_id = i.id
       WHERE a.job_id = $1
       ORDER BY i.created_at DESC`,
      [id],
    );

    const interviews = rows.map((row) => ({
      ...row,
      progress: progressFromRow(row),
    }));

    return NextResponse.json({ interviews });
  } catch (e) {
    const status = (e as { status?: number }).status || 500;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}
