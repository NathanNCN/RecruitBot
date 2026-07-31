import type { ApplicationAnswers, ApplicationQuestion } from "./applicationQuestions";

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
  application_questions?: ApplicationQuestion[];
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
  application_answers?: ApplicationAnswers | null;
};

export type InterviewProgress = "opened" | "in_progress" | "completed";

export type InterviewRow = {
  interview_id: string;
  application_id: string;
  name: string;
  email: string;
  progress: InterviewProgress;
  interview_status: string;
  invited_at: string;
  started_at: string | null;
  completed_at: string | null;
  overall_score: number | null;
  summary: string | null;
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
