export function interviewApiBase(): string {
  return (
    process.env.INTERVIEW_API_URL ||
    process.env.NEXT_PUBLIC_INTERVIEW_API_URL ||
    "http://localhost:8000"
  );
}

export function recruiterKey(): string {
  return process.env.RECRUITER_API_KEY || "dev-recruiter-key";
}

export type TranscriptTurn = {
  role: "assistant" | "candidate";
  text: string;
  question_index?: number;
  is_follow_up?: boolean;
};

export type InterviewSession = {
  interview_id: string;
  candidate_name: string;
  status: string;
  current_index: number;
  total_questions: number;
  awaiting_follow_up: boolean;
  current_question: string | null;
  transcript: TranscriptTurn[];
  transcription?: string;
};
