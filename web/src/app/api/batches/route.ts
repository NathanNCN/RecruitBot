import { NextRequest, NextResponse } from "next/server";
import { requireRecruiter } from "@/lib/auth";
import { getPool } from "@/lib/db";

export async function POST(req: NextRequest) {
  try {
    requireRecruiter(req);
    const body = await req.json();
    const job_description = String(body.job_description || "").trim();
    const notes = String(body.notes || "");
    if (!job_description) {
      return NextResponse.json({ error: "job_description required" }, { status: 400 });
    }
    const pool = getPool();
    const { rows } = await pool.query(
      `INSERT INTO batches (job_description, notes) VALUES ($1, $2) RETURNING *`,
      [job_description, notes],
    );
    return NextResponse.json(rows[0]);
  } catch (e) {
    const status = (e as { status?: number }).status || 500;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}

export async function GET(req: NextRequest) {
  try {
    requireRecruiter(req);
    const pool = getPool();
    const { rows } = await pool.query(
      `SELECT * FROM batches ORDER BY created_at DESC LIMIT 50`,
    );
    return NextResponse.json({ batches: rows });
  } catch (e) {
    const status = (e as { status?: number }).status || 500;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}
