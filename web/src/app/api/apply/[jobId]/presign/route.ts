import { createHash, randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { presignUpload } from "@/lib/aws";
import {
  normalizeApplicationQuestions,
  validateApplicationAnswers,
  type ApplicationAnswers,
  type ApplicationQuestion,
} from "@/lib/applicationQuestions";
import { ensureApplicationAnswerColumn, ensureJobColumns } from "@/lib/schemaEnsure";

type Ctx = { params: Promise<{ jobId: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const { jobId } = await ctx.params;
    const body = await req.json();
    const filename = String(body.filename || "resume.pdf");
    const content_type = String(body.content_type || "application/pdf");
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim();

    if (!name) {
      return NextResponse.json({ error: "name required" }, { status: 400 });
    }
    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "valid email required" }, { status: 400 });
    }
    if (!filename.toLowerCase().endsWith(".pdf") && content_type !== "application/pdf") {
      return NextResponse.json({ error: "PDF resume required" }, { status: 400 });
    }

    const pool = getPool();
    await ensureJobColumns(pool);
    await ensureApplicationAnswerColumn(pool);

    const job = await pool.query(
      `SELECT id, application_questions FROM jobs WHERE id = $1`,
      [jobId],
    );
    if (!job.rows[0]) {
      return NextResponse.json({ error: "job not found" }, { status: 404 });
    }

    let questions: ApplicationQuestion[] = [];
    try {
      questions = normalizeApplicationQuestions(job.rows[0].application_questions || []);
    } catch {
      questions = [];
    }

    let application_answers: ApplicationAnswers;
    try {
      application_answers = validateApplicationAnswers(questions, body.answers);
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 400 });
    }

    const person_id = randomUUID();
    const resume_id = randomUUID();
    const application_id = randomUUID();
    const s3_key = `jobs/${jobId}/${application_id}/${filename}`;
    const placeholderHash = createHash("sha256")
      .update(`${jobId}:${application_id}:${filename}:${Date.now()}`)
      .digest("hex");

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(`INSERT INTO people (id, name, email) VALUES ($1, $2, $3)`, [
        person_id,
        name,
        email,
      ]);
      await client.query(
        `INSERT INTO resumes (id, person_id, s3_key, content_hash)
         VALUES ($1, $2, $3, $4)`,
        [resume_id, person_id, s3_key, placeholderHash],
      );
      await client.query(
        `INSERT INTO applications (id, job_id, person_id, resume_id, status, application_answers)
         VALUES ($1, $2, $3, $4, 'uploaded', $5::jsonb)`,
        [application_id, jobId, person_id, resume_id, JSON.stringify(application_answers)],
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
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
