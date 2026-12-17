// Shared helpers for the annual performance evaluation module (kept separate
// from the probation eval module — see migrations/0025_annual_eval.sql).
import type { SessionUser } from "./auth";
import { hasRole, isDeputyOfDivision } from "./auth";

export type AnnualEvalStep = "self" | "head" | "deputy" | "quality" | "hr" | "director" | "summary";
export type AnnualEvalStatus =
  | "not_started" | "pending_self" | "pending_head" | "pending_deputy" | "pending_quality"
  | "pending_hr" | "pending_director" | "pending_summary" | "completed" | "returned" | "cancelled";

const STEP_TO_STATUS: Record<AnnualEvalStep, AnnualEvalStatus> = {
  self: "pending_self", head: "pending_head", deputy: "pending_deputy",
  quality: "pending_quality", hr: "pending_hr", director: "pending_director",
  summary: "pending_summary",
};

export function statusForStep(step: AnnualEvalStep): AnnualEvalStatus {
  return STEP_TO_STATUS[step];
}

// Reverse of statusForStep — null for statuses that aren't "waiting on a step" (not_started,
// completed, cancelled). "returned" is intentionally not reversible this way — the caller must
// track which step a return targets via the evaluation's own status (we reuse pending_X for that).
export function stepForStatus(status: AnnualEvalStatus): AnnualEvalStep | null {
  const entry = (Object.entries(STEP_TO_STATUS) as [AnnualEvalStep, AnnualEvalStatus][])
    .find(([, s]) => s === status);
  return entry ? entry[0] : null;
}

// Maps a workflow step to the rater_role value used in annual_eval_item_scores /
// annual_eval_categories.rater_roles_json / annual_eval_roles.role_key. Most steps map
// 1:1 by name, but "quality" (the step/status name — matches the DB's pending_quality
// status) corresponds to rater_role "quality_head" (matches annual_eval_roles.role_key).
// "summary" has no rater — it's a computed rollup, not a scored step.
const STEP_TO_RATER_ROLE: Partial<Record<AnnualEvalStep, string>> = {
  self: "self", head: "head", deputy: "deputy", quality: "quality_head", hr: "hr", director: "director",
};

export function raterRoleForStep(step: AnnualEvalStep): string | null {
  return STEP_TO_RATER_ROLE[step] ?? null;
}

export const LEVEL_GROUPS = ["1-2", "3", "4"] as const;
export type LevelGroup = typeof LEVEL_GROUPS[number];

// ระดับ 1-2 = พนักงานปฏิบัติงาน + วิชาชีพที่มีใบประกอบ, 3 = หัวหน้าแผนก, 4 = รอง ผอ.ฝ่าย
export function levelGroupForJobLevel(jobLevel: number): LevelGroup | null {
  if (jobLevel === 1 || jobLevel === 2) return "1-2";
  if (jobLevel === 3) return "3";
  if (jobLevel === 4) return "4";
  return null;
}

// Returns the next step after `current` in the template's workflow, or null if `current`
// is the last step (i.e. the evaluation should move to "completed" instead).
export function nextStep(steps: AnnualEvalStep[], current: AnnualEvalStep): AnnualEvalStep | null {
  const idx = steps.indexOf(current);
  if (idx === -1 || idx === steps.length - 1) return null;
  return steps[idx + 1];
}

export function firstStep(steps: AnnualEvalStep[]): AnnualEvalStep {
  return steps[0];
}

// เกรดจากคะแนนรวมเต็ม 100 (FM-HR-01-28 เวอร์ชัน 100 คะแนน) — ใช้ค่าที่ตัดทศนิยม 2 ตำแหน่งแล้ว
const GRADE_BANDS: { min: number; grade: string }[] = [
  { min: 90, grade: "A" }, { min: 85, grade: "B+" }, { min: 80, grade: "B" },
  { min: 70, grade: "C+" }, { min: 60, grade: "C" },
];

export function gradeFromScore(score100: number): string {
  return GRADE_BANDS.find(b => score100 >= b.min)?.grade ?? "F";
}

// ตัดทศนิยม 2 ตำแหน่ง ไม่ปัดขึ้น (59.996 → 59.99) ; บวก 1e-6 กันเศษ floating point
// ที่ทำให้ 60 พอดีกลายเป็น 59.999999999 แล้วถูกตัดเหลือ 59.99
export function truncate2(n: number): number {
  return Math.floor(n * 100 + 1e-6) / 100;
}

export interface NotifyTarget { target_user_id?: number; target_role?: string; }

// Resolve who should be notified that it's their turn for a given workflow step, for an
// employee in the given department/division. head/deputy are scoped roles (matches the
// same scope_department_id/scope_division_id routing used by the probation eval module);
// quality/director are resolved via the annual_eval_roles settings table; hr is a broadcast
// to the hr role (matches the existing notifications.target_role pattern).
export async function resolveStepNotifyTargets(
  db: D1Database, step: AnnualEvalStep, departmentId: number | null, divisionId: number | null,
): Promise<NotifyTarget[]> {
  if (step === "head") {
    if (!departmentId) return [];
    const rows = await db.prepare(
      "SELECT id FROM users WHERE is_active = 1 AND scope_department_id = ? AND (role = 'head' OR role_2 = 'head' OR role_3 = 'head')"
    ).bind(departmentId).all<{ id: number }>();
    return (rows.results ?? []).map(r => ({ target_user_id: r.id }));
  }
  if (step === "deputy") {
    if (!divisionId) return [];
    const rows = await db.prepare(
      "SELECT id FROM users WHERE is_active = 1 AND scope_division_id = ? AND (role = 'deputy' OR role_2 = 'deputy' OR role_3 = 'deputy')"
    ).bind(divisionId).all<{ id: number }>();
    return (rows.results ?? []).map(r => ({ target_user_id: r.id }));
  }
  if (step === "quality" || step === "director") {
    const roleKey = step === "quality" ? "quality_head" : "director";
    const row = await db.prepare("SELECT user_id FROM annual_eval_roles WHERE role_key = ?").bind(roleKey).first<{ user_id: number | null }>();
    return row?.user_id ? [{ target_user_id: row.user_id }] : [];
  }
  // ขั้น "ตนเอง": พนักงานไม่มีบัญชีในระบบ HR จึงเป็นผู้บันทึกจากแบบฟอร์มกระดาษแทน
  if (step === "self" || step === "hr" || step === "summary") {
    return [{ target_role: "hr" }];
  }
  return [];
}

// Can this user act as the rater for `step`, for an employee in the given department/division?
// admin always can (break-glass). hr/deputyHR act for the "hr" step (and can always finalize/
// return/cancel — that's checked separately by each route, not here).
export async function canActOnStep(
  db: D1Database, user: SessionUser, step: AnnualEvalStep, departmentId: number | null, divisionId: number | null,
): Promise<boolean> {
  if (hasRole(user, "admin")) return true;
  if (step === "head") {
    if (hasRole(user, "head") && user.scope_department_id === departmentId) return true;
    // A division deputy can also evaluate at head level for any department in their own division.
    return isDeputyOfDivision(user, divisionId);
  }
  if (step === "deputy") {
    if (!hasRole(user, "deputy")) return false;
    const divIds = [user.scope_division_id, user.scope_division_id_2, user.scope_division_id_3].filter(Boolean);
    return divIds.includes(divisionId);
  }
  if (step === "self" || step === "hr") return hasRole(user, "hr", "deputyHR");
  if (step === "quality" || step === "director") {
    const roleKey = step === "quality" ? "quality_head" : "director";
    const row = await db.prepare("SELECT user_id FROM annual_eval_roles WHERE role_key = ?").bind(roleKey).first<{ user_id: number | null }>();
    return row?.user_id === user.id;
  }
  return false;
}

export interface ItemForScoring {
  id: number; min_score: number; max_score: number; allow_decimal: number; stat_metric: ItemStatMetric | null;
}
export interface CategoryForScoring {
  id: number; weight_points: number; rater_roles: string[]; self_score: number; items: ItemForScoring[];
}

// Load the template's categories with their items and parsed rater_roles, for scoring.
export async function loadTemplateCategoriesForScoring(db: D1Database, templateId: number): Promise<CategoryForScoring[]> {
  const cats = await db.prepare(
    "SELECT id, weight_points, rater_roles_json, self_score FROM annual_eval_categories WHERE template_id = ?"
  ).bind(templateId).all<{ id: number; weight_points: number; rater_roles_json: string; self_score: number }>();
  const items = await db.prepare(`
    SELECT i.id, i.category_id, i.min_score, i.max_score, i.allow_decimal, i.stat_metric FROM annual_eval_items i
    JOIN annual_eval_categories c ON c.id = i.category_id
    WHERE c.template_id = ?
  `).bind(templateId).all<ItemForScoring & { category_id: number }>();

  return (cats.results ?? []).map(c => ({
    id: c.id, weight_points: c.weight_points, self_score: c.self_score,
    rater_roles: JSON.parse(c.rater_roles_json) as string[],
    items: (items.results ?? []).filter(i => i.category_id === c.id),
  }));
}

// หมวดที่ผู้ประเมินบทบาทนี้ต้องให้คะแนน ("ตนเอง" ไม่อยู่ใน rater_roles เพราะไม่นำมารวมคะแนน)
export function categoriesForRater(categories: CategoryForScoring[], raterRole: string): CategoryForScoring[] {
  return categories.filter(c => raterRole === "self" ? c.self_score === 1 : c.rater_roles.includes(raterRole));
}

export interface CategoryScoreInput { id: number; weight_points: number; rater_roles: string[]; items: { id: number; max_score: number }[]; }
export interface FinalScoreResult {
  total_raw_score: number; total_raw_max: number; total_weighted_score: number; total_percent: number; grade: string;
  category_breakdown: {
    category_id: number; raw_by_rater: Record<string, number>; category_raw: number; category_raw_max: number; category_weighted: number;
  }[];
}

// สูตรตาม FM-HR-01-28 (100 คะแนน):
//   คะแนนหมวด = (คะแนนดิบเฉลี่ยของผู้ประเมินในหมวด ÷ คะแนนดิบเต็มของหมวด) × คะแนนเต็มของหมวด
//   คะแนนรวม = ผลรวมทุกหมวด ตัดทศนิยม 2 ตำแหน่ง แล้วใช้ค่านี้ตัดเกรด
export function scoreCategories(categories: CategoryScoreInput[], scoreOf: (itemId: number, role: string) => number): FinalScoreResult {
  let totalRaw = 0, totalMax = 0, total = 0;
  const breakdown: FinalScoreResult["category_breakdown"] = [];
  for (const cat of categories) {
    const rawByRater: Record<string, number> = {};
    for (const role of cat.rater_roles) rawByRater[role] = cat.items.reduce((s, it) => s + scoreOf(it.id, role), 0);
    const raterValues = Object.values(rawByRater);
    const raw = raterValues.length > 0 ? raterValues.reduce((a, b) => a + b, 0) / raterValues.length : 0;
    const rawMax = cat.items.reduce((s, it) => s + it.max_score, 0);
    const weighted = rawMax > 0 ? (raw / rawMax) * cat.weight_points : 0;
    totalRaw += raw; totalMax += rawMax; total += weighted;
    breakdown.push({ category_id: cat.id, raw_by_rater: rawByRater, category_raw: raw, category_raw_max: rawMax, category_weighted: weighted });
  }
  const total_weighted_score = truncate2(total);
  return {
    total_raw_score: truncate2(totalRaw), total_raw_max: totalMax,
    total_weighted_score, total_percent: total_weighted_score, // เต็ม 100 อยู่แล้ว
    grade: gradeFromScore(total_weighted_score), category_breakdown: breakdown,
  };
}

export async function computeFinalScore(db: D1Database, evaluationId: number, templateId: number): Promise<FinalScoreResult> {
  const categories = await loadTemplateCategoriesForScoring(db, templateId);
  const scoreRows = await db.prepare(
    "SELECT item_id, rater_role, score FROM annual_eval_item_scores WHERE annual_evaluation_id = ? AND rater_role != 'self' AND submitted_at IS NOT NULL"
  ).bind(evaluationId).all<{ item_id: number; rater_role: string; score: number | null }>();
  const scores = new Map((scoreRows.results ?? []).map(r => [`${r.item_id}:${r.rater_role}`, r.score ?? 0]));
  return scoreCategories(categories, (itemId, role) => scores.get(`${itemId}:${role}`) ?? 0);
}

export type ScoreBandMetric =
  | "sick_leave" | "personal_leave" | "vacation_leave" | "late_minutes"
  | "training_count" | "hospital_activity" | "committee" | "warning";
// "leave" = ค่าเฉลี่ยของลาป่วย ลากิจ ลาพักผ่อน
export type ItemStatMetric = "warning" | "leave" | "late_minutes" | "training_count" | "hospital_activity" | "committee";

export interface ScoreBand { min_value: number | null; max_value: number | null; score: number; }

// Suggested score for a raw stat value (e.g. 7 sick-leave days) against the admin-configured
// bands for that metric. Bands with a level_group win over NULL (all-levels) bands for the
// same metric when both would match — lets e.g. training_count differ by level while leave
// metrics stay shared. Returns null if no band matches (caller decides the fallback).
export function scoreForMetricValue(
  bands: (ScoreBand & { level_group: string | null })[], value: number, levelGroup: string | null,
): number | null {
  const candidates = bands.filter(b =>
    (b.min_value == null || value >= b.min_value) && (b.max_value == null || value <= b.max_value)
  );
  const scoped = levelGroup ? candidates.find(b => b.level_group === levelGroup) : undefined;
  if (scoped) return scoped.score;
  const universal = candidates.find(b => b.level_group == null);
  return universal ? universal.score : null;
}

export interface StatValues {
  sick_leave_days: number; personal_leave_days: number; vacation_leave_days: number; late_minutes: number;
  training_count: number; hospital_activity_count: number; committee_count: number; warning_count: number;
}
const METRIC_FIELD: Record<ScoreBandMetric, keyof StatValues> = {
  sick_leave: "sick_leave_days", personal_leave: "personal_leave_days", vacation_leave: "vacation_leave_days",
  late_minutes: "late_minutes", training_count: "training_count",
  hospital_activity: "hospital_activity_count", committee: "committee_count", warning: "warning_count",
};
export const SCORE_BAND_METRICS = Object.keys(METRIC_FIELD) as ScoreBandMetric[];

// แปลงสถิติเป็นคะแนนทุกรายการตามเกณฑ์ในตาราง annual_eval_score_bands
export async function scoresFromStats(
  db: D1Database, stats: StatValues, levelGroup: string | null,
): Promise<Record<ScoreBandMetric | "leave", number | null>> {
  const bands = (await db.prepare("SELECT metric, level_group, min_value, max_value, score FROM annual_eval_score_bands")
    .all<ScoreBand & { metric: string; level_group: string | null }>()).results ?? [];
  const out = {} as Record<ScoreBandMetric | "leave", number | null>;
  for (const m of SCORE_BAND_METRICS) {
    out[m] = scoreForMetricValue(bands.filter(b => b.metric === m), Number(stats[METRIC_FIELD[m]] ?? 0), levelGroup);
  }
  const leave = [out.sick_leave, out.personal_leave, out.vacation_leave];
  out.leave = leave.some(v => v === null) ? null : (leave as number[]).reduce((a, b) => a + b, 0) / 3;
  return out;
}

// เหตุผลอ้างอิงตัวเลขจริง แนบไปกับข้อที่ระบบคิดคะแนนให้
export function statReason(metric: ItemStatMetric, s: StatValues): string {
  switch (metric) {
    case "warning": return `ใบเตือน ${s.warning_count} ใบ`;
    case "leave": return `ลาป่วย ${s.sick_leave_days} วัน ลากิจ ${s.personal_leave_days} วัน ลาพักผ่อน ${s.vacation_leave_days} วัน`;
    case "late_minutes": return `มาสาย ${s.late_minutes} นาที`;
    case "training_count": return `อบรม ${s.training_count} หลักสูตร`;
    case "hospital_activity": return `กิจกรรมโรงพยาบาล ${s.hospital_activity_count} กิจกรรม`;
    case "committee": return `คณะกรรมการ ${s.committee_count} คณะ`;
  }
}
