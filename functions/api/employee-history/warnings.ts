import type { Env } from "../../lib/types";
import { historyUser, fail, employeeExists, logStmt } from "../../lib/employeeHistory";

const LEVELS = ["ตักเตือนด้วยวาจา", "ตักเตือนเป็นลายลักษณ์อักษร", "พักงาน"];

// POST /api/employee-history/warnings — { employee_id, warn_date (ค.ศ. YYYY-MM-DD), level, reason }
export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  const user = await historyUser(ctx.env, ctx.request);
  if (user instanceof Response) return user;
  const b = await ctx.request.json().catch(() => ({})) as { employee_id?: number; warn_date?: string; level?: string; reason?: string };
  const date = String(b.warn_date ?? ""), reason = String(b.reason ?? "").trim(), level = String(b.level ?? "");
  const db = ctx.env.HR_DB;
  const yearCE = Number(date.slice(0, 4));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || yearCE < 1980 || yearCE > 2100) return fail("ระบุวันที่ตักเตือนให้ถูกต้อง");
  if (!LEVELS.includes(level)) return fail("เลือกระดับการตักเตือน");
  if (!reason) return fail("ระบุเรื่องที่ตักเตือน");
  if (!(await employeeExists(db, b.employee_id))) return fail("ไม่พบพนักงานนี้", 404);
  await db.batch([
    db.prepare("INSERT INTO employee_warnings (employee_id, warn_date, level, reason, created_by) VALUES (?,?,?,?,?)")
      .bind(b.employee_id!, date, level, reason, user.full_name),
    logStmt(db, user, "add_warning", b.employee_id!, `${date} ${level}`),
  ]);
  return Response.json({ ok: true });
};

// DELETE /api/employee-history/warnings?id=1
export const onRequestDelete: PagesFunction<Env> = async (ctx) => {
  const user = await historyUser(ctx.env, ctx.request);
  if (user instanceof Response) return user;
  const id = Number(new URL(ctx.request.url).searchParams.get("id"));
  const db = ctx.env.HR_DB;
  const row = await db.prepare("SELECT employee_id, warn_date, level, reason FROM employee_warnings WHERE id = ?").bind(id)
    .first<{ employee_id: number; warn_date: string; level: string; reason: string }>();
  if (!row) return fail("ไม่พบรายการนี้", 404);
  await db.batch([
    db.prepare("DELETE FROM employee_warnings WHERE id = ?").bind(id),
    logStmt(db, user, "delete_warning", row.employee_id, `${row.warn_date} ${row.level}: ${row.reason}`),
  ]);
  return Response.json({ ok: true });
};
