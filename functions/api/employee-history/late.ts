import type { Env } from "../../lib/types";
import { historyUser, fail, validYear, logStmt, NOT_DOCTOR_SQL } from "../../lib/employeeHistory";

// GET /api/employee-history/late?year=2569&month=11 — นาทีมาสายของทุกคนในเดือนนั้น
export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  const user = await historyUser(ctx.env, ctx.request);
  if (user instanceof Response) return user;
  const url = new URL(ctx.request.url);
  const year = Number(url.searchParams.get("year")), month = Number(url.searchParams.get("month"));
  if (!validYear(year) || !Number.isInteger(month) || month < 1 || month > 12) return fail("ระบุปี พ.ศ. และเดือนให้ถูกต้อง");
  const rows = await ctx.env.HR_DB.prepare(
    "SELECT employee_id, minutes FROM employee_late_monthly WHERE year_be = ? AND month = ?"
  ).bind(year, month).all();
  return Response.json({ ok: true, rows: rows.results ?? [] });
};

// PUT /api/employee-history/late — { year, month, rows: [{ employee_id, minutes | null }] } ; null = ลบค่าที่บันทึกไว้
export const onRequestPut: PagesFunction<Env> = async (ctx) => {
  const user = await historyUser(ctx.env, ctx.request);
  if (user instanceof Response) return user;
  const body = await ctx.request.json().catch(() => null) as
    { year?: number; month?: number; rows?: { employee_id: number; minutes: number | null }[] } | null;
  const { year, month, rows } = body ?? {};
  if (!validYear(year) || !Number.isInteger(month) || month! < 1 || month! > 12) return fail("ระบุปี พ.ศ. และเดือนให้ถูกต้อง");
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 1000) return fail("ไม่มีรายการให้บันทึก");
  if (rows.some(r => !Number.isInteger(r?.employee_id) || (r.minutes !== null && (!Number.isInteger(r.minutes) || r.minutes < 0 || r.minutes > 20000)))) {
    return fail("นาทีมาสายต้องเป็นจำนวนเต็ม 0 ขึ้นไป");
  }

  const db = ctx.env.HR_DB;
  const valid = new Set(((await db.prepare(`SELECT e.id FROM employees e WHERE ${NOT_DOCTOR_SQL}`).all<{ id: number }>()).results ?? []).map(r => r.id));
  if (rows.some(r => !valid.has(r.employee_id))) return fail("มีรายการที่ไม่ตรงกับพนักงานในระบบ");

  await db.batch([
    ...rows.map(r => r.minutes === null
      ? db.prepare("DELETE FROM employee_late_monthly WHERE employee_id = ? AND year_be = ? AND month = ?").bind(r.employee_id, year, month!)
      : db.prepare(`
          INSERT INTO employee_late_monthly (employee_id, year_be, month, minutes, updated_by) VALUES (?,?,?,?,?)
          ON CONFLICT(employee_id, year_be, month) DO UPDATE SET
            minutes = excluded.minutes, updated_by = excluded.updated_by, updated_at = datetime('now')
        `).bind(r.employee_id, year, month!, r.minutes, user.full_name)),
    logStmt(db, user, "save_late_minutes", null, `${month}/${year} จำนวน ${rows.length} คน`),
  ]);
  return Response.json({ ok: true, saved: rows.length });
};
