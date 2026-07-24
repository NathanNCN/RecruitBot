import { createHash, randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireRecruiter } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { presignUpload } from "@/lib/aws";

export async function POST(req: NextRequest) {
  try {
    requireRecruiter(req);
    const body = await req.json();
    const batch_id = String(body.batch_id || "");
    const filename = String(body.filename || "resume.pdf");
    const content_type = String(body.content_type || "application/pdf");
    const name = String(body.name || "");
    const email = String(body.email || "");
    if (!batch_id) {
      return NextResponse.json({ error: "batch_id required" }, { status: 400 });
    }

    const candidate_id = randomUUID();
    const s3_key = `batches/${batch_id}/${candidate_id}/${filename}`;
    // Placeholder hash until worker computes real content hash from bytes
    const placeholderHash = createHash("sha256")
      .update(`${batch_id}:${candidate_id}:${filename}:${Date.now()}`)
      .digest("hex");

    const pool = getPool();
    await pool.query(
      `INSERT INTO candidates (id, batch_id, name, email, s3_key, content_hash, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'uploaded')`,
      [candidate_id, batch_id, name, email, s3_key, placeholderHash],
    );

    const upload_url = await presignUpload(s3_key, content_type);
    return NextResponse.json({ candidate_id, s3_key, upload_url });
  } catch (e) {
    const status = (e as { status?: number }).status || 500;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}
