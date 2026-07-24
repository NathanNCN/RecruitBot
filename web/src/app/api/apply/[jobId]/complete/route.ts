import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { enqueueResumeJob } from "@/lib/aws";

type Ctx = { params: Promise<{ jobId: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const { jobId } = await ctx.params;
    const body = await req.json();
    const application_id = String(body.application_id || "");
    if (!application_id) {
      return NextResponse.json({ error: "application_id required" }, { status: 400 });
    }

    const pool = getPool();
    const { rows } = await pool.query(
      `UPDATE applications a
       SET status = 'queued', updated_at = NOW()
       FROM resumes r
       WHERE a.id = $1 AND a.job_id = $2 AND a.resume_id = r.id
       RETURNING a.id, r.s3_key, a.resume_id`,
      [application_id, jobId],
    );
    if (!rows[0]) {
      return NextResponse.json({ error: "application not found" }, { status: 404 });
    }

    await enqueueResumeJob({
      application_id,
      job_id: jobId,
      resume_id: rows[0].resume_id,
      s3_key: rows[0].s3_key,
    });

    return NextResponse.json({ ok: true, status: "queued" });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
