import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db";

type Ctx = { params: Promise<{ jobId: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const { jobId } = await ctx.params;
    const pool = getPool();
    const { rows } = await pool.query(
      `SELECT j.id, j.title, j.job_description, j.created_at, c.name AS company_name
       FROM jobs j
       JOIN companies c ON c.id = j.company_id
       WHERE j.id = $1`,
      [jobId],
    );
    if (!rows[0]) {
      return NextResponse.json({ error: "job not found" }, { status: 404 });
    }
    return NextResponse.json(rows[0]);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
