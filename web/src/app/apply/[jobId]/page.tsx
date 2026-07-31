"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  parseTimeInterval,
  serializeTimeInterval,
  type ApplicationQuestion,
  type TimeIntervalValue,
} from "@/lib/applicationQuestions";

type JobPublic = {
  id: string;
  title: string;
  job_description: string;
  company_name: string;
  application_questions?: ApplicationQuestion[];
};

function QuestionField({
  question,
  value,
  disabled,
  onChange,
}: {
  question: ApplicationQuestion;
  value: string;
  disabled: boolean;
  onChange: (next: string) => void;
}) {
  if (question.type === "long_text") {
    return (
      <textarea
        className="field"
        rows={4}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }

  if (question.type === "number") {
    return (
      <input
        className="field"
        type="tel"
        inputMode="numeric"
        placeholder="e.g. 555-123-4567 or 5"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }

  if (question.type === "date") {
    return (
      <input
        className="field"
        type="date"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }

  if (question.type === "time_interval") {
    const interval = parseTimeInterval(value);
    function setInterval(patch: Partial<TimeIntervalValue>) {
      onChange(serializeTimeInterval({ ...interval, ...patch }));
    }
    return (
      <div style={{ display: "grid", gap: "0.45rem", gridTemplateColumns: "1fr 1fr" }}>
        <label style={{ display: "grid", gap: "0.25rem" }}>
          <span className="muted" style={{ fontSize: "0.75rem" }}>
            Start
          </span>
          <input
            className="field"
            type="date"
            value={interval.start}
            disabled={disabled}
            onChange={(e) => setInterval({ start: e.target.value })}
          />
        </label>
        <label style={{ display: "grid", gap: "0.25rem" }}>
          <span className="muted" style={{ fontSize: "0.75rem" }}>
            End
          </span>
          <input
            className="field"
            type="date"
            value={interval.end}
            disabled={disabled}
            onChange={(e) => setInterval({ end: e.target.value })}
          />
        </label>
      </div>
    );
  }

  return (
    <input
      className="field"
      type="text"
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

function RequiredMark() {
  return <span style={{ color: "var(--danger)" }}> *</span>;
}

function isPdfFile(f: File): boolean {
  return f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf");
}

function ResumeDropzone({
  file,
  disabled,
  onFile,
  onInvalid,
}: {
  file: File | null;
  disabled: boolean;
  onFile: (f: File | null) => void;
  onInvalid: (message: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function acceptFile(f: File | null | undefined) {
    if (!f) return;
    if (!isPdfFile(f)) {
      onInvalid("Please upload a PDF resume");
      return;
    }
    onInvalid("");
    onFile(f);
  }

  function onDragOver(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled) setDragging(true);
  }

  function onDragLeave(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    if (disabled) return;
    acceptFile(e.dataTransfer.files?.[0]);
  }

  return (
    <div style={{ display: "grid", gap: "0.35rem" }}>
      <span style={{ fontSize: "0.8125rem", fontWeight: 500 }}>
        Resume (PDF)
        <RequiredMark />
      </span>
      <div
        onDragOver={onDragOver}
        onDragEnter={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        style={{
          border: `1.5px dashed ${dragging ? "var(--accent)" : "var(--line-strong)"}`,
          borderRadius: 10,
          background: dragging ? "rgba(29, 78, 216, 0.06)" : "var(--bg)",
          padding: "1.1rem 1rem",
          display: "grid",
          gap: "0.65rem",
          justifyItems: "center",
          textAlign: "center",
          transition: "border-color 120ms ease, background 120ms ease",
          opacity: disabled ? 0.55 : 1,
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          disabled={disabled}
          style={{ display: "none" }}
          onChange={(e) => {
            acceptFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <p className="muted" style={{ margin: 0, fontSize: "0.875rem" }}>
          {file ? (
            <>
              Selected:{" "}
              <strong style={{ color: "var(--ink)", fontWeight: 600 }}>{file.name}</strong>
            </>
          ) : (
            "Drag and drop your PDF here"
          )}
        </p>
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", justifyContent: "center" }}>
          <button
            type="button"
            className="btn"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
          >
            {file ? "Choose another file" : "Choose file"}
          </button>
          {file && (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={disabled}
              onClick={() => onFile(null)}
            >
              Remove
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ApplyPage() {
  const params = useParams();
  const jobId = String(params.jobId || "");
  const [job, setJob] = useState<JobPublic | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const questions = job?.application_questions || [];

  useEffect(() => {
    if (!jobId) return;
    (async () => {
      try {
        const res = await fetch(`/api/apply/${jobId}`);
        if (!res.ok) throw new Error(await res.text());
        const data = (await res.json()) as JobPublic;
        setJob(data);
        const initial: Record<string, string> = {};
        for (const q of data.application_questions || []) {
          initial[q.id] = "";
        }
        setAnswers(initial);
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
      for (const q of questions) {
        const value = (answers[q.id] || "").trim();
        if (q.required) {
          if (q.type === "time_interval") {
            const { start } = parseTimeInterval(value);
            if (!start) throw new Error(`Please answer: ${q.label}`);
          } else if (!value) {
            throw new Error(`Please answer: ${q.label}`);
          }
        }
      }

      const trimmedAnswers: Record<string, string> = {};
      for (const q of questions) {
        const value = (answers[q.id] || "").trim();
        if (value) trimmedAnswers[q.id] = value;
      }

      const presign = await fetch(`/api/apply/${jobId}/presign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          filename: file.name,
          content_type: file.type || "application/pdf",
          answers: trimmedAnswers,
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
        <p className="page-kicker">{job.company_name}</p>
        <h1 className="page-title">Thanks, {name.trim().split(" ")[0] || "there"}</h1>
        <p className="muted" style={{ marginTop: "0.75rem", maxWidth: 420 }}>
          Your resume for <strong style={{ color: "var(--ink)", fontWeight: 600 }}>{job.title}</strong>{" "}
          is in review. If you&apos;re a fit, you&apos;ll get an interview invite.
        </p>
      </main>
    );
  }

  return (
    <main className="shell page">
      <header style={{ marginBottom: "1.5rem" }}>
        <h1 className="page-title" style={{ margin: 0, fontSize: "clamp(1.75rem, 3vw, 2.25rem)" }}>
          {job?.company_name || "…"}
        </h1>
        <p className="muted" style={{ margin: "0.35rem 0 0", fontSize: "0.875rem" }}>
          {job ? "Job application" : "Loading role…"}
        </p>
      </header>

      <div
        style={{
          display: "grid",
          gap: "1.25rem",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))",
          alignItems: "start",
        }}
      >
        <section className="surface" style={{ padding: "1.25rem 1.35rem" }}>
          <p className="page-kicker" style={{ marginBottom: "0.35rem" }}>
            Role
          </p>
          <h2 className="page-title" style={{ fontSize: "1.25rem", margin: 0 }}>
            {job?.title || "…"}
          </h2>
          {job ? (
            <p
              className="muted"
              style={{
                margin: "1rem 0 0",
                whiteSpace: "pre-wrap",
                fontSize: "0.9375rem",
                lineHeight: 1.55,
              }}
            >
              {job.job_description}
            </p>
          ) : (
            <p className="muted" style={{ margin: "1rem 0 0" }}>
              Loading job posting…
            </p>
          )}
        </section>

        <section className="surface" style={{ padding: "1.25rem 1.35rem" }}>
          <h2 style={{ margin: "0 0 0.85rem", fontSize: "0.95rem" }}>Your application</h2>
          <div style={{ display: "grid", gap: "0.7rem" }}>
            <label style={{ display: "grid", gap: "0.35rem" }}>
              <span style={{ fontSize: "0.8125rem", fontWeight: 500 }}>
                Full name
                <RequiredMark />
              </span>
              <input
                className="field"
                placeholder="Full name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!job || busy}
              />
            </label>
            <label style={{ display: "grid", gap: "0.35rem" }}>
              <span style={{ fontSize: "0.8125rem", fontWeight: 500 }}>
                Email
                <RequiredMark />
              </span>
              <input
                className="field"
                type="email"
                placeholder="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={!job || busy}
              />
            </label>

            {questions.map((q) => (
              <label key={q.id} style={{ display: "grid", gap: "0.35rem" }}>
                <span style={{ fontSize: "0.8125rem", fontWeight: 500 }}>
                  {q.label}
                  {q.required ? <RequiredMark /> : null}
                </span>
                <QuestionField
                  question={q}
                  value={answers[q.id] || ""}
                  disabled={!job || busy}
                  onChange={(next) => setAnswers((prev) => ({ ...prev, [q.id]: next }))}
                />
              </label>
            ))}

            <ResumeDropzone
              file={file}
              disabled={!job || busy}
              onFile={setFile}
              onInvalid={(message) => setError(message || null)}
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
      </div>
    </main>
  );
}
