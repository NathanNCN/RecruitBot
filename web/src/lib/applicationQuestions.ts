export type ApplicationQuestionType =
  | "short_text"
  | "long_text"
  | "number"
  | "date"
  | "time_interval";

export type ApplicationQuestion = {
  id: string;
  label: string;
  type: ApplicationQuestionType;
  required: boolean;
};

export type ApplicationAnswers = Record<string, string>;

export type TimeIntervalValue = {
  start: string;
  end: string;
};

export const MAX_APPLICATION_QUESTIONS = 12;

export const QUESTION_TYPE_OPTIONS: { value: ApplicationQuestionType; label: string }[] = [
  { value: "short_text", label: "Short text" },
  { value: "long_text", label: "Long text" },
  { value: "number", label: "Number / phone" },
  { value: "date", label: "Date" },
  { value: "time_interval", label: "Time interval" },
];

export const SUGGESTED_APPLICATION_QUESTIONS: Omit<ApplicationQuestion, "id">[] = [
  { label: "Location", type: "short_text", required: true },
  { label: "Phone number", type: "number", required: true },
  { label: "LinkedIn / portfolio URL", type: "short_text", required: false },
  { label: "Years of relevant experience", type: "number", required: false },
  { label: "Earliest start date", type: "date", required: false },
  { label: "Work experience dates", type: "time_interval", required: false },
  { label: "Why do you want this role?", type: "long_text", required: true },
  { label: "Why should we hire you?", type: "long_text", required: true },
  { label: "Work authorization / visa status", type: "short_text", required: false },
];

const TYPES = new Set<ApplicationQuestionType>([
  "short_text",
  "long_text",
  "number",
  "date",
  "time_interval",
]);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const NUMBER_RE = /^[\d+\s().-]{1,32}$/;

function newQuestionId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `q_${Math.random().toString(36).slice(2, 10)}`;
}

export function createQuestion(
  partial: Omit<ApplicationQuestion, "id"> & { id?: string },
): ApplicationQuestion {
  return {
    id: partial.id || newQuestionId(),
    label: partial.label.trim(),
    type: partial.type,
    required: Boolean(partial.required),
  };
}

export function questionTypeLabel(type: ApplicationQuestionType): string {
  return QUESTION_TYPE_OPTIONS.find((o) => o.value === type)?.label || type;
}

export function parseTimeInterval(raw: string | undefined | null): TimeIntervalValue {
  if (!raw || !raw.trim()) return { start: "", end: "" };
  try {
    const parsed = JSON.parse(raw) as Partial<TimeIntervalValue>;
    return {
      start: String(parsed.start || "").trim(),
      end: String(parsed.end || "").trim(),
    };
  } catch {
    return { start: "", end: "" };
  }
}

export function serializeTimeInterval(value: TimeIntervalValue): string {
  const start = value.start.trim();
  const end = value.end.trim();
  if (!start && !end) return "";
  return JSON.stringify({ start, end });
}

export function formatAnswerForDisplay(
  type: ApplicationQuestionType | undefined,
  value: string,
): string {
  if (!value) return "";
  if (type === "time_interval") {
    const { start, end } = parseTimeInterval(value);
    if (!start && !end) return "";
    return `${start || "—"} → ${end || "Present"}`;
  }
  return value;
}

/** Normalize + validate recruiter-submitted questions. Throws Error on bad input. */
export function normalizeApplicationQuestions(raw: unknown): ApplicationQuestion[] {
  if (raw == null) return [];
  if (!Array.isArray(raw)) {
    throw new Error("application_questions must be an array");
  }
  if (raw.length > MAX_APPLICATION_QUESTIONS) {
    throw new Error(`At most ${MAX_APPLICATION_QUESTIONS} application questions allowed`);
  }

  const seenLabels = new Set<string>();
  const out: ApplicationQuestion[] = [];

  for (const item of raw) {
    if (!item || typeof item !== "object") {
      throw new Error("Each application question must be an object");
    }
    const row = item as Record<string, unknown>;
    const label = String(row.label || "").trim();
    if (!label) {
      throw new Error("Each application question needs a non-empty label");
    }
    const labelKey = label.toLowerCase();
    if (seenLabels.has(labelKey)) {
      throw new Error(`Duplicate application question: ${label}`);
    }
    seenLabels.add(labelKey);

    const typeRaw = String(row.type || "short_text").trim() as ApplicationQuestionType;
    if (!TYPES.has(typeRaw)) {
      throw new Error(`Invalid question type: ${typeRaw}`);
    }

    const id = String(row.id || "").trim() || newQuestionId();
    out.push({
      id,
      label,
      type: typeRaw,
      required: Boolean(row.required),
    });
  }

  return out;
}

function assertTypedValue(q: ApplicationQuestion, value: string): void {
  if (!value) return;

  if (q.type === "number") {
    if (!NUMBER_RE.test(value) || !/\d/.test(value)) {
      throw new Error(`Enter a valid number or phone for: ${q.label}`);
    }
    return;
  }

  if (q.type === "date") {
    if (!DATE_RE.test(value)) {
      throw new Error(`Enter a valid date for: ${q.label}`);
    }
    return;
  }

  if (q.type === "time_interval") {
    const { start, end } = parseTimeInterval(value);
    if (!start && !end) return;
    if (!start || !DATE_RE.test(start)) {
      throw new Error(`Enter a valid start date for: ${q.label}`);
    }
    if (end && !DATE_RE.test(end)) {
      throw new Error(`Enter a valid end date for: ${q.label}`);
    }
    if (end && start > end) {
      throw new Error(`Start date must be before end date for: ${q.label}`);
    }
  }
}

export function validateApplicationAnswers(
  questions: ApplicationQuestion[],
  answers: unknown,
): ApplicationAnswers {
  const src =
    answers && typeof answers === "object" && !Array.isArray(answers)
      ? (answers as Record<string, unknown>)
      : {};

  const allowed = new Set(questions.map((q) => q.id));
  const out: ApplicationAnswers = {};

  for (const [key, value] of Object.entries(src)) {
    if (!allowed.has(key)) continue;
    out[key] = String(value ?? "").trim();
  }

  for (const q of questions) {
    let value = (out[q.id] || "").trim();

    if (q.type === "time_interval") {
      const interval = parseTimeInterval(value);
      value = serializeTimeInterval(interval);
      if (value) out[q.id] = value;
      else delete out[q.id];
    }

    const finalValue = (out[q.id] || "").trim();
    if (q.required && !finalValue) {
      throw new Error(`Answer required for: ${q.label}`);
    }
    if (finalValue) {
      assertTypedValue(q, finalValue);
      out[q.id] = finalValue;
    } else {
      delete out[q.id];
    }
  }

  return out;
}
