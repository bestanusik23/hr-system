import type { Env } from "./types";
import { getTokenFromCookie, getSessionUser, type SessionUser } from "./auth";

// ประวัติพนักงานมีเรื่องตักเตือน/วินัย จึงเปิดเฉพาะ HR และผู้ดูแลระบบ (ใช้ role หลัก เหมือนเมนูหน้า Home)
const ROLES = ["hr", "deputyHR", "admin"];

export const fail = (error: string, status = 400) => Response.json({ ok: false, error }, { status });

export async function historyUser(env: Env, request: Request): Promise<SessionUser | Response> {
  const user = await getSessionUser(env.HR_DB, getTokenFromCookie(request));
  if (!user) return fail("Unauthorized", 401);
  if (!ROLES.includes(user.role)) return fail("Forbidden", 403);
  return user;
}

// แพทย์เป็นผู้เช่าสถานที่ประกอบวิชาชีพ ไม่ใช่พนักงาน — บางคนถูกบันทึกเป็น "พนักงานประจำ" จึงดูคำนำหน้าชื่อด้วย
export const NOT_DOCTOR_SQL = `
  COALESCE(e.emp_type,'') NOT LIKE 'ผู้เช่า%'
  AND e.full_name NOT LIKE 'นายแพทย์%' AND e.full_name NOT LIKE 'แพทย์หญิง%'
  AND e.full_name NOT LIKE 'ทันต%' AND e.full_name NOT LIKE 'นพ.%'
  AND e.full_name NOT LIKE 'พญ.%' AND e.full_name NOT LIKE 'ทพ.%' AND e.full_name NOT LIKE 'ทพญ.%'`;

export const validYear = (y: unknown): y is number => Number.isInteger(y) && (y as number) >= 2500 && (y as number) <= 2700;

export async function employeeExists(db: D1Database, id: unknown): Promise<boolean> {
  if (!Number.isInteger(id)) return false;
  return !!(await db.prepare(`SELECT e.id FROM employees e WHERE e.id = ? AND ${NOT_DOCTOR_SQL}`).bind(id as number).first());
}

export function logStmt(db: D1Database, user: SessionUser, action: string, employeeId: number | null, detail: string) {
  return db.prepare(
    "INSERT INTO activity_log (user_id, actor_name, module, action, entity_type, entity_id, detail) VALUES (?,?,'employee_history',?,'employee',?,?)"
  ).bind(user.id, user.full_name, action, employeeId, detail);
}

// ชื่อด้านการประเมินแบบสั้น ใช้เป็นแกนเรดาร์และหัวตาราง
const CATEGORY_SHORT: [string, string][] = [
  ["KPI", "ผลงานตาม KPI"], ["การเรียนรู้", "การเรียนรู้และพัฒนา"], ["มนุษยสัมพันธ์", "มนุษยสัมพันธ์และสื่อสาร"],
  ["บังคับบัญชา", "ภาวะผู้นำและบริหาร"], ["บริหารงานฝ่าย", "บริหารฝ่ายด้านงานคุณภาพ"], ["งานคุณภาพ", "งานคุณภาพ"], ["ระเบียบ", "วินัยและการมีส่วนร่วม"],
];
export const shortCategory = (name: string) => CATEGORY_SHORT.find(([k]) => name.includes(k))?.[1] ?? name;
