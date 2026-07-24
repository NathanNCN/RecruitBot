"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

type JobPublic = {
  id: string;
  title: string;
  job_description: string;
  company_name: string;
};

export default function ApplyPage() {
  const params = useParams();
  const jobId = String(params.jobId || "");
  const [job, setJob] = useState<JobPublic | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!jobId) return;
    (async () => {
      try {
        const res = await fetch(`/api/apply/${jobId}`);
        if (!res.ok) throw new Error(await res.text());
        setJob(await res.json());
      } catch (e) {
        setLoadError(e instanceof Error ? e.message : "Job not found");
      }
    })();
  }, [jobId]);

  async function submit() {
    if (!file || !job) return;
    setBusy(true);
    setError(null);
    try {
      if (!name.trim()) throw new Error("Name is required");
      if (!email.trim() || !email.includes("@")) throw new Error("Valid email is required");
      if (file.type && file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
        throw new Error("Please upload a PDF resume");
      }

      const presign = await fetch(`/api/apply/${jobId}/presign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          filename: file.name,
          content_type: file.type || "application/pdf",
        }),
      });
      if (!presign.ok) throw new Error(await presign.text());
      const { upload_url, application_id } = await presign.json();

      const put = await fetch(upload_url, {
        method: "PUT",
        headers: { "Content-Type": file.type || "application/pdf" },
        body: file,
      });
      if (!put.ok) throw new Error("Failed to upload resume");

      const complete = await fetch(`/api/apply/${jobId}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ application_id }),
      });
      if (!complete.ok) throw new Error(await complete.text());

      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Application failed");
    } finally {
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <main className="shell page">
        <h1 className="page-title">Job not found</h1>
        <p className="muted">{loadError}</p>
        <Link className="btn btn-ghost" href="/">
          Home
        </Link>
      </main>
    );
  }

  if (done && job) {
    return (
      <main className="shell page" style={{ maxWidth: 560 }}>
        <p className="page-kicker">Application received</p>
        <h1 className="page-title">Thanks, {name.trim().split(" ")[0] || "there"}</h1>
        <p className="muted" style={{ marginTop: "0.75rem", maxWidth: 420 }}>
          Your resume for <strong style={{ color: "var(--ink)", fontWeight: 600 }}>{job.title}</strong>{" "}
          at {job.company_name} is in review. If you&apos;re a fit, you&apos;ll get an interview invite.
        </p>
      </main>
    );
  }

  return (
    <main className="shell page">
      <div style={{ maxWidth: 640 }}>
        <p className="page-kicker">{job?.company_name || "…"}</p>
        <h1 className="page-title">{job?.title || "Loading role…"}</h1>
        {job && (
          <p className="muted" style={{ marginTop: "0.75rem", whiteSpace: "pre-wrap" }}>
            {job.job_description}
          </p>
        )}
      </div>

      <section className="surface" style={{ marginTop: "1.25rem", padding: "1.25rem", maxWidth: 480 }}>
        <h2 style={{ margin: "0 0 0.85rem", fontSize: "0.95rem" }}>Apply with your resume</h2>
        <div style={{ display: "grid", gap: "0.7rem" }}>
          <input
            className="field"
            placeholder="Full name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={!job || busy}
          />
          <input
            className="field"
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={!job || busy}
          />
          <input
            type="file"
            accept="application/pdf,.pdf"
            disabled={!job || busy}
            onChange={(e) => setFile(e.target.files?.[0] || null)}
          />
          <button
            className="btn"
            style={{ justifySelf: "start" }}
            disabled={!job || busy || !file}
            onClick={submit}
          >
            {busy ? "Submitting…" : "Submit application"}
          </button>
        </div>
        {error && <p style={{ color: "var(--danger)", margin: "0.85rem 0 0" }}>{error}</p>}
      </section>
    </main>
  );
}
