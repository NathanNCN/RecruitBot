import { NextRequest, NextResponse } from "next/server";
import { requireRecruiter } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { deleteS3Objects } from "@/lib/aws";
import { ensureJobColumns } from "@/lib/schemaEnsure";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    requireRecruiter(req);
    const { id } = await ctx.params;
    const pool = getPool();
    await ensureJobColumns(pool);
    const { rows } = await pool.query(
      `SELECT
         j.*,
         c.name AS company_name,
         (
           SELECT COUNT(*)::int FROM applications a WHERE a.job_id = j.id
         ) AS application_count
       FROM jobs j
       JOIN companies c ON c.id = j.company_id
       WHERE j.id = $1`,
      [id],
    );
    if (!rows[0]) {
      return NextResponse.json({ error: "job not found" }, { status: 404 });
    }
    return NextResponse.json(rows[0]);
  } catch (e) {
    const status = (e as { status?: number }).status || 500;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}

/**
 * Permanently delete a job and all related applicant data:
 * interviews + results, applications, orphaned resumes/people, and S3 resume objects.
 * interviews.application_id is ON DELETE SET NULL, so interviews are deleted explicitly.
 */
export async function DELETE(req: NextRequest, ctx: Ctx) {
  try {
    requireRecruiter(req);
    const { id } = await ctx.params;
    const pool = getPool();

    const job = await pool.query(`SELECT id, title FROM jobs WHERE id = $1`, [id]);
    if (!job.rows[0]) {
      return NextResponse.json({ error: "job not found" }, { status: 404 });
    }

    const related = await pool.query(
      `SELECT
         a.id AS application_id,
         a.person_id,
         a.resume_id,
         r.s3_key
       FROM applications a
       JOIN resumes r ON r.id = a.resume_id
       WHERE a.job_id = $1`,
      [id],
    );

    const applicationIds = related.rows.map((r) => r.application_id as string);
    const personIds = [...new Set(related.rows.map((r) => r.person_id as string))];
    const resumeIds = [...new Set(related.rows.map((r) => r.resume_id as string))];
    const s3Keys = [
      ...new Set(related.rows.map((r) => String(r.s3_key || "").trim()).filter(Boolean)),
    ];

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      if (applicationIds.length) {
        await client.query(
          `DELETE FROM interview_results
           WHERE interview_id IN (
             SELECT id FROM interviews WHERE application_id = ANY($1::uuid[])
           )`,
          [applicationIds],
        );
        await client.query(`DELETE FROM interviews WHERE application_id = ANY($1::uuid[])`, [
          applicationIds,
        ]);
      }

      // Cascades applications via jobs.applications ON DELETE CASCADE
      await client.query(`DELETE FROM jobs WHERE id = $1`, [id]);

      if (resumeIds.length) {
        // Only remove resumes no longer referenced by any remaining application
        await client.query(
          `DELETE FROM resumes r
           WHERE r.id = ANY($1::uuid[])
             AND NOT EXISTS (
               SELECT 1 FROM applications a WHERE a.resume_id = r.id
             )`,
          [resumeIds],
        );
      }

      if (personIds.length) {
        await client.query(
          `DELETE FROM people p
           WHERE p.id = ANY($1::uuid[])
             AND NOT EXISTS (
               SELECT 1 FROM applications a WHERE a.person_id = p.id
             )
             AND NOT EXISTS (
               SELECT 1 FROM resumes r WHERE r.person_id = p.id
             )`,
          [personIds],
        );
      }

      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }

    try {
      await deleteS3Objects(s3Keys);
    } catch (e) {
      // DB is already cleaned; surface S3 failure so recruiter knows files may linger
      return NextResponse.json(
        {
          ok: true,
          warning: `Job deleted from database, but some resume files may remain in storage: ${(e as Error).message}`,
          deleted: {
            job_id: id,
            applications: applicationIds.length,
            resumes: resumeIds.length,
            s3_objects: 0,
          },
        },
        { status: 200 },
      );
    }

    return NextResponse.json({
      ok: true,
      deleted: {
        job_id: id,
        title: job.rows[0].title,
        applications: applicationIds.length,
        resumes: resumeIds.length,
        people: personIds.length,
        s3_objects: s3Keys.length,
      },
    });
  } catch (e) {
    const status = (e as { status?: number }).status || 500;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}
