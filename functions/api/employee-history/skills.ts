import type { Env } from "../../lib/types";
import { historyUser, fail, validYear, employeeExists, logStmt } from "../../lib/employeeHistory";

// PUT /api/employee-history/skills — { employee_id, year_be, skills: [{ skill, score }] }
// แทนที่คะแนนทั้งชุดของปีนั้น ; ส่ง skills ว่าง = ลบคะแนนของปีนั้น
export const onRequestPut: PagesFunction<Env> = async (ctx) => {
  const user = await historyUser(ctx.env, ctx.request);
  if (user instanceof Response) return user;
  const b = await ctx.request.json().catch(() => ({})) as { employee_id?: number; year_be?: number; skills?: { skill: string; score: number }[] };
  const db = ctx.env.HR_DB;
  if (!validYear(b.year_be)) return fail("ระบุปี พ.ศ. ให้ถูกต้อง");
  if (!Array.isArray(b.skills)) return fail("ไม่มีคะแนนให้บันทึก");
  const skills = b.skills.map(s => ({ skill: String(s?.skill ?? "").trim(), score: s?.score }));
  if (skills.length > 0 && (skills.length < 3 || skills.length > 10)) return fail("แผนภูมิเรดาร์ต้องมี 3–10 ทักษะ");
  if (skills.some(s => !s.skill || typeof s.score !== "number" || !(s.score >= 0 && s.score <= 5))) return fail("กรอกชื่อทักษะและคะแนน 0–5 ให้ครบทุกข้อ");
  if (new Set(skills.map(s => s.skill)).size !== skills.length) return fail("ชื่อทักษะซ้ำกัน");
  if (!(await employeeExists(db, b.employee_id))) return fail("ไม่พบพนักงานนี้", 404);
  const year = b.year_be;
  await db.batch([
    db.prepare("DELETE FROM employee_skill_scores WHERE employee_id = ? AND year_be = ?").bind(b.employee_id!, year),
    ...skills.map((s, i) => db.prepare(
      "INSERT INTO employee_skill_scores (employee_id, year_be, skill, score, sort_order, updated_by) VALUES (?,?,?,?,?,?)"
    ).bind(b.employee_id!, year, s.skill, s.score, i, user.full_name)),
    logStmt(db, user, "save_skills", b.employee_id!, `${year} จำนวน ${skills.length} ทักษะ`),
  ]);
  return Response.json({ ok: true });
};
