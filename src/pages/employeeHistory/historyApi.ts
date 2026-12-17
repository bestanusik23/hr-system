export interface EmployeeOption {
  id: number; emp_code: string | null; full_name: string; position: string | null;
  emp_status: string; resign_date: string | null; department_name: string | null; job_level: number | null;
}
export interface Employee {
  id: number; emp_code: string | null; full_name: string; position: string | null; start_date: string | null;
  emp_status: string; emp_type: string | null; job_level: number | null;
  department_name: string | null; division_name: string | null; resign_date: string | null;
}
export interface Training { id: number; course: string; course_date: string | null; course_type: string | null; is_trainer: boolean; hours: number | null; }
export interface LateMonth { year_be: number; month: number; minutes: number; }
export interface Committee { id: number; year_be: number; committee: string; role: string | null; }
export interface Warning { id: number; warn_date: string; level: string; reason: string; }
export interface EvalResult { key: string; label: string; percent: number | null; max: number; grade: string | null; date: string | null; approved: boolean; }
export interface AxisDetail { raw: number; raw_max: number; weight: number; score: number; max: number; }
export interface RadarSource {
  key: string; kind: "annual" | "manual" | "probation"; year_be: number | null; label: string;
  axes: { label: string; value: number; detail?: AxisDetail }[]; total?: { score: number; max: number; grade: string; level_group?: string };
}
export interface History {
  employee: Employee; training: Training[]; late: LateMonth[]; committees: Committee[];
  warnings: Warning[]; evaluations: EvalResult[]; radar: RadarSource[];
}

export async function api<T = object>(path: string, method = "GET", body?: unknown): Promise<T> {
  const r = await fetch(`/api/employee-history${path}`, {
    method,
    ...(body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const d = await r.json().catch(() => null) as ({ ok: boolean; error?: string } & T) | null;
  if (!d?.ok) throw new Error(d?.error ?? "เชื่อมต่อระบบไม่สำเร็จ กรุณาลองใหม่");
  return d;
}

export const errText = (e: unknown) => e instanceof Error ? e.message : String(e);
export const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
export const currentYearBE = () => new Date().getFullYear() + 543;
/** ปี พ.ศ. ของวันที่แบบ YYYY-MM-DD */
export const yearBE = (d: string | null) => {
  const y = Number((d ?? "").slice(0, 4));
  return !y ? null : y >= 2500 ? y : y + 543;
};
export const fmtNum = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 2 });
