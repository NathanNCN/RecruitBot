"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  formatDate,
  recruiterHeaders,
  type ApplicationRow,
  type JobSummary,
} from "@/lib/recruiter";

const TERMINAL = new Set(["scored", "failed", "invited"]);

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

export default function JobDetailPage() {
  const params = useParams();
  const jobId = String(params.id || "");
  const [job, setJob] = useState<JobSummary | null>(null);
  const [applications, setApplications] = useState<ApplicationRow[]>([]);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const applyUrl = useMemo(() => {
    if (typeof window === "undefined") return `/apply/${jobId}`;
    return `${window.location.origin}/apply/${jobId}`;
  }, [jobId]);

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

  useEffect(() => {
    if (!jobId) return;
    (async () => {
      try {
        await Promise.all([loadJob(), loadApplications()]);
      } catch (e) {
        setMessage(e instanceof Error ? e.message : "Failed to load job");
      }
    })();
  }, [jobId, loadJob, loadApplications]);

  const needsPoll = applications.some((a) => !TERMINAL.has(a.status));

  useEffect(() => {
    if (!jobId || !needsPoll) return;
    const t = setInterval(() => {
      loadApplications().catch(() => undefined);
    }, 3000);
    return () => clearInterval(t);
  }, [jobId, needsPoll, loadApplications]);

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
      await loadApplications();
      await loadJob();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Invite failed");
    } finally {
      setBusy(false);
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
          <button className="btn btn-ghost" type="button" onClick={copyApplyLink}>
            {copied ? "Copied" : "Copy apply link"}
          </button>
          <Link className="btn btn-ghost" href="/dashboard">
            All jobs
          </Link>
        </div>
      </div>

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
              Sorted by resume fit. Expand a row for profile details.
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

      {message && (
        <p className="surface" style={{ marginTop: "1rem", padding: "0.85rem 1rem" }}>
          {message}
        </p>
      )}
    </main>
  );
}
