import { NextRequest, NextResponse } from "next/server";
import { requireRecruiter } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { enqueueResumeJob } from "@/lib/aws";

export async function POST(req: NextRequest) {
  try {
    requireRecruiter(req);
    const body = await req.json();
    const candidate_id = String(body.candidate_id || "");
    const batch_id = String(body.batch_id || "");
    if (!candidate_id || !batch_id) {
      return NextResponse.json({ error: "candidate_id and batch_id required" }, { status: 400 });
    }

    const pool = getPool();
    const { rows } = await pool.query(
      `UPDATE candidates SET status = 'queued', updated_at = NOW()
       WHERE id = $1 AND batch_id = $2
       RETURNING s3_key`,
      [candidate_id, batch_id],
    );
    if (!rows[0]) {
      return NextResponse.json({ error: "candidate not found" }, { status: 404 });
    }

    await enqueueResumeJob({
      candidate_id,
      batch_id,
      s3_key: rows[0].s3_key,
    });

    return NextResponse.json({ ok: true, status: "queued" });
  } catch (e) {
    const status = (e as { status?: number }).status || 500;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}
