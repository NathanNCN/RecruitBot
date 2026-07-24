"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

type Application = {
  id: string;
  name: string;
  email: string;
  status: string;
  fit_score: number | null;
  fit_rationale: string;
  content_hash: string;
};

type Job = {
  id: string;
  title: string;
  job_description: string;
  notes: string;
  company_name?: string;
  created_at: string;
};

const RECRUITER_KEY =
  typeof window !== "undefined"
    ? localStorage.getItem("recruiter_key") || "dev-recruiter-key"
    : "dev-recruiter-key";

export default function DashboardPage() {
  const [jobDescription, setJobDescription] = useState(
    "Backend Engineer for an AI screening platform. Need queue-backed workers, Postgres/Redis judgment, and clear communication.",
  );
  const [title, setTitle] = useState("Backend Engineer");
  const [companyName, setCompanyName] = useState("Demo Company");
  const [notes, setNotes] = useState("");
  const [jobId, setJobId] = useState<string | null>(null);
  const [applications, setApplications] = useState<Application[]>([]);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [fixtureLink, setFixtureLink] = useState<string | null>(null);

  const headers = {
    "Content-Type": "application/json",
    "X-Recruiter-Key": RECRUITER_KEY,
  };

  const loadApplications = useCallback(async (id: string) => {
    const res = await fetch(`/api/jobs/${id}/applications`, { headers });
    if (!res.ok) return;
    const data = await res.json();
    setApplications(data.applications || []);
  }, []);

  useEffect(() => {
    if (!jobId) return;
    const t = setInterval(() => loadApplications(jobId), 3000);
    return () => clearInterval(t);
  }, [jobId, loadApplications]);

  async function createJob() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/jobs", {
        method: "POST",
        headers,
        body: JSON.stringify({
          job_description: jobDescription,
          notes,
          title,
          company_name: companyName,
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      const job = (await res.json()) as Job;
      setJobId(job.id);
      setMessage(`Job ${job.id.slice(0, 8)} ready — drop resumes.`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Failed to create job");
    } finally {
      setBusy(false);
    }
  }

  async function onFiles(files: FileList | null) {
    if (!files?.length || !jobId) return;
    setBusy(true);
    setMessage(null);
    try {
      for (const file of Array.from(files)) {
        const presign = await fetch("/api/uploads/presign", {
          method: "POST",
          headers,
          body: JSON.stringify({
            job_id: jobId,
            filename: file.name,
            content_type: file.type || "application/pdf",
            email: "",
            name: file.name.replace(/\.pdf$/i, ""),
          }),
        });
        if (!presign.ok) throw new Error(await presign.text());
        const { upload_url, application_id } = await presign.json();
        const put = await fetch(upload_url, {
          method: "PUT",
          headers: { "Content-Type": file.type || "application/pdf" },
          body: file,
        });
        if (!put.ok) throw new Error(`S3 upload failed for ${file.name}`);
        const complete = await fetch("/api/uploads/complete", {
          method: "POST",
          headers,
          body: JSON.stringify({ application_id, job_id: jobId }),
        });
        if (!complete.ok) throw new Error(await complete.text());
      }
      setMessage(`Uploaded ${files.length} file(s). Processing…`);
      await loadApplications(jobId);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  async function inviteSelected() {
    if (!jobId) return;
    const ids = Object.entries(selected)
      .filter(([, v]) => v)
      .map(([id]) => id);
    if (!ids.length) return;
    setBusy(true);
    try {
      const res = await fetch("/api/invites", {
        method: "POST",
        headers,
        body: JSON.stringify({ job_id: jobId, application_ids: ids }),
      });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      setMessage(
        `Invited ${data.invites?.length || 0}. Links: ${(data.invites || [])
          .map((i: { url: string }) => i.url)
          .join(" · ")}`,
      );
      await loadApplications(jobId);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Invite failed");
    } finally {
      setBusy(false);
    }
  }

  async function startFixtureInterview() {
    setBusy(true);
    try {
      const res = await fetch("/api/demo/fixture-session", {
        method: "POST",
        headers,
      });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      setFixtureLink(data.interview_url_path);
      setMessage("Fixture interview ready.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Fixture failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="shell rise" style={{ padding: "2rem 0 4rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap" }}>
        <div>
          <p className="muted" style={{ margin: 0 }}>
            Recruiter
          </p>
          <h1 style={{ margin: "0.2rem 0 0", fontSize: "clamp(2rem, 5vw, 3.2rem)" }}>Dashboard</h1>
        </div>
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
          <Link className="btn btn-ghost" href="/dashboard/results">
            Results
          </Link>
          <Link className="btn btn-ghost" href="/">
            Home
          </Link>
        </div>
      </div>

      <section className="surface" style={{ marginTop: "1.5rem", borderRadius: 24, padding: "1.25rem" }}>
        <h2 style={{ marginTop: 0 }}>1. Company & role</h2>
        <div style={{ display: "grid", gap: "0.75rem", gridTemplateColumns: "1fr 1fr" }}>
          <input
            className="field"
            placeholder="Company name"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
          />
          <input
            className="field"
            placeholder="Role title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <textarea
          className="field"
          style={{ marginTop: "0.75rem" }}
          rows={5}
          value={jobDescription}
          onChange={(e) => setJobDescription(e.target.value)}
        />
        <input
          className="field"
          style={{ marginTop: "0.75rem" }}
          placeholder="Optional recruiter notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
        <div style={{ marginTop: "0.9rem", display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
          <button className="btn" disabled={busy} onClick={createJob}>
            Create job
          </button>
          <button className="btn btn-ghost" disabled={busy} onClick={startFixtureInterview}>
            Start Stage-1 fixture interview
          </button>
        </div>
        {fixtureLink && (
          <p style={{ marginTop: "0.8rem" }}>
            Fixture link:{" "}
            <Link href={fixtureLink} style={{ color: "var(--accent)" }}>
              {fixtureLink}
            </Link>
          </p>
        )}
      </section>

      <section className="surface" style={{ marginTop: "1rem", borderRadius: 24, padding: "1.25rem" }}>
        <h2 style={{ marginTop: 0 }}>2. Upload resumes</h2>
        <p className="muted">
          {jobId
            ? `Job ${jobId} — each upload creates a person, resume, and application linked to this role.`
            : "Create a job first. Uploads go straight to S3 via presigned URLs."}
        </p>
        <input
          type="file"
          accept="application/pdf"
          multiple
          disabled={!jobId || busy}
          onChange={(e) => onFiles(e.target.files)}
        />
      </section>

      <section className="surface" style={{ marginTop: "1rem", borderRadius: 24, padding: "1.25rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap" }}>
          <h2 style={{ marginTop: 0 }}>3. Ranked applications</h2>
          <button className="btn" disabled={busy} onClick={inviteSelected}>
            Invite selected
          </button>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr className="muted" style={{ textAlign: "left" }}>
                <th style={{ padding: "0.5rem" }}></th>
                <th style={{ padding: "0.5rem" }}>Name</th>
                <th style={{ padding: "0.5rem" }}>Status</th>
                <th style={{ padding: "0.5rem" }}>Fit</th>
                <th style={{ padding: "0.5rem" }}>Rationale</th>
              </tr>
            </thead>
            <tbody>
              {applications.map((c) => (
                <tr key={c.id} style={{ borderTop: "1px solid var(--line)" }}>
                  <td style={{ padding: "0.6rem 0.5rem" }}>
                    <input
                      type="checkbox"
                      checked={!!selected[c.id]}
                      onChange={(e) =>
                        setSelected((s) => ({ ...s, [c.id]: e.target.checked }))
                      }
                    />
                  </td>
                  <td style={{ padding: "0.6rem 0.5rem" }}>{c.name || "Unknown"}</td>
                  <td style={{ padding: "0.6rem 0.5rem" }}>{c.status}</td>
                  <td style={{ padding: "0.6rem 0.5rem" }}>
                    {c.fit_score != null ? c.fit_score.toFixed(1) : "—"}
                  </td>
                  <td style={{ padding: "0.6rem 0.5rem", maxWidth: 360 }} className="muted">
                    {c.fit_rationale || "Processing…"}
                  </td>
                </tr>
              ))}
              {!applications.length && (
                <tr>
                  <td colSpan={5} className="muted" style={{ padding: "1rem 0.5rem" }}>
                    No applications yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {message && (
        <p className="surface" style={{ marginTop: "1rem", padding: "0.9rem 1rem", borderRadius: 16 }}>
          {message}
        </p>
      )}
    </main>
  );
}
