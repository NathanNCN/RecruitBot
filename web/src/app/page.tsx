import Link from "next/link";

export default function HomePage() {
  return (
    <main>
      <div
        style={{
          minHeight: "100vh",
          display: "grid",
          alignContent: "center",
          gap: "1.25rem",
          padding: "2rem 0",
        }}
        className="shell rise"
      >
        <p className="muted" style={{ margin: 0, letterSpacing: "0.08em", textTransform: "uppercase", fontSize: 13 }}>
          Screening, made personal again
        </p>
        <h1
          className="display"
          style={{ margin: 0, fontSize: "clamp(3rem, 8vw, 5.5rem)", lineHeight: 0.95, maxWidth: 14 }}
        >
          RecruitBot
        </h1>
        <p className="muted" style={{ maxWidth: 34, fontSize: "1.15rem", margin: 0 }}>
          Every candidate gets an interview generated from their own resume — answered by voice,
          scored by an independent judge.
        </p>
        <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", marginTop: "0.5rem" }}>
          <Link className="btn" href="/dashboard">
            Open recruiter dashboard
          </Link>
          <Link className="btn btn-ghost" href="/dashboard/results">
            View scored interviews
          </Link>
        </div>
      </div>
    </main>
  );
}
