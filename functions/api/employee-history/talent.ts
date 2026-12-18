// รองผู้อำนวยการฝ่าย/ผู้อำนวยการฝ่ายที่ไม่มีแผนก แสดงเป็น "ฝ่ายบริหาร" ในรายงานของฝ่ายนั้น
import type { Env } from "../../lib/types";
import { historyUser, fail, validYear, NOT_DOCTOR_SQL, shortCategory } from "../../lib/employeeHistory";

// GET /api/employee-history/talent?year=2569 — ข้อมูลจัดกลุ่มศักยภาพของทุกคนที่มีคะแนนประเมินประจำปีรายด้านในปีนั้น
// (รายงานสรุปรายแผนกสำหรับผู้บริหาร ไม่แสดงในใบประวัติรายบุคคล)
// รายชื่อที่ HR ระบุว่าไม่ต้องประเมิน (ไม่นับในจำนวนต้องประเมิน) โดยไม่แก้ข้อมูลพนักงาน
const NOT_EXPECTED = ["EMP0085"];

export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  const user = await historyUser(ctx.env, ctx.request);
  if (user instanceof Response) return user;
  const year = Number(new URL(ctx.request.url).searchParams.get("year"));
  if (!validYear(year)) return fail("ระบุปี พ.ศ. ให้ถูกต้อง");

  const rows = (await ctx.env.HR_DB.prepare(`
    SELECT e.id, e.emp_code, e.full_name, e.position, e.emp_status, COALESCE(d.name, CASE WHEN e.position LIKE '%รองผู้อำนวยการ%' OR e.position LIKE '%ผู้อำนวยการฝ่าย%' THEN 'ฝ่ายบริหาร' END) AS department_name, dv.name AS division_name,
           s.level_group, s.scores_json, s.total, s.grade,
           (SELECT COUNT(*) FROM employee_committees c WHERE c.employee_id = e.id AND c.year_be = s.year_be) AS committees,
           (SELECT COUNT(*) FROM employee_warnings w WHERE w.employee_id = e.id
              AND s.year_be IN (CAST(substr(w.warn_date, 1, 4) AS INTEGER), CAST(substr(w.warn_date, 1, 4) AS INTEGER) + 543) AND instr(w.level, 'ลายลักษณ์') > 0) AS written
    FROM employee_eval_scores s
    JOIN employees e ON e.id = s.employee_id
    LEFT JOIN departments d ON d.id = e.department_id
    LEFT JOIN divisions dv ON dv.id = e.division_id
    WHERE s.year_be = ? AND ${NOT_DOCTOR_SQL}
    ORDER BY dv.name, d.name, e.full_name
  `).bind(year).all<{
    id: number; emp_code: string | null; full_name: string; position: string | null; emp_status: string;
    department_name: string | null; division_name: string | null; level_group: string; scores_json: string;
    total: number; grade: string; committees: number; written: number;
  }>()).results ?? [];

  // จำนวนพนักงานที่ต้องประเมินแต่ละแผนก (ไว้เทียบว่าประเมินครบหรือยัง) — เกณฑ์เดียวกับรอบประเมินประจำปี:
  // บรรจุแล้ว (ไม่ใช่ทดลองงาน ไม่ลาออก) เริ่มงานก่อนปีที่ประเมิน (ปี 2569 → เริ่มงานปี 2568 ลงมา)
  // ไม่รวมแพทย์ Part time และรายชื่อเฉพาะประเมิน
  const staff = (await ctx.env.HR_DB.prepare(`
    SELECT e.id, e.full_name, e.emp_status, COALESCE(d.name, CASE WHEN e.position LIKE '%รองผู้อำนวยการ%' OR e.position LIKE '%ผู้อำนวยการฝ่าย%' THEN 'ฝ่ายบริหาร' END) AS department_name, dv.name AS division_name
    FROM employees e
    LEFT JOIN departments d ON d.id = e.department_id
    LEFT JOIN divisions dv ON dv.id = e.division_id
    WHERE COALESCE(e.eval_only,0) = 0 AND e.emp_status NOT IN ('resigned', 'probation')
      AND COALESCE(e.emp_type,'') NOT LIKE 'Part%time%' AND ${NOT_DOCTOR_SQL}
      AND (e.start_date IS NULL OR e.start_date < ?)
      AND e.emp_code NOT IN (${NOT_EXPECTED.map(c => `'${c}'`).join(",")})
    ORDER BY dv.name, d.name, e.full_name
  `).bind(`${year - 543}-01-01`).all<{ id: number; full_name: string; emp_status: string; department_name: string | null; division_name: string | null }>()).results ?? [];

  return Response.json({
    ok: true,
    staff,
    rows: rows.map(({ scores_json, ...r }) => ({
      ...r,
      scores: (JSON.parse(scores_json) as { name: string; score: number; max: number }[])
        .map(x => ({ label: shortCategory(x.name), score: x.score, max: x.max })),
    })),
  });
};
