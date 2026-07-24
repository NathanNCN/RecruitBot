export const RECRUITER_KEY =
  typeof window !== "undefined"
    ? localStorage.getItem("recruiter_key") || "dev-recruiter-key"
    : "dev-recruiter-key";

export function recruiterHeaders(): HeadersInit {
  return {
    "Content-Type": "application/json",
    "X-Recruiter-Key": RECRUITER_KEY,
  };
}

export type JobSummary = {
  id: string;
  title: string;
  job_description: string;
  notes: string;
  scan_context?: string;
  interview_depth?: "easy" | "medium" | "hard" | string;
  company_name?: string;
  created_at: string;
  application_count?: number;
};

export type ApplicationRow = {
  id: string;
  name: string;
  email: string;
  status: string;
  fit_score: number | null;
  fit_rationale: string;
  created_at: string;
  updated_at: string;
  content_hash: string;
  resume_id: string;
  person_id: string;
  job_id: string;
  structured_profile?: Record<string, unknown> | null;
  resume_excerpt?: string;
};

export function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}
