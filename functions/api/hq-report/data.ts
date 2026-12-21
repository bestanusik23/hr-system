import type { Env } from "../../lib/types";
import { getTokenFromCookie, getSessionUser } from "../../lib/auth";

// GET /api/hq-report/data — raw rows for the "รายงานส่งสำนักงานใหญ่" menu (admin only).
// Everything period-specific (month cycles, counts, bands) is computed on the client
// from these rows, so one call serves any quarter/year the admin picks.

interface PlanRow { type: string; pos: string | null; plan_qty: number | null; is_closed?: number | null; division_name: string }

/** plan_qty per division + position, skipping closed (ยังไม่เปิด) slots and slots under a closed section or subdept. */
function openPlanByPosition(rows: PlanRow[]): { division_name: string; pos: string; qty: number }[] {
  const totals = new Map<string, { division_name: string; pos: string; qty: number }>();
  let subClosed = false, secClosed = false;
  for (const r of rows) {
    if (r.type === "division") { subClosed = false; secClosed = false; continue; }
    if (r.type === "subdept") { subClosed = !!r.is_closed; secClosed = false; continue; }
    if (r.type === "section") { secClosed = !!r.is_closed; continue; }
    if (r.type !== "slot" || subClosed || secClosed || r.is_closed) continue;
    const qty = Number(r.plan_qty) || 0;
    const pos = (r.pos ?? "").trim();
    if (qty <= 0 || !pos) continue;
    const key = `${r.division_name}|${pos}`;
    const t = totals.get(key) ?? { division_name: r.division_name, pos, qty: 0 };
    t.qty += qty;
    totals.set(key, t);
  }
  return [...totals.values()];
}

export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  const user = await getSessionUser(ctx.env.HR_DB, getTokenFromCookie(ctx.request));
  if (!user) return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  if (user.role !== "admin") return Response.json({ ok: false, error: "เฉพาะผู้ดูแลระบบเท่านั้น" }, { status: 403 });

  const db = ctx.env.HR_DB;
  // The report must keep working before migration 0049 has been run.
  const optional = (sql: string) => db.prepare(sql).all().catch((e: unknown) => {
    if (e instanceof Error && e.message.includes("no such table")) return { results: [] };
    throw e;
  });
  try {
    const [employees, plan, lineMap, extras, laborCost, payrollDeptMap, otActual] = await Promise.all([
      db.prepare(`
        SELECT e.id, e.prefix, e.full_name, e.position, e.emp_type, e.emp_status,
               e.start_date, e.resign_date, e.resign_reason, e.resign_type,
               COALESCE(dv.name, '') AS division_name
        FROM employees e
        LEFT JOIN divisions dv ON dv.id = e.division_id
      `).all(),
      // Ordered rows (mp.* keeps working before migration 0051 adds is_closed); summed below,
      // leaving out posts under a section/subdept marked ยังไม่เปิดแผนก.
      db.prepare(`
        SELECT mp.*, COALESCE(dv.name, '') AS division_name
        FROM manpower_plan mp
        LEFT JOIN divisions dv ON dv.id = mp.div_id
        WHERE mp.is_active = 1
        ORDER BY mp.sort_order
      `).all(),
      db.prepare("SELECT division_name, position, line FROM hq_line_map").all(),
      db.prepare("SELECT employee_id, age, sourcing_channel, reason FROM hq_report_extra").all(),
      // SELECT * so the report keeps working before migration 0050 adds the ot / shift columns.
      optional("SELECT * FROM hq_labor_cost"),
      optional("SELECT dept_name, line FROM hq_payroll_dept_map"),
      // Actual OT/shift pay keyed in เมนู ประมาณการ OT และจ่ายจริง (year_month is พ.ศ., e.g. 2569-10).
      // Used for a month whose OT payroll (the next month's) has not been uploaded yet.
      optional(`
        SELECT m.year_month, c.name AS category, c.header_path, m.actual_amount AS amount
        FROM ot_monthly m JOIN ot_categories c ON c.id = m.category_id
        WHERE m.actual_amount > 0
      `),
    ]);
    return Response.json({
      ok: true,
      employees: employees.results ?? [],
      plan: openPlanByPosition((plan.results ?? []) as unknown as PlanRow[]),
      lineMap: lineMap.results ?? [],
      extras: extras.results ?? [],
      laborCost: laborCost.results ?? [],
      payrollDeptMap: payrollDeptMap.results ?? [],
      otActual: otActual.results ?? [],
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("no such table")) {
      return Response.json({ ok: false, error: "ยังไม่ได้รัน migration 0048_hq_report.sql ใน D1 Console" }, { status: 500 });
    }
    return Response.json({ ok: false, error: msg }, { status: 500 });
  }
};
