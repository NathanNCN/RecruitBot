"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { InterviewSession } from "@/lib/config";

const API =
  process.env.NEXT_PUBLIC_INTERVIEW_API_URL || "http://localhost:8000";

type Props = {
  token: string;
};

export function InterviewRoom({ token }: Props) {
  const [session, setSession] = useState<InterviewSession | null>(null);
  const [streaming, setStreaming] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [textFallback, setTextFallback] = useState("");
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const refresh = useCallback(async () => {
    const res = await fetch(`${API}/v1/interviews/${token}`);
    if (!res.ok) throw new Error(await res.text());
    const data = (await res.json()) as InterviewSession;
    setSession(data);
    return data;
  }, [token]);

  const streamQuestion = useCallback(async () => {
    setStreaming("");
    setBusy(true);
    try {
      const res = await fetch(`${API}/v1/interviews/${token}/stream`);
      if (!res.ok || !res.body) throw new Error("Failed to stream question");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let assembled = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";
        for (const part of parts) {
          const lines = part.split("\n");
          let event = "message";
          let data = "";
          for (const line of lines) {
            if (line.startsWith("event:")) event = line.slice(6).trim();
            if (line.startsWith("data:")) data += line.slice(5).trim();
          }
          if (event === "token") {
            assembled += data;
            setStreaming(assembled);
          }
        }
      }
      await refresh();
      setStreaming("");
    } finally {
      setBusy(false);
    }
  }, [token, refresh]);

  useEffect(() => {
    refresh()
      .then(async (s) => {
        if (s.status !== "completed" && s.status !== "awaiting_score") {
          await streamQuestion();
        }
      })
      .catch((e: Error) => setError(e.message));
  }, [refresh, streamQuestion]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [session, streaming]);

  async function startRecording() {
    setError(null);
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const recorder = new MediaRecorder(stream);
    chunksRef.current = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    recorder.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunksRef.current, { type: "audio/webm" });
      await submitAudio(blob);
    };
    mediaRef.current = recorder;
    recorder.start();
    setRecording(true);
  }

  function stopRecording() {
    mediaRef.current?.stop();
    setRecording(false);
  }

  async function submitAudio(blob: Blob) {
    setBusy(true);
    try {
      const form = new FormData();
      form.append("audio", blob, "answer.webm");
      const res = await fetch(`${API}/v1/interviews/${token}/answer`, {
        method: "POST",
        body: form,
      });
      if (!res.ok) throw new Error(await res.text());
      const data = (await res.json()) as InterviewSession;
      setSession(data);
      if (data.status !== "completed" && data.status !== "awaiting_score") {
        await streamQuestion();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to submit audio");
    } finally {
      setBusy(false);
    }
  }

  async function submitText() {
    if (!textFallback.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`${API}/v1/interviews/${token}/answer-text`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: textFallback }),
      });
      if (!res.ok) throw new Error(await res.text());
      const data = (await res.json()) as InterviewSession;
      setSession(data);
      setTextFallback("");
      if (data.status !== "completed" && data.status !== "awaiting_score") {
        await streamQuestion();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to submit answer");
    } finally {
      setBusy(false);
    }
  }

  if (error) {
    return (
      <div className="shell rise" style={{ padding: "4rem 0" }}>
        <p className="muted">Could not load interview</p>
        <h1>{error}</h1>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="shell rise" style={{ padding: "4rem 0" }}>
        <p className="muted">Preparing your interview…</p>
      </div>
    );
  }

  const done =
    session.status === "completed" || session.status === "awaiting_score";

  return (
    <div className="shell rise" style={{ padding: "2rem 0 4rem" }}>
      <header style={{ marginBottom: "1.5rem" }}>
        <p className="muted" style={{ margin: 0 }}>
          RecruitBot interview
        </p>
        <h1 style={{ margin: "0.25rem 0 0", fontSize: "clamp(2rem, 4vw, 3rem)" }}>
          {session.candidate_name || "Candidate"}
        </h1>
        <p className="muted">
          {done
            ? "Interview complete — thanks. Your answers are being scored."
            : `Question ${Math.min(session.current_index + 1, session.total_questions)} of ${session.total_questions}`}
        </p>
      </header>

      <div
        className="surface"
        style={{
          borderRadius: 24,
          padding: "1.25rem",
          minHeight: 420,
          display: "flex",
          flexDirection: "column",
          gap: "0.85rem",
        }}
      >
        <div style={{ flex: 1, overflowY: "auto", maxHeight: 480 }}>
          {session.transcript.map((turn, i) => (
            <div
              key={`${i}-${turn.role}`}
              style={{
                marginBottom: "0.85rem",
                display: "flex",
                justifyContent: turn.role === "candidate" ? "flex-end" : "flex-start",
              }}
            >
              <div
                style={{
                  maxWidth: "85%",
                  padding: "0.85rem 1rem",
                  borderRadius: 16,
                  background:
                    turn.role === "candidate"
                      ? "rgba(15, 107, 92, 0.12)"
                      : "rgba(28, 25, 20, 0.06)",
                }}
              >
                <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>
                  {turn.role === "candidate" ? "You" : "Interviewer"}
                  {turn.is_follow_up ? " · follow-up" : ""}
                </div>
                <div>{turn.text}</div>
              </div>
            </div>
          ))}
          {streaming && (
            <div style={{ marginBottom: "0.85rem" }}>
              <div
                style={{
                  maxWidth: "85%",
                  padding: "0.85rem 1rem",
                  borderRadius: 16,
                  background: "rgba(28, 25, 20, 0.06)",
                }}
              >
                <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>
                  Interviewer
                </div>
                <div>{streaming}</div>
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {!done && (
          <div
            style={{
              borderTop: "1px solid var(--line)",
              paddingTop: "1rem",
              display: "grid",
              gap: "0.75rem",
            }}
          >
            <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
              {!recording ? (
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() => startRecording().catch((e) => setError(String(e)))}
                >
                  Hold to talk — start
                </button>
              ) : (
                <button className="btn recording" onClick={stopRecording}>
                  Stop & submit
                </button>
              )}
              <button
                className="btn btn-ghost"
                disabled={busy || recording}
                onClick={() => streamQuestion().catch((e) => setError(String(e)))}
              >
                Replay question
              </button>
            </div>
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <input
                className="field"
                placeholder="Text fallback if mic is unavailable"
                value={textFallback}
                onChange={(e) => setTextFallback(e.target.value)}
                disabled={busy || recording}
              />
              <button
                className="btn btn-ghost"
                disabled={busy || recording || !textFallback.trim()}
                onClick={submitText}
              >
                Send
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
