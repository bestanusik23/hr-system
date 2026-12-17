import type { Env } from "../../lib/types";
import { historyUser, NOT_DOCTOR_SQL } from "../../lib/employeeHistory";

// GET /api/employee-history — รายชื่อพนักงานสำหรับเลือกดูประวัติ (ไม่รวมแพทย์)
export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  const user = await historyUser(ctx.env, ctx.request);
  if (user instanceof Response) return user;
  const rows = await ctx.env.HR_DB.prepare(`
    SELECT e.id, e.emp_code, e.full_name, e.position, e.emp_status, e.resign_date, e.job_level, d.name AS department_name
    FROM employees e LEFT JOIN departments d ON d.id = e.department_id
    WHERE COALESCE(e.eval_only,0) = 0 AND ${NOT_DOCTOR_SQL}
    ORDER BY e.emp_status = 'resigned', d.name, e.full_name
  `).all();
  return Response.json({ ok: true, employees: rows.results ?? [] });
};
