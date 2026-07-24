import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { requireRecruiter } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { interviewApiBase, recruiterKey } from "@/lib/config";

export async function POST(req: NextRequest) {
  try {
    requireRecruiter(req);
    const body = await req.json();
    const batch_id = String(body.batch_id || "");
    const candidate_ids: string[] = Array.isArray(body.candidate_ids)
      ? body.candidate_ids.map(String)
      : [];
    if (!batch_id || !candidate_ids.length) {
      return NextResponse.json(
        { error: "batch_id and candidate_ids required" },
        { status: 400 },
      );
    }

    const pool = getPool();
    const batchRes = await pool.query(`SELECT * FROM batches WHERE id = $1`, [batch_id]);
    const batch = batchRes.rows[0];
    if (!batch) {
      return NextResponse.json({ error: "batch not found" }, { status: 404 });
    }

    const appBase = process.env.APP_BASE_URL || "http://localhost:3000";
    const invites: Array<{ candidate_id: string; url: string; interview_id: string }> = [];

    for (const candidate_id of candidate_ids) {
      const candRes = await pool.query(`SELECT * FROM candidates WHERE id = $1`, [candidate_id]);
      const candidate = candRes.rows[0];
      if (!candidate) continue;
      if (!candidate.resume_text) {
        return NextResponse.json(
          { error: `candidate ${candidate_id} has no resume_text yet — wait until status is scored` },
          { status: 400 },
        );
      }

      const inviteRes = await fetch(`${interviewApiBase()}/v1/invites`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Recruiter-Key": recruiterKey(),
        },
        body: JSON.stringify({
          candidate_id,
          resume_text: candidate.resume_text,
          job_description: batch.job_description,
          notes: batch.notes || "",
          candidate_name: candidate.name || "",
          candidate_email: candidate.email || "",
        }),
      });
      if (!inviteRes.ok) {
        throw new Error(`invite failed: ${await inviteRes.text()}`);
      }
      const invite = await inviteRes.json();
      const url = `${appBase}${invite.interview_url_path}`;

      await pool.query(
        `UPDATE candidates SET status = 'invited', updated_at = NOW() WHERE id = $1`,
        [candidate_id],
      );

      if (process.env.RESEND_API_KEY && candidate.email) {
        const resend = new Resend(process.env.RESEND_API_KEY);
        await resend.emails.send({
          from: process.env.EMAIL_FROM || "RecruitBot <onboarding@resend.dev>",
          to: candidate.email,
          subject: "Your RecruitBot screening interview",
          html: `<p>Hi ${candidate.name || "there"},</p>
            <p>Please complete your voice screening interview:</p>
            <p><a href="${url}">${url}</a></p>
            <p>This link expires in 7 days.</p>`,
        });
      } else {
        console.log(`[invite] ${candidate.email || candidate.name}: ${url}`);
      }

      invites.push({
        candidate_id,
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
