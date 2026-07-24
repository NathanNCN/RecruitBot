import { NextRequest, NextResponse } from "next/server";
import { requireRecruiter } from "@/lib/auth";
import { getPool } from "@/lib/db";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    requireRecruiter(req);
    const { id } = await ctx.params;
    const pool = getPool();
    const { rows } = await pool.query(
      `SELECT id, name, email, status, fit_score, fit_rationale, content_hash, created_at, updated_at
       FROM candidates
       WHERE batch_id = $1
       ORDER BY fit_score DESC NULLS LAST, created_at ASC`,
      [id],
    );
    return NextResponse.json({ candidates: rows });
  } catch (e) {
    const status = (e as { status?: number }).status || 500;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}
