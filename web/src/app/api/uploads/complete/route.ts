import { NextRequest, NextResponse } from "next/server";
import { requireRecruiter } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { enqueueResumeJob } from "@/lib/aws";

export async function POST(req: NextRequest) {
  try {
    requireRecruiter(req);
    const body = await req.json();
    const application_id = String(body.application_id || body.candidate_id || "");
    const job_id = String(body.job_id || body.batch_id || "");
    if (!application_id || !job_id) {
      return NextResponse.json(
        { error: "application_id and job_id required" },
        { status: 400 },
      );
    }

    const pool = getPool();
    const { rows } = await pool.query(
      `UPDATE applications a
       SET status = 'queued', updated_at = NOW()
       FROM resumes r
       WHERE a.id = $1 AND a.job_id = $2 AND a.resume_id = r.id
       RETURNING a.id, r.s3_key, a.resume_id`,
      [application_id, job_id],
    );
    if (!rows[0]) {
      return NextResponse.json({ error: "application not found" }, { status: 404 });
    }

    await enqueueResumeJob({
      application_id,
      job_id,
      resume_id: rows[0].resume_id,
      s3_key: rows[0].s3_key,
    });

    return NextResponse.json({ ok: true, status: "queued" });
  } catch (e) {
    const status = (e as { status?: number }).status || 500;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}
