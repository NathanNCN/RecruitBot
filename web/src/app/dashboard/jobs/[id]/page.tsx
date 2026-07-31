"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  formatAnswerForDisplay,
  questionTypeLabel,
  type ApplicationQuestionType,
} from "@/lib/applicationQuestions";
import {
  formatDate,
  recruiterHeaders,
  type ApplicationRow,
  type InterviewProgress,
  type InterviewRow,
  type JobSummary,
} from "@/lib/recruiter";

const TERMINAL = new Set(["scored", "failed", "invited", "interview_completed"]);

const DELETE_WARNING =
  "Note: when you delete a job, all information will be lost and removed from our database. This is unrecoverable. The apply link will become stale and invalid. Applications, resumes, interview data, and uploaded files for this role will be permanently deleted.";

function profileLines(profile: Record<string, unknown> | null | undefined): string[] {
  if (!profile || typeof profile !== "object") return [];
  const lines: string[] = [];
  for (const [key, value] of Object.entries(profile)) {
    if (value == null || value === "") continue;
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      lines.push(`${key}: ${String(value)}`);
    } else if (Array.isArray(value)) {
      lines.push(`${key}: ${value.map(String).join(", ")}`);
    } else if (typeof value === "object") {
      lines.push(`${key}: ${JSON.stringify(value)}`);
    }
  }
  return lines.slice(0, 12);
}

function answerRows(
  job: JobSummary | null,
  answers: ApplicationRow["application_answers"],
): { label: string; value: string }[] {
  if (!answers || typeof answers !== "object") return [];
  const questions = Array.isArray(job?.application_questions) ? job.application_questions : [];
  const byId = new Map(
    questions.map((q) => [q.id, { label: q.label, type: q.type as ApplicationQuestionType }]),
  );
  const rows: { label: string; value: string }[] = [];
  for (const [id, value] of Object.entries(answers)) {
    const text = String(value ?? "").trim();
    if (!text) continue;
    const meta = byId.get(id);
    rows.push({
      label: meta?.label || id,
      value: formatAnswerForDisplay(meta?.type, text),
    });
  }
  return rows;
}

function progressLabel(progress: InterviewProgress): string {
  if (progress === "in_progress") return "In progress";
  if (progress === "completed") return "Completed";
  return "Opened";
}

export default function JobDetailPage() {
  const params = useParams();
  const router = useRouter();
  const jobId = String(params.id || "");
  const [job, setJob] = useState<JobSummary | null>(null);
  const [applications, setApplications] = useState<ApplicationRow[]>([]);
  const [interviews, setInterviews] = useState<InterviewRow[]>([]);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [deleteStep, setDeleteStep] = useState<null | 1 | 2>(null);

  const applyUrl = useMemo(() => {
    if (typeof window === "undefined") return `/apply/${jobId}`;
    return `${window.location.origin}/apply/${jobId}`;
  }, [jobId]);

  const interviewCounts = useMemo(() => {
    const counts = { opened: 0, in_progress: 0, completed: 0 };
    for (const row of interviews) {
      counts[row.progress] += 1;
    }
    return counts;
  }, [interviews]);

  const loadJob = useCallback(async () => {
    const res = await fetch(`/api/jobs/${jobId}`, { headers: recruiterHeaders() });
    if (!res.ok) throw new Error(await res.text());
    setJob(await res.json());
  }, [jobId]);

  const loadApplications = useCallback(async () => {
    const res = await fetch(`/api/jobs/${jobId}/applications`, {
      headers: recruiterHeaders(),
    });
    if (!res.ok) throw new Error(await res.text());
    const data = await res.json();
    setApplications(data.applications || []);
  }, [jobId]);

  const loadInterviews = useCallback(async () => {
    const res = await fetch(`/api/jobs/${jobId}/interviews`, {
      headers: recruiterHeaders(),
    });
    if (!res.ok) throw new Error(await res.text());
    const data = await res.json();
    setInterviews(data.interviews || []);
  }, [jobId]);

  useEffect(() => {
    if (!jobId) return;
    (async () => {
      try {
        await Promise.all([loadJob(), loadApplications(), loadInterviews()]);
      } catch (e) {
        setMessage(e instanceof Error ? e.message : "Failed to load job");
      }
    })();
  }, [jobId, loadJob, loadApplications, loadInterviews]);

  const needsAppPoll = applications.some((a) => !TERMINAL.has(a.status));
  const needsInterviewPoll = interviews.some((i) => i.progress !== "completed");

  useEffect(() => {
    if (!jobId || (!needsAppPoll && !needsInterviewPoll)) return;
    const t = setInterval(() => {
      if (needsAppPoll) loadApplications().catch(() => undefined);
      if (needsInterviewPoll) loadInterviews().catch(() => undefined);
    }, 3000);
    return () => clearInterval(t);
  }, [jobId, needsAppPoll, needsInterviewPoll, loadApplications, loadInterviews]);

  async function copyApplyLink() {
    try {
      await navigator.clipboard.writeText(applyUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setMessage(`Apply link: ${applyUrl}`);
    }
  }

  async function inviteSelected() {
    const ids = Object.entries(selected)
      .filter(([, v]) => v)
      .map(([id]) => id);
    if (!ids.length) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/invites", {
        method: "POST",
        headers: recruiterHeaders(),
        body: JSON.stringify({ job_id: jobId, application_ids: ids }),
      });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      setMessage(
        `Invited ${data.invites?.length || 0}. Links: ${(data.invites || [])
          .map((i: { url: string }) => i.url)
          .join(" · ")}`,
      );
      setSelected({});
      await Promise.all([loadApplications(), loadInterviews(), loadJob()]);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Invite failed");
    } finally {
      setBusy(false);
    }
  }

  async function confirmDeleteJob() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/jobs/${jobId}`, {
        method: "DELETE",
        headers: recruiterHeaders(),
      });
      const data = await res.json().catch(() => ({} as { error?: string; warning?: string }));
      if (!res.ok) throw new Error(data.error || "Failed to delete job");
      setDeleteStep(null);
      if (data.warning) {
        setMessage(data.warning);
      }
      router.push("/dashboard");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Failed to delete job");
      setBusy(false);
      setDeleteStep(null);
    }
  }

  return (
    <main className="shell page">
      <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap" }}>
        <div>
          <p className="page-kicker">
            <Link href="/dashboard" className="link">
              Jobs
            </Link>
            {" / "}
            {job?.title || "…"}
          </p>
          <h1 className="page-title">{job?.title || "Loading…"}</h1>
          {job && (
            <p className="muted" style={{ margin: "0.35rem 0 0", fontSize: "0.875rem" }}>
              {job.company_name || "Company"} · {formatDate(job.created_at)} ·{" "}
              {job.application_count ?? applications.length} applicants
            </p>
          )}
        </div>
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
          <a className="btn btn-ghost" href="#interview-dashboard">
            Interview dashboard
          </a>
          <button className="btn btn-ghost" type="button" onClick={copyApplyLink}>
            {copied ? "Copied" : "Copy apply link"}
          </button>
          <button
            className="btn btn-danger"
            type="button"
            disabled={busy || !job}
            onClick={() => setDeleteStep(1)}
          >
            Delete job
          </button>
          <Link className="btn btn-ghost" href="/dashboard">
            All jobs
          </Link>
        </div>
      </div>

      {deleteStep !== null && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 50,
            background: "rgba(17, 24, 39, 0.45)",
            display: "grid",
            placeItems: "center",
            padding: "1rem",
          }}
          onClick={() => !busy && setDeleteStep(null)}
        >
          <div
            className="surface"
            style={{
              width: "min(480px, 100%)",
              padding: "1.25rem 1.35rem",
              display: "grid",
              gap: "0.85rem",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {deleteStep === 1 ? (
              <>
                <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Delete this job?</h2>
                <p style={{ margin: 0, fontSize: "0.9375rem", lineHeight: 1.5 }}>{DELETE_WARNING}</p>
                <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={busy}
                    onClick={() => setDeleteStep(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={busy}
                    onClick={() => setDeleteStep(2)}
                  >
                    Continue
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2 style={{ margin: 0, fontSize: "1.05rem" }}>Final confirmation</h2>
                <p style={{ margin: 0, fontSize: "0.9375rem", lineHeight: 1.5 }}>
                  This cannot be undone. Permanently delete{" "}
                  <strong style={{ fontWeight: 600 }}>{job?.title || "this job"}</strong> and all
                  related applicant data now?
                </p>
                <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={busy}
                    onClick={() => setDeleteStep(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={busy}
                    onClick={confirmDeleteJob}
                  >
                    {busy ? "Deleting…" : "Yes, delete permanently"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {job && (
        <section className="surface" style={{ marginTop: "1.25rem", padding: "1.15rem 1.25rem" }}>
          <h2 style={{ margin: "0 0 0.5rem", fontSize: "0.95rem" }}>Role</h2>
          <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{job.job_description}</p>
          {job.scan_context && (
            <>
              <h2 style={{ margin: "1rem 0 0.4rem", fontSize: "0.95rem" }}>
                Context for AI scanning
              </h2>
              <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{job.scan_context}</p>
            </>
          )}
          <p className="muted" style={{ margin: "0.85rem 0 0", fontSize: "0.875rem" }}>
            Interview depth:{" "}
            <strong style={{ color: "var(--ink)", fontWeight: 600 }}>
              {job.interview_depth || "medium"}
            </strong>
          </p>
          {Array.isArray(job.application_questions) && job.application_questions.length > 0 && (
            <>
              <h2 style={{ margin: "1rem 0 0.4rem", fontSize: "0.95rem" }}>
                Application questions
              </h2>
              <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
                {job.application_questions.map((q) => (
                  <li key={q.id} style={{ marginBottom: 4 }}>
                    {q.label}
                    <span className="muted" style={{ fontSize: "0.75rem" }}>
                      {" "}
                      · {questionTypeLabel(q.type as ApplicationQuestionType)}
                      {q.required ? " · required" : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {job.notes && (
            <p className="muted" style={{ margin: "0.5rem 0 0", fontSize: "0.875rem" }}>
              Notes: {job.notes}
            </p>
          )}
          <p className="muted" style={{ margin: "0.75rem 0 0", fontSize: "0.875rem" }}>
            Candidates apply at{" "}
            <a href={applyUrl} className="link">
              {applyUrl}
            </a>
          </p>
        </section>
      )}

      <section className="surface" style={{ marginTop: "0.85rem", padding: "1.15rem 1.25rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap" }}>
          <div>
            <h2 style={{ margin: "0 0 0.25rem", fontSize: "0.95rem" }}>Ranked applicants</h2>
            <p className="muted" style={{ margin: 0, fontSize: "0.875rem" }}>
              Sorted by resume fit. Invite candidates to start interviews.
            </p>
          </div>
          <button className="btn" disabled={busy} onClick={inviteSelected}>
            Invite selected
          </button>
        </div>

        <div className="table-wrap" style={{ marginTop: "0.75rem" }}>
          <table className="data-table">
            <thead>
              <tr>
                <th></th>
                <th>Rank</th>
                <th>Name</th>
                <th>Email</th>
                <th>Status</th>
                <th>Fit</th>
                <th>Rationale</th>
              </tr>
            </thead>
            <tbody>
              {applications.map((app, index) => {
                const open = expanded === app.id;
                const lines = profileLines(app.structured_profile);
                const formAnswers = answerRows(job, app.application_answers);
                return (
                  <Fragment key={app.id}>
                    <tr style={{ cursor: "pointer" }} onClick={() => setExpanded(open ? null : app.id)}>
                      <td onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={!!selected[app.id]}
                          disabled={app.status === "failed"}
                          onChange={(e) =>
                            setSelected((s) => ({ ...s, [app.id]: e.target.checked }))
                          }
                        />
                      </td>
                      <td>{index + 1}</td>
                      <td style={{ fontWeight: 500 }}>{app.name || "Unknown"}</td>
                      <td className="muted">{app.email || "—"}</td>
                      <td>
                        <span className="status-pill">{app.status}</span>
                      </td>
                      <td>{app.fit_score != null ? app.fit_score.toFixed(1) : "—"}</td>
                      <td className="muted" style={{ maxWidth: 320 }}>
                        {app.fit_rationale || "Processing…"}
                      </td>
                    </tr>
                    {open && (
                      <tr style={{ background: "#f9fafb" }}>
                        <td colSpan={7} style={{ padding: "0.9rem 0.65rem 1.1rem" }}>
                          <div
                            style={{
                              display: "grid",
                              gap: "1rem",
                              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                            }}
                          >
                            <div>
                              <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>
                                Timeline
                              </div>
                              <div>Applied {formatDate(app.created_at)}</div>
                              <div className="muted">Updated {formatDate(app.updated_at)}</div>
                            </div>
                            <div>
                              <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>
                                Application answers
                              </div>
                              {formAnswers.length ? (
                                <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
                                  {formAnswers.map((row) => (
                                    <li key={row.label} style={{ marginBottom: 6 }}>
                                      <div style={{ fontWeight: 500 }}>{row.label}</div>
                                      <div style={{ whiteSpace: "pre-wrap", fontSize: 14 }}>{row.value}</div>
                                    </li>
                                  ))}
                                </ul>
                              ) : (
                                <p className="muted" style={{ margin: 0 }}>
                                  No form answers.
                                </p>
                              )}
                            </div>
                            <div>
                              <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>
                                Structured profile
                              </div>
                              {lines.length ? (
                                <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
                                  {lines.map((line) => (
                                    <li key={line} style={{ marginBottom: 2 }}>
                                      {line}
                                    </li>
                                  ))}
                                </ul>
                              ) : (
                                <p className="muted" style={{ margin: 0 }}>
                                  Not available yet.
                                </p>
                              )}
                            </div>
                            <div>
                              <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>
                                Resume excerpt
                              </div>
                              <p style={{ margin: 0, whiteSpace: "pre-wrap", fontSize: 14 }}>
                                {app.resume_excerpt?.trim() || "Waiting for parse…"}
                              </p>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {!applications.length && (
                <tr>
                  <td colSpan={7} className="muted">
                    No applicants yet. Share the apply link to collect resumes.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section
        id="interview-dashboard"
        className="surface"
        style={{ marginTop: "0.85rem", padding: "1.15rem 1.25rem" }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap" }}>
          <div>
            <h2 style={{ margin: "0 0 0.25rem", fontSize: "0.95rem" }}>Interview dashboard</h2>
            <p className="muted" style={{ margin: 0, fontSize: "0.875rem" }}>
              Candidates invited to interview for this role.
            </p>
          </div>
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center" }}>
            <span className="status-pill">Opened {interviewCounts.opened}</span>
            <span className="status-pill">In progress {interviewCounts.in_progress}</span>
            <span className="status-pill">Completed {interviewCounts.completed}</span>
          </div>
        </div>

        <div className="table-wrap" style={{ marginTop: "0.75rem" }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Progress</th>
                <th>Invited</th>
                <th>Score</th>
                <th>Summary</th>
              </tr>
            </thead>
            <tbody>
              {interviews.map((row) => (
                <tr key={row.interview_id}>
                  <td style={{ fontWeight: 500 }}>{row.name || "Unknown"}</td>
                  <td className="muted">{row.email || "—"}</td>
                  <td>
                    <span className="status-pill">{progressLabel(row.progress)}</span>
                  </td>
                  <td className="muted">{formatDate(row.invited_at)}</td>
                  <td>
                    {row.overall_score != null ? row.overall_score.toFixed(1) : "—"}
                  </td>
                  <td className="muted" style={{ maxWidth: 360 }}>
                    {row.summary || (row.progress === "completed" ? "Scoring…" : "—")}
                  </td>
                </tr>
              ))}
              {!interviews.length && (
                <tr>
                  <td colSpan={6} className="muted">
                    No interviews yet. Invite applicants from the ranked list above.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {message && (
        <p className="surface" style={{ marginTop: "1rem", padding: "0.85rem 1rem" }}>
          {message}
        </p>
      )}
    </main>
  );
}
