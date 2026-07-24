import Link from "next/link";

export default function HomePage() {
  return (
    <main>
      <div
        className="shell"
        style={{
          minHeight: "100vh",
          display: "grid",
          alignContent: "center",
          gap: "1rem",
          padding: "2rem 0",
          maxWidth: 560,
        }}
      >
        <p className="page-kicker">RecruitBot</p>
        <h1 className="page-title" style={{ fontSize: "clamp(1.75rem, 3vw, 2.25rem)" }}>
          Screen candidates with resume-fit ranking and voice interviews
        </h1>
        <p className="muted" style={{ margin: 0, maxWidth: 440 }}>
          Create a job, share an apply link, review ranked applicants, then invite the best fits to a
          personalized interview.
        </p>
        <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap", marginTop: "0.5rem" }}>
          <Link className="btn" href="/dashboard">
            Open dashboard
          </Link>
          <Link className="btn btn-ghost" href="/dashboard/results">
            Interview results
          </Link>
        </div>
      </div>
    </main>
  );
}
