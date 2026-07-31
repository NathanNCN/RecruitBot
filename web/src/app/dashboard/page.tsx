"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createQuestion,
  MAX_APPLICATION_QUESTIONS,
  QUESTION_TYPE_OPTIONS,
  SUGGESTED_APPLICATION_QUESTIONS,
  type ApplicationQuestion,
  type ApplicationQuestionType,
} from "@/lib/applicationQuestions";
import { formatDate, recruiterHeaders, type JobSummary } from "@/lib/recruiter";

const COMPANY_NAME = "Canopy";
const STATIC_COMPANY_ID = "00000000-0000-4000-8000-000000000001";

const DEPTH_OPTIONS = [
  {
    id: "easy" as const,
    label: "Easy",
    help: "Surface-level — broad resume questions",
  },
  {
    id: "medium" as const,
    label: "Medium",
    help: "Dive into key points — about 1 level deep",
  },
  {
    id: "hard" as const,
    label: "Hard",
    help: "Deep dive — 2–3 questions on systems & tradeoffs",
  },
];

export default function DashboardPage() {
  const router = useRouter();
  const [jobs, setJobs] = useState<JobSummary[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [scanContext, setScanContext] = useState("");
  const [interviewDepth, setInterviewDepth] = useState<"easy" | "medium" | "hard">("medium");
  const [applicationQuestions, setApplicationQuestions] = useState<ApplicationQuestion[]>([]);

  const loadJobs = useCallback(async () => {
    try {
      const res = await fetch("/api/jobs", { headers: recruiterHeaders() });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      setJobs(data.jobs || []);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Failed to load jobs");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const addedLabels = useMemo(
    () => new Set(applicationQuestions.map((q) => q.label.toLowerCase())),
    [applicationQuestions],
  );

  function addSuggested(label: string, type: ApplicationQuestionType, required: boolean) {
    if (addedLabels.has(label.toLowerCase())) return;
    if (applicationQuestions.length >= MAX_APPLICATION_QUESTIONS) {
      setMessage(`At most ${MAX_APPLICATION_QUESTIONS} application questions`);
      return;
    }
    setApplicationQuestions((qs) => [...qs, createQuestion({ label, type, required })]);
  }

  function addCustomQuestion() {
    if (applicationQuestions.length >= MAX_APPLICATION_QUESTIONS) {
      setMessage(`At most ${MAX_APPLICATION_QUESTIONS} application questions`);
      return;
    }
    setApplicationQuestions((qs) => [
      ...qs,
      createQuestion({ label: "Custom question", type: "short_text", required: false }),
    ]);
  }

  function updateQuestion(id: string, patch: Partial<ApplicationQuestion>) {
    setApplicationQuestions((qs) => qs.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  }

  function removeQuestion(id: string) {
    setApplicationQuestions((qs) => qs.filter((q) => q.id !== id));
  }

  async function createJob() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/jobs", {
        method: "POST",
        headers: recruiterHeaders(),
        body: JSON.stringify({
          title: title.trim() || "Open role",
          company_id: STATIC_COMPANY_ID,
          company_name: COMPANY_NAME,
          job_description: jobDescription.trim(),
          scan_context: scanContext.trim(),
          interview_depth: interviewDepth,
          application_questions: applicationQuestions,
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      const job = await res.json();
      setTitle("");
      setJobDescription("");
      setScanContext("");
      setInterviewDepth("medium");
      setApplicationQuestions([]);
      router.push(`/dashboard/jobs/${job.id}`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Failed to create job");
      setBusy(false);
    }
  }

  return (
    <main className="shell page">
      <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap" }}>
        <div>
          <h1 className="page-title" style={{ marginTop: 0 }}>
            {COMPANY_NAME}
          </h1>
          <p className="muted" style={{ margin: "0.25rem 0 0", fontSize: "0.875rem" }}>
            Recruiter dashboard
          </p>
        </div>
      </div>

      <section className="surface" style={{ marginTop: "1.25rem", padding: "1.15rem 1.25rem" }}>
        <h2 style={{ margin: "0 0 0.85rem", fontSize: "0.95rem" }}>Create job</h2>
        <div style={{ display: "grid", gap: "0.85rem" }}>
          <label style={{ display: "grid", gap: "0.35rem" }}>
            <span style={{ fontSize: "0.8125rem", fontWeight: 500 }}>Role title</span>
            <input
              className="field"
              placeholder="e.g. Backend Engineer"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={busy}
            />
          </label>

          <label style={{ display: "grid", gap: "0.35rem" }}>
            <span style={{ fontSize: "0.8125rem", fontWeight: 500 }}>Job description</span>
            <textarea
              className="field"
              rows={5}
              placeholder="What the role is and what skills matter"
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              disabled={busy}
            />
          </label>

          <label style={{ display: "grid", gap: "0.35rem" }}>
            <span style={{ fontSize: "0.8125rem", fontWeight: 500 }}>
              Context for AI scanning questions
            </span>
            <textarea
              className="field"
              rows={4}
              placeholder="Keywords and insights to look for — e.g. did they mention SQS, ownership of X, led Y, shipped Z…"
              value={scanContext}
              onChange={(e) => setScanContext(e.target.value)}
              disabled={busy}
            />
            <span className="muted" style={{ fontSize: "0.75rem" }}>
              Used when ranking resumes and generating interview questions.
            </span>
          </label>

          <div>
            <div style={{ fontSize: "0.8125rem", fontWeight: 500, marginBottom: "0.45rem" }}>
              Interview depth
            </div>
            <div
              style={{
                display: "grid",
                gap: "0.5rem",
                gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
              }}
            >
              {DEPTH_OPTIONS.map((opt) => {
                const active = interviewDepth === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    className={active ? "btn" : "btn btn-ghost"}
                    disabled={busy}
                    onClick={() => setInterviewDepth(opt.id)}
                    style={{
                      flexDirection: "column",
                      alignItems: "flex-start",
                      height: "auto",
                      padding: "0.7rem 0.85rem",
                      textAlign: "left",
                      gap: "0.2rem",
                    }}
                  >
                    <span style={{ fontWeight: 600 }}>{opt.label}</span>
                    <span
                      style={{
                        fontSize: "0.75rem",
                        fontWeight: 400,
                        opacity: active ? 0.9 : 0.7,
                        lineHeight: 1.35,
                      }}
                    >
                      {opt.help}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div style={{ fontSize: "0.8125rem", fontWeight: 500, marginBottom: "0.35rem" }}>
              Application questions
            </div>
            <p className="muted" style={{ margin: "0 0 0.65rem", fontSize: "0.75rem" }}>
              Name, email, and resume are always collected. Add extra fields applicants fill in on
              the apply page.
            </p>

            <div style={{ marginBottom: "0.65rem" }}>
              <div className="muted" style={{ fontSize: "0.75rem", marginBottom: "0.4rem" }}>
                Suggested — click to add
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
                {SUGGESTED_APPLICATION_QUESTIONS.map((sug) => {
                  const taken = addedLabels.has(sug.label.toLowerCase());
                  return (
                    <button
                      key={sug.label}
                      type="button"
                      className="btn btn-ghost"
                      disabled={busy || taken || applicationQuestions.length >= MAX_APPLICATION_QUESTIONS}
                      onClick={() => addSuggested(sug.label, sug.type, sug.required)}
                      style={{
                        height: "auto",
                        padding: "0.35rem 0.65rem",
                        fontSize: "0.75rem",
                        opacity: taken ? 0.45 : 1,
                      }}
                    >
                      {taken ? `✓ ${sug.label}` : `+ ${sug.label}`}
                    </button>
                  );
                })}
              </div>
            </div>

            {applicationQuestions.length > 0 && (
              <div style={{ display: "grid", gap: "0.65rem", marginBottom: "0.65rem" }}>
                {applicationQuestions.map((q, index) => (
                  <div
                    key={q.id}
                    style={{
                      display: "grid",
                      gap: "0.45rem",
                      padding: "0.75rem",
                      border: "1px solid var(--line)",
                      borderRadius: 8,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: "0.5rem",
                        alignItems: "center",
                      }}
                    >
                      <span className="muted" style={{ fontSize: "0.75rem" }}>
                        Question {index + 1}
                      </span>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        disabled={busy}
                        onClick={() => removeQuestion(q.id)}
                        style={{ height: "auto", padding: "0.25rem 0.5rem", fontSize: "0.75rem" }}
                      >
                        Remove
                      </button>
                    </div>
                    <input
                      className="field"
                      value={q.label}
                      disabled={busy}
                      onChange={(e) => updateQuestion(q.id, { label: e.target.value })}
                      placeholder="Question label"
                    />
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", alignItems: "center" }}>
                      <label style={{ display: "flex", gap: "0.35rem", alignItems: "center", fontSize: "0.8125rem" }}>
                        <span className="muted">Type</span>
                        <select
                          className="field"
                          value={q.type}
                          disabled={busy}
                          onChange={(e) =>
                            updateQuestion(q.id, {
                              type: e.target.value as ApplicationQuestionType,
                            })
                          }
                          style={{ width: "auto", minWidth: 150 }}
                        >
                          {QUESTION_TYPE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label style={{ display: "flex", gap: "0.4rem", alignItems: "center", fontSize: "0.8125rem" }}>
                        <input
                          type="checkbox"
                          checked={q.required}
                          disabled={busy}
                          onChange={(e) => updateQuestion(q.id, { required: e.target.checked })}
                        />
                        Required
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy || applicationQuestions.length >= MAX_APPLICATION_QUESTIONS}
              onClick={addCustomQuestion}
              style={{ height: "auto", padding: "0.4rem 0.7rem", fontSize: "0.8125rem" }}
            >
              Add custom question
            </button>
          </div>

          <button
            className="btn"
            style={{ justifySelf: "start" }}
            disabled={busy || !jobDescription.trim()}
            onClick={createJob}
          >
            {busy ? "Creating…" : "Create job"}
          </button>
        </div>
      </section>

      <section style={{ marginTop: "1.5rem" }}>
        <h2 className="page-title" style={{ fontSize: "1.125rem", marginBottom: "0.65rem" }}>
          Jobs:
        </h2>
        <div className="surface" style={{ padding: "0.25rem 0" }}>
          {loading && (
            <p className="muted" style={{ padding: "1.1rem 1.25rem" }}>
              Loading jobs…
            </p>
          )}
          {!loading && !jobs.length && (
            <p className="muted" style={{ padding: "1.1rem 1.25rem", margin: 0 }}>
              No jobs yet. Use the form above to create one.
            </p>
          )}
          {jobs.map((job, i) => (
            <Link
              key={job.id}
              href={`/dashboard/jobs/${job.id}`}
              style={{
                display: "grid",
                gridTemplateColumns: "1fr auto",
                gap: "0.75rem 1.5rem",
                alignItems: "center",
                padding: "1rem 1.25rem",
                borderTop: i === 0 ? undefined : "1px solid var(--line)",
              }}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: "1rem" }}>{job.title}</div>
                <p className="muted" style={{ margin: "0.2rem 0 0", fontSize: "0.875rem" }}>
                  {formatDate(job.created_at)}
                  {job.interview_depth ? ` · ${job.interview_depth} depth` : ""}
                  {Array.isArray(job.application_questions) && job.application_questions.length
                    ? ` · ${job.application_questions.length} form Qs`
                    : ""}
                </p>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontWeight: 600 }}>{job.application_count ?? 0}</div>
                <div className="muted" style={{ fontSize: 12 }}>
                  applicants
                </div>
              </div>
            </Link>
          ))}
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
