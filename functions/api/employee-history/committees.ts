import type { Env } from "../../lib/types";
import { historyUser, fail, validYear, employeeExists, logStmt } from "../../lib/employeeHistory";

// POST /api/employee-history/committees — { employee_id, year_be, committee, role }
export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  const user = await historyUser(ctx.env, ctx.request);
  if (user instanceof Response) return user;
  const b = await ctx.request.json().catch(() => ({})) as { employee_id?: number; year_be?: number; committee?: string; role?: string };
  const committee = String(b.committee ?? "").trim(), role = String(b.role ?? "").trim();
  const db = ctx.env.HR_DB;
  if (!validYear(b.year_be)) return fail("ระบุปี พ.ศ. ให้ถูกต้อง");
  if (!committee) return fail("ระบุชื่อคณะกรรมการ");
  if (!(await employeeExists(db, b.employee_id))) return fail("ไม่พบพนักงานนี้", 404);
  await db.batch([
    db.prepare("INSERT INTO employee_committees (employee_id, year_be, committee, role, created_by) VALUES (?,?,?,?,?)")
      .bind(b.employee_id!, b.year_be, committee, role || null, user.full_name),
    logStmt(db, user, "add_committee", b.employee_id!, `${b.year_be} ${committee}`),
  ]);
  return Response.json({ ok: true });
};

// DELETE /api/employee-history/committees?id=1
export const onRequestDelete: PagesFunction<Env> = async (ctx) => {
  const user = await historyUser(ctx.env, ctx.request);
  if (user instanceof Response) return user;
  const id = Number(new URL(ctx.request.url).searchParams.get("id"));
  const db = ctx.env.HR_DB;
  const row = await db.prepare("SELECT employee_id, year_be, committee FROM employee_committees WHERE id = ?").bind(id)
    .first<{ employee_id: number; year_be: number; committee: string }>();
  if (!row) return fail("ไม่พบรายการนี้", 404);
  await db.batch([
    db.prepare("DELETE FROM employee_committees WHERE id = ?").bind(id),
    logStmt(db, user, "delete_committee", row.employee_id, `${row.year_be} ${row.committee}`),
  ]);
  return Response.json({ ok: true });
};
