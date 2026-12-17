import type { Env } from "../../lib/types";
import { historyUser, fail, NOT_DOCTOR_SQL, shortCategory } from "../../lib/employeeHistory";
import { computeFinalScore } from "../../lib/annualEval";
import { normalizeName, parseHm } from "../../lib/trainingSessions";

interface Emp {
  id: number; emp_code: string | null; full_name: string; position: string | null; start_date: string | null;
  emp_status: string; emp_type: string | null; job_level: number | null;
  department_name: string | null; division_name: string | null; resign_date: string | null;
}
interface TrainRow {
  id: number; name: string; emp_code: string | null; employee_id: number | null; participant_type: string;
  course: string; course_date: string | null; start_time: string | null; end_time: string | null; course_type: string | null;
}
interface ProbRow { id: number; round: number; status: string; total_score: number | null; grade: string | null; updated_at: string; }
interface AnnualRow {
  id: number; template_id: number; status: string; total_percent: number | null; total_weighted_score: number | null;
  grade: string | null; completed_at: string | null; year_be: number; round_name: string;
}
// detail = คะแนนตามใบประเมิน (เฉพาะคะแนนที่ HR กรอก) ไว้แสดงคู่กับคะแนนที่ได้จริงหลังถ่วงน้ำหนัก
interface AxisDetail { raw: number; raw_max: number; weight: number; score: number; max: number; }
interface RadarSource {
  key: string; kind: "annual" | "manual" | "probation"; year_be: number | null; label: string;
  axes: { label: string; value: number; detail?: AxisDetail }[]; total?: { score: number; max: number; grade: string; level_group?: string };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

// ชื่อแกนสั้น ๆ ของหัวข้อประเมินทดลองงานชุดมาตรฐาน (eval_topics id 1-10)
const PROBATION_SHORT: Record<number, string> = {
  1: "การตรงต่อเวลา", 2: "ระเบียบวินัย", 3: "การเข้าอบรม", 4: "ความรู้ในงาน", 5: "คุณภาพผลงาน",
  6: "ปริมาณงาน", 7: "ความรับผิดชอบ", 8: "การทำงานเป็นทีม", 9: "การแก้ปัญหา", 10: "การพัฒนาตนเอง",
};

// GET /api/employee-history/:id — ประวัติทั้งหมดของพนักงาน 1 คน
export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  const user = await historyUser(ctx.env, ctx.request);
  if (user instanceof Response) return user;
  const id = Number(ctx.params.id);
  if (!Number.isInteger(id)) return fail("ระบุพนักงานไม่ถูกต้อง");
  const db = ctx.env.HR_DB;

  const emp = await db.prepare(`
    SELECT e.id, e.emp_code, e.full_name, e.position, e.start_date, e.emp_status, e.emp_type, e.job_level,
           e.resign_date, d.name AS department_name, dv.name AS division_name
    FROM employees e
    LEFT JOIN departments d ON d.id = e.department_id
    LEFT JOIN divisions dv ON dv.id = e.division_id
    WHERE e.id = ? AND ${NOT_DOCTOR_SQL}
  `).bind(id).first<Emp>();
  if (!emp) return fail("ไม่พบพนักงานนี้", 404);

  // รหัสพนักงานตรงกันถือว่าใช่ ; แถวที่ไม่มีรหัส (หรือรหัสไม่ตรงกับใครในระบบ) ค่อยเทียบด้วยชื่อ
  const trainQ = db.prepare(`
    SELECT ta.id, ta.name, ta.emp_code, ta.employee_id, ta.participant_type,
           tc.course, tc.course_date, tc.start_time, tc.end_time, tc.course_type
    FROM training_attendees ta JOIN training_courses tc ON tc.id = ta.course_id
    WHERE tc.is_cancelled = 0 AND ta.attendance_status IN ('checked_in','late','completed')
      AND (ta.employee_id = ? OR (ta.emp_code <> '' AND ta.emp_code = ?)
           OR (ta.employee_id IS NULL AND NOT EXISTS
               (SELECT 1 FROM employees x WHERE x.emp_code = ta.emp_code AND x.emp_code <> '')))
    ORDER BY tc.course_date DESC, ta.id DESC
  `).bind(id, emp.emp_code);

  const [trainRes, lateRes, comRes, warnRes, skillRes, probRes, annualRes, enteredRes] = await db.batch([
    trainQ,
    db.prepare("SELECT year_be, month, minutes FROM employee_late_monthly WHERE employee_id = ? ORDER BY year_be, month").bind(id),
    db.prepare("SELECT id, year_be, committee, role FROM employee_committees WHERE employee_id = ? ORDER BY year_be DESC, id DESC").bind(id),
    db.prepare("SELECT id, warn_date, level, reason FROM employee_warnings WHERE employee_id = ? ORDER BY warn_date DESC, id DESC").bind(id),
    db.prepare("SELECT year_be, skill, score FROM employee_skill_scores WHERE employee_id = ? ORDER BY year_be DESC, sort_order").bind(id),
    db.prepare("SELECT id, round, status, total_score, grade, updated_at FROM evaluations WHERE employee_id = ? AND total_score IS NOT NULL ORDER BY round DESC").bind(id),
    db.prepare(`
      SELECT a.id, a.template_id, a.status, a.total_percent, a.total_weighted_score, a.grade, a.completed_at,
             r.year_be, r.name AS round_name
      FROM annual_evaluations a JOIN annual_eval_rounds r ON r.id = a.round_id
      WHERE a.employee_id = ? AND a.status = 'completed' AND r.status <> 'cancelled'
      ORDER BY r.year_be DESC, a.id DESC`).bind(id),
    db.prepare("SELECT year_be, level_group, scores_json, total, grade, updated_at FROM employee_eval_scores WHERE employee_id = ? ORDER BY year_be DESC").bind(id),
  ]);

  const myName = normalizeName(emp.full_name);
  const training = (trainRes.results as unknown as TrainRow[])
    .filter(t => t.employee_id === id || (!!emp.emp_code && t.emp_code === emp.emp_code) || normalizeName(t.name) === myName)
    .map(t => {
      const from = parseHm(t.start_time), to = parseHm(t.end_time);
      return {
        id: t.id, course: t.course.trim(), course_date: t.course_date, course_type: t.course_type,
        is_trainer: t.participant_type === "trainer",
        hours: from !== null && to !== null && to > from ? round2((to - from) / 60) : null,
      };
    });

  const prob = probRes.results as unknown as ProbRow[];
  const annual = annualRes.results as unknown as AnnualRow[];
  // คะแนนที่ HR กรอกจากใบประเมินนอกระบบ
  const entered = (enteredRes.results as unknown as { year_be: number; level_group: string; scores_json: string; total: number; grade: string; updated_at: string }[])
    .map(e => ({ ...e, scores: JSON.parse(e.scores_json) as ({ name: string } & AxisDetail)[] }));

  // ── แหล่งคะแนนของแผนภูมิเรดาร์ (ทุกแหล่งแปลงเป็นเต็ม 5) ──
  const radar: RadarSource[] = entered.map(e => ({
    key: `entered-${e.year_be}`, kind: "annual", year_be: e.year_be, label: `ประเมินประจำปี ${e.year_be}`,
    axes: e.scores.map(s => ({
      label: shortCategory(s.name), value: round2((s.score / s.max) * 5),
      detail: { raw: s.raw, raw_max: s.raw_max, weight: s.weight, score: round2(s.score), max: round2(s.max) },
    })),
    total: { score: e.total, max: 20, grade: e.grade, level_group: e.level_group },
  }));
  for (const a of annual.slice(0, 3)) {
    const final = await computeFinalScore(db, a.id, a.template_id);
    const cats = (await db.prepare(`
      SELECT id, name FROM annual_eval_categories WHERE template_id = ? ORDER BY sort_order
    `).bind(a.template_id).all<{ id: number; name: string }>()).results ?? [];
    radar.push({
      key: `annual-${a.id}`, kind: "annual", year_be: a.year_be, label: `ประเมินประจำปี ${a.year_be}`,
      // คะแนนเต็มแต่ละข้อไม่เท่ากัน จึงเทียบกับคะแนนดิบเต็มของหมวดแล้วแปลงเป็นเต็ม 5
      axes: cats.flatMap(c => {
        const b = final.category_breakdown.find(x => x.category_id === c.id);
        return b && b.category_raw_max > 0 ? [{ label: shortCategory(c.name), value: round2((b.category_raw / b.category_raw_max) * 5) }] : [];
      }),
    });
  }

  const skills = skillRes.results as unknown as { year_be: number; skill: string; score: number }[];
  for (const y of [...new Set(skills.map(s => s.year_be))]) {
    radar.push({
      key: `manual-${y}`, kind: "manual", year_be: y, label: `คะแนนทักษะปี ${y} (HR บันทึก)`,
      axes: skills.filter(s => s.year_be === y).map(s => ({ label: s.skill, value: s.score })),
    });
  }

  const approved = prob.filter(p => p.status === "approved");
  if (approved.length > 0) {
    const marks = approved.map(() => "?").join(",");
    const scores = (await db.prepare(`
      SELECT s.evaluation_id, s.topic_id, s.score, t.text FROM evaluation_scores s
      JOIN eval_topics t ON t.id = s.topic_id
      WHERE s.evaluation_id IN (${marks}) AND s.score IS NOT NULL ORDER BY t.sort_order
    `).bind(...approved.map(p => p.id)).all<{ evaluation_id: number; topic_id: number; score: number; text: string }>()).results ?? [];
    for (const p of approved) {
      const axes = scores.filter(s => s.evaluation_id === p.id)
        .map(s => ({ label: PROBATION_SHORT[s.topic_id] ?? s.text, value: round2(s.score / 2) }));
      if (axes.length >= 3) radar.push({ key: `prob-${p.round}`, kind: "probation", year_be: null, label: `ประเมินทดลองงาน ${p.round} วัน`, axes });
    }
  }

  return Response.json({
    ok: true,
    employee: emp,
    training,
    late: lateRes.results ?? [],
    committees: comRes.results ?? [],
    warnings: warnRes.results ?? [],
    evaluations: [
      ...entered.map(e => ({
        key: `entered-${e.year_be}`, label: `ประเมินประจำปี ${e.year_be}`, percent: e.total, max: 20, grade: e.grade,
        date: e.updated_at, approved: true,
      })),
      ...annual.map(a => ({
        key: `annual-${a.id}`, label: a.round_name, percent: a.total_percent, max: 100, grade: a.grade,
        date: a.completed_at, approved: true,
      })),
      ...prob.map(p => ({
        key: `prob-${p.round}`, label: `ทดลองงาน ${p.round} วัน`, percent: p.total_score, max: 100, grade: p.grade,
        date: p.updated_at, approved: p.status === "approved",
      })),
    ],
    radar,
  });
};
