import { NextRequest, NextResponse } from "next/server";
import { requireRecruiter } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { ensureJobColumns } from "@/lib/schemaEnsure";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    requireRecruiter(req);
    const { id } = await ctx.params;
    const pool = getPool();
    await ensureJobColumns(pool);
    const { rows } = await pool.query(
      `SELECT
         j.*,
         c.name AS company_name,
         (
           SELECT COUNT(*)::int FROM applications a WHERE a.job_id = j.id
         ) AS application_count
       FROM jobs j
       JOIN companies c ON c.id = j.company_id
       WHERE j.id = $1`,
      [id],
    );
    if (!rows[0]) {
      return NextResponse.json({ error: "job not found" }, { status: 404 });
    }
    return NextResponse.json(rows[0]);
  } catch (e) {
    const status = (e as { status?: number }).status || 500;
    return NextResponse.json({ error: (e as Error).message }, { status });
  }
}
