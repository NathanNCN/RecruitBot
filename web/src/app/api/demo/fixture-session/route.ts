import { NextRequest, NextResponse } from "next/server";
import { requireRecruiter } from "@/lib/auth";
import { interviewApiBase, recruiterKey } from "@/lib/config";

export async function POST(req: NextRequest) {
  try {
    requireRecruiter(req);
    const res = await fetch(`${interviewApiBase()}/v1/sessions/fixture`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Recruiter-Key": recruiterKey(),
      },
      body: JSON.stringify({}),
    });
    const text = await res.text();
    if (!res.ok) {
      return NextResponse.json({ error: text }, { status: res.status });
    }
    return NextResponse.json(JSON.parse(text));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
