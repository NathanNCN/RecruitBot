import { NextRequest } from "next/server";
import { recruiterKey } from "./config";

export function requireRecruiter(req: NextRequest): void {
  const key =
    req.headers.get("x-recruiter-key") ||
    req.cookies.get("recruiter_key")?.value ||
    "";
  if (key !== recruiterKey()) {
    const err = new Error("Unauthorized");
    (err as Error & { status: number }).status = 401;
    throw err;
  }
}
