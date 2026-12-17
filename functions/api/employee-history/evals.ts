import type { Env } from "../../lib/types";
import { historyUser, fail, validYear, logStmt, NOT_DOCTOR_SQL, shortCategory } from "../../lib/employeeHistory";
import { truncate2, LEVEL_GROUPS } from "../../lib/annualEval";

// ใช้แบบประเมินประจำปีรุ่นที่ใช้จริงบนกระดาษ (รุ่น 1: ระดับ 1 / ระดับ 2-3 / ระดับ 4)
// แบบ 100 คะแนน (รุ่น 2) ยังไม่ใช้ จะทำใหม่ภายหลัง
const FORM_VERSION = 1;
const RATER_LABEL: Record<string, string> = { head: "หัวหน้าแผนก", deputy: "รอง ผอ.ฝ่าย", quality_head: "หัวหน้าส่วนงานคุณภาพ", hr: "ฝ่ายบุคคล", director: "ผู้อำนวยการ" };

// สูตรตามไฟล์ FM-HR-01-28 รุ่นเดิม: คะแนนด้าน = คะแนนดิบรวม (เฉลี่ยเมื่อมีผู้ประเมิน 2 คน) × น้ำหนัก ÷ 100 ; รวมทุกด้านเต็ม 20
// เกรดเทียบเป็นจำนวนเต็ม ไม่ปัดขึ้น: 20 = A, 18-19 = B+, 16-17 = B, 14-15 = C+, 12-13 = C, ต่ำกว่า 12 = D
export const TOTAL_MAX = 20;
export function gradeOf20(total: number): string {
  const t = Math.floor(total + 1e-9);
  return t >= 20 ? "A" : t >= 18 ? "B+" : t >= 16 ? "B" : t >= 14 ? "C+" : t >= 12 ? "C" : "D";
}

interface Category { name: string; label: string; weight: number; raw_max: number; raters: string[]; }

async function loadForms(db: D1Database) {
  const rows = (await db.prepare(`
    SELECT t.level_group, c.name, c.weight_points AS weight, c.rater_roles_json,
           (SELECT SUM(i.max_score) FROM annual_eval_items i WHERE i.category_id = c.id) AS raw_max
    FROM annual_eval_templates t JOIN annual_eval_categories c ON c.template_id = t.id
    WHERE t.version = ? ORDER BY t.level_group, c.sort_order
  `).bind(FORM_VERSION).all<{ level_group: string; name: string; weight: number; rater_roles_json: string; raw_max: number }>()).results ?? [];
  return LEVEL_GROUPS.map(g => ({
    level_group: g as string,
    categories: rows.filter(r => r.level_group === g).map((r): Category => ({
      name: r.name, label: shortCategory(r.name), weight: r.weight, raw_max: r.raw_max,
      raters: (JSON.parse(r.rater_roles_json) as string[]).map(x => RATER_LABEL[x] ?? x),
    })),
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
    ok: true, total_max: TOTAL_MAX, forms: await loadForms(db),
    rows: rows.map(({ scores_json, ...r }) => ({ ...r, scores: JSON.parse(scores_json) })),
  });
};

// PUT /api/employee-history/evals — { year, level_group, rows: [{ employee_id, scores: number[][] | null }] }
// scores = คะแนนดิบรวมของแต่ละด้าน เรียงตามด้านในแบบฟอร์ม ด้านละ 1 ค่าต่อผู้ประเมิน ; null = ลบคะแนนของปีนั้น
export const onRequestPut: PagesFunction<Env> = async (ctx) => {
  const user = await historyUser(ctx.env, ctx.request);
  if (user instanceof Response) return user;
  const b = await ctx.request.json().catch(() => null) as
    { year?: number; level_group?: string; rows?: { employee_id: number; scores: number[][] | null }[] } | null;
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
    const valid = Array.isArray(s) && s.length === cats.length && s.every((v, i) =>
      Array.isArray(v) && v.length === cats[i].raters.length && v.every(x => typeof x === "number" && x >= 0 && x <= cats[i].raw_max));
    if (!valid) return fail(`${name}: กรอกคะแนนให้ครบทุกช่อง และไม่เกินคะแนนเต็มของด้านนั้น`);
    const detail = cats.map((c, i) => {
      const raw = s[i].reduce((a, x) => a + x, 0) / s[i].length;
      return { name: c.name, raters: s[i], raw, raw_max: c.raw_max, weight: c.weight, score: raw * c.weight / 100, max: c.raw_max * c.weight / 100 };
    });
    const total = truncate2(detail.reduce((a, d) => a + d.score, 0));
    stmts.push(db.prepare(`
      INSERT INTO employee_eval_scores (employee_id, year_be, level_group, scores_json, total, grade, updated_by) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(employee_id, year_be) DO UPDATE SET level_group = excluded.level_group, scores_json = excluded.scores_json,
        total = excluded.total, grade = excluded.grade, updated_by = excluded.updated_by, updated_at = datetime('now')
    `).bind(r.employee_id, year, level_group!, JSON.stringify(detail), total, gradeOf20(total), user.full_name));
  }
  await db.batch([...stmts, logStmt(db, user, "save_eval_scores", null, `ปี ${year} แบบ ${level_group} จำนวน ${rows.length} คน`)]);
  return Response.json({ ok: true, saved: rows.length });
};
