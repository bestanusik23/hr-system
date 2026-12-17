import type { Env } from "../../lib/types";
import { historyUser, fail, validYear, logStmt, NOT_DOCTOR_SQL } from "../../lib/employeeHistory";
import { gradeFromScore, truncate2, LEVEL_GROUPS } from "../../lib/annualEval";

interface Category { name: string; max: number; }

/** ด้านที่ประเมินและคะแนนเต็ม ตามแบบฟอร์ม FM-HR-01-28 ที่ใช้งานอยู่ */
async function loadForms(db: D1Database) {
  const rows = (await db.prepare(`
    SELECT t.level_group, c.name, c.weight_points AS max
    FROM annual_eval_templates t JOIN annual_eval_categories c ON c.template_id = t.id
    WHERE t.is_active = 1 ORDER BY t.level_group, c.sort_order
  `).all<{ level_group: string } & Category>()).results ?? [];
  return LEVEL_GROUPS.map(g => ({
    level_group: g as string,
    categories: rows.filter(r => r.level_group === g).map(r => ({ name: r.name, max: r.max })),
  }));
}

// GET /api/employee-history/evals?year=2569 — แบบฟอร์มทุกระดับ และคะแนนที่กรอกแล้วของปีนั้น
export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  const user = await historyUser(ctx.env, ctx.request);
  if (user instanceof Response) return user;
  const year = Number(new URL(ctx.request.url).searchParams.get("year"));
  if (!validYear(year)) return fail("ระบุปี พ.ศ. ให้ถูกต้อง");
  const db = ctx.env.HR_DB;
  const rows = (await db.prepare("SELECT employee_id, level_group, scores_json, total, grade FROM employee_eval_scores WHERE year_be = ?")
    .bind(year).all<{ employee_id: number; level_group: string; scores_json: string; total: number; grade: string }>()).results ?? [];
  return Response.json({
    ok: true, forms: await loadForms(db),
    rows: rows.map(({ scores_json, ...r }) => ({ ...r, scores: JSON.parse(scores_json) })),
  });
};

// PUT /api/employee-history/evals — { year, level_group, rows: [{ employee_id, scores: number[] | null, total?: number | null }] }
// scores เรียงตามด้านในแบบฟอร์ม ; null = ลบคะแนนของปีนั้น
// total = คะแนนรวมบนใบประเมิน ใช้เมื่อต่างจากผลรวมเพราะใบปัดเศษคะแนนรายด้าน ; ไม่ส่ง = ระบบรวมให้
const ROUNDING = 0.05;
export const onRequestPut: PagesFunction<Env> = async (ctx) => {
  const user = await historyUser(ctx.env, ctx.request);
  if (user instanceof Response) return user;
  const b = await ctx.request.json().catch(() => null) as
    { year?: number; level_group?: string; rows?: { employee_id: number; scores: number[] | null; total?: number | null }[] } | null;
  const { year, level_group, rows } = b ?? {};
  if (!validYear(year)) return fail("ระบุปี พ.ศ. ให้ถูกต้อง");
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 500) return fail("ไม่มีรายการให้บันทึก");
  const db = ctx.env.HR_DB;
  const cats = (await loadForms(db)).find(f => f.level_group === level_group)?.categories ?? [];
  if (cats.length === 0) return fail("ไม่พบแบบประเมินของระดับนี้");
  const names = new Map(((await db.prepare(`SELECT e.id, e.full_name FROM employees e WHERE ${NOT_DOCTOR_SQL}`)
    .all<{ id: number; full_name: string }>()).results ?? []).map(r => [r.id, r.full_name]));

  const stmts: D1PreparedStatement[] = [];
  for (const r of rows) {
    const name = names.get(r?.employee_id);
    if (!name) return fail("มีรายการที่ไม่ตรงกับพนักงานในระบบ");
    if (r.scores === null) {
      stmts.push(db.prepare("DELETE FROM employee_eval_scores WHERE employee_id = ? AND year_be = ?").bind(r.employee_id, year));
      continue;
    }
    const s = r.scores;
    if (!Array.isArray(s) || s.length !== cats.length || s.some((v, i) => typeof v !== "number" || !(v >= 0 && v <= cats[i].max))) {
      return fail(`${name}: กรอกคะแนนให้ครบทุกด้าน และไม่เกินคะแนนเต็ม`);
    }
    const sum = truncate2(s.reduce((a, v) => a + v, 0));
    const total = r.total == null ? sum : r.total;
    if (typeof total !== "number" || !(total >= 0 && total <= 100) || Math.abs(total - sum) > ROUNDING + 1e-9) {
      return fail(`${name}: คะแนนรวม ${total} ไม่ตรงกับผลรวมรายด้าน ${sum}`);
    }
    const t = truncate2(total);
    stmts.push(db.prepare(`
      INSERT INTO employee_eval_scores (employee_id, year_be, level_group, scores_json, total, grade, updated_by) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(employee_id, year_be) DO UPDATE SET level_group = excluded.level_group, scores_json = excluded.scores_json,
        total = excluded.total, grade = excluded.grade, updated_by = excluded.updated_by, updated_at = datetime('now')
    `).bind(r.employee_id, year, level_group!, JSON.stringify(cats.map((c, i) => ({ ...c, score: s[i] }))), t, gradeFromScore(t), user.full_name));
  }
  await db.batch([...stmts, logStmt(db, user, "save_eval_scores", null, `ปี ${year} ระดับ ${level_group} จำนวน ${rows.length} คน`)]);
  return Response.json({ ok: true, saved: rows.length });
};
