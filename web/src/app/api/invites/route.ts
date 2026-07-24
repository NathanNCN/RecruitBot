import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { requireRecruiter } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { interviewApiBase, recruiterKey } from "@/lib/config";

export async function POST(req: NextRequest) {
  try {
    requireRecruiter(req);
    const body = await req.json();
    const job_id = String(body.job_id || body.batch_id || "");
    const application_ids: string[] = Array.isArray(body.application_ids)
      ? body.application_ids.map(String)
      : Array.isArray(body.candidate_ids)
        ? body.candidate_ids.map(String)
        : [];
    if (!job_id || !application_ids.length) {
      return NextResponse.json(
        { error: "job_id and application_ids required" },
        { status: 400 },
      );
    }

    const pool = getPool();
    const jobRes = await pool.query(
      `SELECT j.*, c.name AS company_name
       FROM jobs j
       JOIN companies c ON c.id = j.company_id
       WHERE j.id = $1`,
      [job_id],
    );
    const job = jobRes.rows[0];
    if (!job) {
      return NextResponse.json({ error: "job not found" }, { status: 404 });
    }

    const appBase = process.env.APP_BASE_URL || "http://localhost:3000";
    const invites: Array<{ application_id: string; url: string; interview_id: string }> = [];

    for (const application_id of application_ids) {
      const appRes = await pool.query(
        `SELECT a.*, p.name, p.email, r.resume_text
         FROM applications a
         JOIN people p ON p.id = a.person_id
         JOIN resumes r ON r.id = a.resume_id
         WHERE a.id = $1 AND a.job_id = $2`,
        [application_id, job_id],
      );
      const application = appRes.rows[0];
      if (!application) continue;
      if (!application.resume_text) {
        return NextResponse.json(
          {
            error: `application ${application_id} has no resume_text yet — wait until status is scored`,
          },
          { status: 400 },
        );
      }

      const depth = String(job.interview_depth || "medium");
      const scanContext = String(job.scan_context || "").trim();
      const depthGuide =
        depth === "easy"
          ? "Interview depth: EASY — surface-level resume review. Ask broad questions about listed experience. Avoid deep system design follow-ups."
          : depth === "hard"
            ? "Interview depth: HARD — dig 2-3 questions deep into systems, architecture, tradeoffs, and concrete technical decisions from the resume."
            : "Interview depth: MEDIUM — go one level deeper on key resume claims; ask for specifics on one or two important projects.";

      const recruiterNotes = [
        depthGuide,
        scanContext
          ? `Context for AI scanning / must probe for:\n${scanContext}`
          : "",
        job.notes ? `Other notes:\n${job.notes}` : "",
      ]
        .filter(Boolean)
        .join("\n\n");

      const inviteRes = await fetch(`${interviewApiBase()}/v1/invites`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Recruiter-Key": recruiterKey(),
        },
        body: JSON.stringify({
          application_id,
          resume_text: application.resume_text,
          job_description: job.job_description,
          notes: recruiterNotes,
          interview_depth: depth,
          candidate_name: application.name || "",
          candidate_email: application.email || "",
        }),
      });
      if (!inviteRes.ok) {
        throw new Error(`invite failed: ${await inviteRes.text()}`);
      }
      const invite = await inviteRes.json();
      const url = `${appBase}${invite.interview_url_path}`;

      await pool.query(
        `UPDATE applications SET status = 'invited', updated_at = NOW() WHERE id = $1`,
        [application_id],
      );

      if (process.env.RESEND_API_KEY && application.email) {
        const resend = new Resend(process.env.RESEND_API_KEY);
        await resend.emails.send({
          from: process.env.EMAIL_FROM || "RecruitBot <onboarding@resend.dev>",
          to: application.email,
          subject: `Your RecruitBot screening interview — ${job.title || job.company_name}`,
          html: `<p>Hi ${application.name || "there"},</p>
            <p>Please complete your voice screening interview for ${job.title} at ${job.company_name}:</p>
            <p><a href="${url}">${url}</a></p>
            <p>This link expires in 7 days.</p>`,
        });
      } else {
        console.log(`[invite] ${application.email || application.name}: ${url}`);
      }

      invites.push({
        application_id,
        url,
        interview_id: invite.interview_id,
      });
    }

    return NextResponse.json({ invites });
  } catch (e) {
    const status = (e as { status?: number }).status || 500;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}
