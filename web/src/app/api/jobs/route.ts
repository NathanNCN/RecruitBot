import { NextRequest, NextResponse } from "next/server";
import { requireRecruiter } from "@/lib/auth";
import { getPool } from "@/lib/db";

const DEFAULT_COMPANY_ID = "00000000-0000-4000-8000-000000000001";

async function findOrCreateCompany(
  pool: ReturnType<typeof getPool>,
  companyId: string | undefined,
  companyName: string,
): Promise<string> {
  if (companyId) {
    const byId = await pool.query(`SELECT id FROM companies WHERE id = $1`, [companyId]);
    if (byId.rows[0]) return byId.rows[0].id as string;
  }

  const byName = await pool.query(
    `SELECT id FROM companies WHERE lower(name) = lower($1) LIMIT 1`,
    [companyName],
  );
  if (byName.rows[0]) return byName.rows[0].id as string;

  try {
    const inserted = await pool.query(
      `INSERT INTO companies (name) VALUES ($1) RETURNING id`,
      [companyName],
    );
    return inserted.rows[0].id as string;
  } catch {
    const again = await pool.query(
      `SELECT id FROM companies WHERE lower(name) = lower($1) LIMIT 1`,
      [companyName],
    );
    if (again.rows[0]) return again.rows[0].id as string;
    return DEFAULT_COMPANY_ID;
  }
}

export async function POST(req: NextRequest) {
  try {
    requireRecruiter(req);
    const body = await req.json();
    const job_description = String(body.job_description || "").trim();
    const notes = String(body.notes || "");
    const title = String(body.title || "Open role").trim() || "Open role";
    const company_name = String(body.company_name || "Demo Company").trim() || "Demo Company";
    if (!job_description) {
      return NextResponse.json({ error: "job_description required" }, { status: 400 });
    }

    const pool = getPool();
    const companyId = await findOrCreateCompany(
      pool,
      body.company_id ? String(body.company_id) : undefined,
      company_name,
    );

    const { rows } = await pool.query(
      `INSERT INTO jobs (company_id, title, job_description, notes)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [companyId, title, job_description, notes],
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
      `SELECT j.*, c.name AS company_name
       FROM jobs j
       JOIN companies c ON c.id = j.company_id
       ORDER BY j.created_at DESC
       LIMIT 50`,
    );
    return NextResponse.json({ jobs: rows });
  } catch (e) {
    const status = (e as { status?: number }).status || 500;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}
