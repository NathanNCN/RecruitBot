"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type ResultRow = {
  interview_id: string;
  candidate_name: string;
  candidate_email: string;
  status: string;
  overall_score: number | null;
  summary: string;
  per_answer_grades: unknown;
  completed_at: string | null;
};

export default function ResultsPage() {
  const [rows, setRows] = useState<ResultRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/results", {
      headers: {
        "X-Recruiter-Key":
          localStorage.getItem("recruiter_key") || "dev-recruiter-key",
      },
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(await res.text());
        return res.json();
      })
      .then((data) => setRows(data.results || []))
      .catch((e: Error) => setError(e.message));
  }, []);

  return (
    <main className="shell page">
      <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap" }}>
        <div>
          <p className="page-kicker">Interviews</p>
          <h1 className="page-title">Scored interviews</h1>
        </div>
        <Link className="btn btn-ghost" href="/dashboard">
          Back to jobs
        </Link>
      </div>

      {error && <p style={{ color: "var(--danger)" }}>{error}</p>}

      <div className="surface" style={{ marginTop: "1.25rem", padding: "0.35rem 0" }}>
        {rows.map((r) => (
          <article
            key={r.interview_id}
            style={{
              padding: "1rem 1.25rem",
              borderBottom: "1px solid var(--line)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap" }}>
              <strong style={{ fontWeight: 600 }}>{r.candidate_name || "Candidate"}</strong>
              <span style={{ fontWeight: 500 }}>
                {r.overall_score != null ? `${r.overall_score.toFixed(1)} / 10` : r.status}
              </span>
            </div>
            <p className="muted" style={{ margin: "0.35rem 0 0", fontSize: "0.9rem" }}>
              {r.summary || "Awaiting score…"}
            </p>
          </article>
        ))}
        {!rows.length && !error && (
          <p className="muted" style={{ padding: "1.1rem 1.25rem" }}>
            No scored interviews yet.
          </p>
        )}
      </div>
    </main>
  );
}
