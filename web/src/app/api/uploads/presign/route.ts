import { createHash, randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireRecruiter } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { presignUpload } from "@/lib/aws";

export async function POST(req: NextRequest) {
  try {
    requireRecruiter(req);
    const body = await req.json();
    const job_id = String(body.job_id || body.batch_id || "");
    const filename = String(body.filename || "resume.pdf");
    const content_type = String(body.content_type || "application/pdf");
    const name = String(body.name || "");
    const email = String(body.email || "");
    if (!job_id) {
      return NextResponse.json({ error: "job_id required" }, { status: 400 });
    }

    const pool = getPool();
    const job = await pool.query(`SELECT id FROM jobs WHERE id = $1`, [job_id]);
    if (!job.rows[0]) {
      return NextResponse.json({ error: "job not found" }, { status: 404 });
    }

    const person_id = randomUUID();
    const resume_id = randomUUID();
    const application_id = randomUUID();
    const s3_key = `jobs/${job_id}/${application_id}/${filename}`;
    const placeholderHash = createHash("sha256")
      .update(`${job_id}:${application_id}:${filename}:${Date.now()}`)
      .digest("hex");

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO people (id, name, email) VALUES ($1, $2, $3)`,
        [person_id, name, email],
      );
      await client.query(
        `INSERT INTO resumes (id, person_id, s3_key, content_hash)
         VALUES ($1, $2, $3, $4)`,
        [resume_id, person_id, s3_key, placeholderHash],
      );
      await client.query(
        `INSERT INTO applications (id, job_id, person_id, resume_id, status)
         VALUES ($1, $2, $3, $4, 'uploaded')`,
        [application_id, job_id, person_id, resume_id],
      );
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }

    const upload_url = await presignUpload(s3_key, content_type);
    return NextResponse.json({
      application_id,
      person_id,
      resume_id,
      s3_key,
      upload_url,
      // Back-compat aliases for older clients
      candidate_id: application_id,
      batch_id: job_id,
    });
  } catch (e) {
    const status = (e as { status?: number }).status || 500;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}
