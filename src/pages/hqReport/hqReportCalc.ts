// Data + calculations for the "รายงานส่งสำนักงานใหญ่" (HQ HR Dashboard) menu.
// The API returns raw rows; everything period-specific is computed here so the page
// and the xlsx export always agree.
//
// Month rules follow the note HR wrote in the file already sent to HQ:
//   - hires / resignations are counted in cycles 26 of the previous month – 25 of the month
//   - Existing FT / PT is counted at the last day of the month
import * as XLSX from "xlsx";

export const TEMPLATE_URL = "/templates/hq-dashboard-template.xlsx";
export const GROUP = "RAM";
export const HOSPITAL = "CRR";

// Order used by every data sheet (matches "Data_Manpower Year of Services" in the sample).
export const LINES = ["สายการพยาบาล", "สายบัญชีและการเงิน", "สายสนับสนุนบริการ", "สายสำนักงาน", "สนับสนุนทางการแพทย์"] as const;
export type Line = typeof LINES[number];
export const EXCLUDED_LINE = "ไม่นับ";

// อายุ / ช่องทางสรรหา / เหตุผล เริ่มเก็บตั้งแต่รอบเดือน ต.ค. 2569 (2026-10) เป็นต้นไป
// รายการก่อนหน้านั้นไม่บังคับกรอก และไม่นับเป็น "ยังกรอกไม่ครบ"
export const TRACK_FROM = "2026-10";
export const TRACK_FROM_LABEL = "ต.ค. 2569";

export const LINE_FUNC: Record<Line, string> = {
  "สายการพยาบาล": "Nursing",
  "สายบัญชีและการเงิน": "Back Office",
  "สายสนับสนุนบริการ": "Support Service",
  "สายสำนักงาน": "Back Office",
  "สนับสนุนทางการแพทย์": "Ancillary",
};
export const LINE_LABOR: Record<Line, string> = {
  "สายการพยาบาล": "Services",
  "สายบัญชีและการเงิน": "Admin",
  "สายสนับสนุนบริการ": "Services",
  "สายสำนักงาน": "Admin",
  "สนับสนุนทางการแพทย์": "Services",
};
// Data_Resign: Professional = clinical lines, Back office = the rest (as in the sample rows).
export const isProfessional = (l: Line) => LINE_FUNC[l] === "Nursing" || LINE_FUNC[l] === "Ancillary";

// emp_type values that HQ does not count as staff.
const EXCLUDED_EMP_TYPES = ["ผู้เช่าสถานที่ประกอบวิชาชีพเวชกรรม", "ฝึกงาน"];

export const MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const TENURE_BANDS = ["< 4 Months", "5 Months - 1 Year", "1–2 Years", "2–3 Years", "3–5 Years", "5–10 Years", "10–15 Years", "> 15+ Years"];
const TENURE_STEPS = [0, 4, 12, 24, 36, 60, 120, 180];
export const AGE_BANDS = ["≤ 20 Years", "21 - 24 Years", "25 - 34 Years", "35 - 44 Years", "45 - 54 Years", "55 - 60 Years", "≥ 61 Years"];
const AGE_STEPS = [0, 21, 25, 35, 45, 55, 61];

// ── API rows ──────────────────────────────────────────────────────────────────
export interface ApiEmployee {
  id: number; prefix: string | null; full_name: string; position: string | null;
  emp_type: string | null; emp_status: string; start_date: string | null; resign_date: string | null;
  resign_reason: string | null; resign_type: string | null; division_name: string;
}
export interface ApiPlan { division_name: string; pos: string; qty: number }
export interface ApiLineMap { division_name: string; position: string; line: string }
export interface ApiExtra { employee_id: number; age: number | null; sourcing_channel: string | null; reason: string | null }
/** Monthly totals per สายงาน, by the month the payroll was paid. */
export interface ApiLaborCost { pay_month: string; line: string; regular: number; ot: number; shift: number; ot_shift: number; headcount: number }
export interface ApiPayrollDept { dept_name: string; line: string }
/** Actual OT/shift pay from เมนู ประมาณการ OT และจ่ายจริง. year_month is พ.ศ. ("2569-10") = the month the work was done. */
export interface ApiOtActual { year_month: string; category: string; header_path?: string | null; amount: number }
export interface ApiData { employees: ApiEmployee[]; plan: ApiPlan[]; lineMap: ApiLineMap[]; extras: ApiExtra[]; laborCost: ApiLaborCost[]; payrollDeptMap: ApiPayrollDept[]; otActual: ApiOtActual[] }

export async function fetchHqData(): Promise<ApiData> {
  const r = await fetch("/api/hq-report/data");
  const d = await r.json() as { ok: boolean; error?: string } & Partial<ApiData>;
  if (!d.ok) throw new Error(d.error || "โหลดข้อมูลไม่สำเร็จ");
  return { employees: d.employees ?? [], plan: d.plan ?? [], lineMap: d.lineMap ?? [], extras: d.extras ?? [], laborCost: d.laborCost ?? [], payrollDeptMap: d.payrollDeptMap ?? [], otActual: d.otActual ?? [] };
}

export async function saveLaborCost(months: { pay_month: string; rows: Omit<ApiLaborCost, "pay_month" | "ot_shift">[] }[]) {
  const r = await fetch("/api/hq-report/labor-cost", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ months }) });
  const d = await r.json() as { ok: boolean; error?: string };
  if (!d.ok) throw new Error(d.error || "บันทึกไม่สำเร็จ");
}

export async function savePayrollDept(dept_name: string, line: string) {
  const r = await fetch("/api/hq-report/labor-cost?dept=1", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dept_name, line }) });
  const d = await r.json() as { ok: boolean; error?: string };
  if (!d.ok) throw new Error(d.error || "บันทึกไม่สำเร็จ");
}

export async function saveExtra(body: { employee_id: number; age: number | null; sourcing_channel: string | null; reason: string | null }) {
  const r = await fetch("/api/hq-report/extra", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json() as { ok: boolean; error?: string };
  if (!d.ok) throw new Error(d.error || "บันทึกไม่สำเร็จ");
}

export async function saveLineMap(division_name: string, position: string, line: string) {
  const r = await fetch("/api/hq-report/line-map", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ division_name, position, line }) });
  const d = await r.json() as { ok: boolean; error?: string };
  if (!d.ok) throw new Error(d.error || "บันทึกไม่สำเร็จ");
}

export async function deleteLineMap(division_name: string, position: string) {
  const qs = new URLSearchParams({ division_name, position });
  const r = await fetch(`/api/hq-report/line-map?${qs}`, { method: "DELETE" });
  const d = await r.json() as { ok: boolean; error?: string };
  if (!d.ok) throw new Error(d.error || "ลบไม่สำเร็จ");
}

// ── Template (also the source of the HQ dropdown lists) ───────────────────────
export interface TemplateLists {
  channels: string[];                  // raw sourcing channel (Map!O)
  channelCat: Record<string, string>;  // raw → category (Map!P)
  reasons: string[];                   // raw resignation reason (Map!T)
  reasonCat: Record<string, string>;   // raw → category (Map!U)
  reasonType: Record<string, string>;  // category → Voluntary/Involuntary (Map!W→X)
  turnoverTarget: number;              // annual turnover target (Map!AF5, e.g. 0.12)
}

export async function loadTemplate(): Promise<XLSX.WorkBook> {
  const r = await fetch(TEMPLATE_URL);
  if (!r.ok) throw new Error("โหลดแม่แบบรายงานไม่สำเร็จ");
  const buf = await r.arrayBuffer();
  return XLSX.read(buf, { type: "array", cellFormula: true, cellStyles: true, cellDates: false });
}

export function readTemplateLists(wb: XLSX.WorkBook): TemplateLists {
  const ws = wb.Sheets["Map"];
  const col = (c: string) => {
    const out: string[] = [];
    for (let r = 4; r <= 200; r++) {
      const cell = ws?.[`${c}${r}`];
      out.push(cell && cell.v !== undefined && cell.v !== null ? String(cell.v).trim() : "");
    }
    return out;
  };
  const O = col("O"), P = col("P"), T = col("T"), U = col("U"), W = col("W"), X = col("X");
  const target = Number(ws?.["AF5"]?.v);
  const lists: TemplateLists = { channels: [], channelCat: {}, reasons: [], reasonCat: {}, reasonType: {}, turnoverTarget: Number.isFinite(target) && target > 0 ? target : 0.12 };
  O.forEach((v, i) => { if (v) { lists.channels.push(v); lists.channelCat[v] = P[i]; } });
  T.forEach((v, i) => { if (v) { lists.reasons.push(v); lists.reasonCat[v] = U[i]; } });
  W.forEach((v, i) => { if (v) lists.reasonType[v] = X[i]; });
  return lists;
}

// ── Period helpers ────────────────────────────────────────────────────────────
export type PeriodKey = "Q1" | "Q2" | "Q3" | "Q4" | "Y" | "R" | `M${number}`; // M01 … M12 = single month, R = chosen month range
const THAI_MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
export const MONTH_PERIODS = THAI_MONTHS.map((_, i) => `M${String(i + 1).padStart(2, "0")}` as PeriodKey);
export const RANGE_PERIODS: PeriodKey[] = ["Q1", "Q2", "Q3", "Q4", "Y"];
export const PERIOD_LABEL: Record<PeriodKey, string> = {
  Q1: "ไตรมาส 1 (ม.ค.–มี.ค.)", Q2: "ไตรมาส 2 (เม.ย.–มิ.ย.)", Q3: "ไตรมาส 3 (ก.ค.–ก.ย.)", Q4: "ไตรมาส 4 (ต.ค.–ธ.ค.)", Y: "ทั้งปี (ม.ค.–ธ.ค.)", R: "กำหนดเดือนเอง",
  ...Object.fromEntries(MONTH_PERIODS.map((k, i) => [k, THAI_MONTHS[i]])),
};
const THAI_MONTH_ABBR = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
/** Months from..to (1–12, either order) of one year, for period "R". */
export function rangeMonths(year: number, from: number, to: number): string[] {
  const [a, b] = from <= to ? [from, to] : [to, from];
  return Array.from({ length: b - a + 1 }, (_, i) => `${year}-${String(a + i).padStart(2, "0")}`);
}
export const rangeLabel = (from: number, to: number) => {
  const [a, b] = from <= to ? [from, to] : [to, from];
  return a === b ? THAI_MONTHS[a - 1] : `${THAI_MONTH_ABBR[a - 1]}–${THAI_MONTH_ABBR[b - 1]}`;
};
export const MONTH_NAMES = THAI_MONTHS;
export function periodMonths(year: number, p: PeriodKey): string[] {
  if (p === "R") return periodMonths(year, "Y");
  if (p[0] === "M") return [`${year}-${p.slice(1)}`];
  const start = p === "Y" ? 1 : (Number(p[1]) - 1) * 3 + 1;
  const n = p === "Y" ? 12 : 3;
  return Array.from({ length: n }, (_, i) => `${year}-${String(start + i).padStart(2, "0")}`);
}
export const monthAbbr = (ym: string) => MONTH_ABBR[Number(ym.slice(5, 7)) - 1];
export const nextMonth = (ym: string) => {
  const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7));
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};
export const thDate = (iso: string | null) => {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-").map(Number);
  return `${d}/${m}/${y + 543}`;
};

const pad = (n: number) => String(n).padStart(2, "0");
const isoDate = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null);

/** Cycle month (26 prev – 25 this) that a hire/resign date falls into. */
export function cycleMonth(date: string): string {
  let y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7));
  const d = Number(date.slice(8, 10));
  if (d >= 26) { m += 1; if (m > 12) { m = 1; y += 1; } }
  return `${y}-${pad(m)}`;
}
function monthEnd(ym: string): string {
  const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7));
  return `${ym}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
}
/** Whole months between two ISO dates (Excel DATEDIF "m"). */
export function monthsBetween(a: string, b: string): number {
  const ay = +a.slice(0, 4), am = +a.slice(5, 7), ad = +a.slice(8, 10);
  const by = +b.slice(0, 4), bm = +b.slice(5, 7), bd = +b.slice(8, 10);
  let n = (by - ay) * 12 + (bm - am);
  if (bd < ad) n -= 1;
  return Math.max(0, n);
}
const lookupBand = (v: number, steps: number[], bands: string[]) => {
  let idx = 0;
  steps.forEach((s, i) => { if (v >= s) idx = i; });
  return bands[idx];
};
export const tenureBand = (start: string, end: string) => lookupBand(monthsBetween(start, end), TENURE_STEPS, TENURE_BANDS);
export const ageBand = (age: number) => lookupBand(age, AGE_STEPS, AGE_BANDS);

// ── Line mapping ──────────────────────────────────────────────────────────────
const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
export type LineResult = Line | typeof EXCLUDED_LINE | null;

export function makeLineResolver(map: ApiLineMap[]) {
  const exact = new Map<string, string>();
  const byPos = new Map<string, Set<string>>();
  for (const m of map) {
    exact.set(`${norm(m.division_name)}|${norm(m.position)}`, m.line);
    const k = norm(m.position);
    if (!byPos.has(k)) byPos.set(k, new Set());
    byPos.get(k)!.add(m.line);
  }
  return (division: string, position: string | null): LineResult => {
    const hit = exact.get(`${norm(division)}|${norm(position)}`);
    if (hit) return hit as LineResult;
    // Same position mapped in another division with one agreed line → use it.
    const s = byPos.get(norm(position));
    if (s && s.size === 1) return [...s][0] as LineResult;
    return null;
  };
}

// ── Report model ──────────────────────────────────────────────────────────────
export interface ManpowerRow { month: string; line: Line; planned: number; ft: number; pt: number }
export interface PersonRow {
  id: number; name: string; position: string; division: string; line: Line;
  month: string; start: string | null; resign: string | null;
  age: number | null; channel: string | null; reason: string | null; resignReasonText: string | null;
  /** true = อยู่ในช่วงที่ต้องกรอก (ตั้งแต่ TRACK_FROM) */
  required: boolean;
}
export interface UnmappedItem { division: string; position: string; employees: number; planQty: number }
/** Expense of one month: its own payroll's regular pay + the NEXT payroll's OT/shift pay. */
export interface LaborRow { month: string; line: Line; regular: number; ot: number; shift: number; otShift: number; headcount: number }
/** otFromMenu: OT/shift pay came from เมนู OT because the next month's payroll is not uploaded yet. */
export interface LaborStatus { month: string; hasRegular: boolean; hasOt: boolean; otFromMenu: boolean }

/** OT menu category (ot_categories.name) → สายงาน. Unknown categories fall back to สายการพยาบาล. */
const OT_CATEGORY_LINE: Record<string, Line> = {
  "RN": "สายการพยาบาล", "Na": "สายการพยาบาล", "On call": "สายการพยาบาล", "SUPERVISOR": "สายการพยาบาล", "ผ่าตัดกระเพาะ": "สายการพยาบาล",
  "ผช.": "สนับสนุนทางการแพทย์", "ภก.": "สนับสนุนทางการแพทย์", "ภก. (PT)": "สนับสนุนทางการแพทย์",
  "X-ray": "สนับสนุนทางการแพทย์", "Lab": "สนับสนุนทางการแพทย์", "ตึกรังสีรักษา": "สนับสนุนทางการแพทย์", "ออกหน่วย": "สนับสนุนทางการแพทย์",
  "cash.": "สายบัญชีและการเงิน", "บัญชี/IT": "สายบัญชีและการเงิน",
  "Reg.": "สายสนับสนุนบริการ", "อื่นๆ": "สายสนับสนุนบริการ",
};
/** หมวด OT แบบหัวตารางหลายชั้น (ปีงบ 2570 เป็นต้นไป): จับสายงานจากฝ่ายในชั้นบนสุดของ header_path */
const OT_DIVISION_LINE: Record<string, Line> = {
  "ฝ่ายบริการ": "สายการพยาบาล", "ฝ่ายเทคนิคบริการ": "สนับสนุนทางการแพทย์",
  "ฝ่ายพัฒนาองค์กร": "สายสนับสนุนบริการ", "ฝ่ายการเงิน": "สายบัญชีและการเงิน",
};
function otLine(o: ApiOtActual): Line {
  const division = o.header_path ? norm(o.header_path.split("|")[0]) : "";
  return OT_DIVISION_LINE[division] ?? OT_CATEGORY_LINE[norm(o.category)] ?? "สายการพยาบาล";
}

export interface HqReport {
  year: number; months: string[];
  manpower: ManpowerRow[];
  labor: LaborRow[];
  laborStatus: LaborStatus[];
  hires: PersonRow[];
  resigns: PersonRow[];
  unmapped: UnmappedItem[];
}

export function displayName(e: ApiEmployee): string {
  const p = norm(e.prefix), n = norm(e.full_name);
  return p && !n.startsWith(p) ? `${p} ${n}` : n;
}

export function buildReport(data: ApiData, year: number, period: PeriodKey, lists: TemplateLists | null): HqReport {
  return buildReportForMonths(data, periodMonths(year, period), lists);
}

/** Same months count, immediately before the given months (e.g. previous quarter). */
export function previousMonths(months: string[]): string[] {
  const [y, m] = months[0].split("-").map(Number);
  return months.map((_, i) => {
    const idx = y * 12 + (m - 1) - months.length + i;
    return `${Math.floor(idx / 12)}-${pad((idx % 12) + 1)}`;
  });
}
/** January of the same year up to the last month given (year-to-date). */
export function ytdMonths(months: string[]): string[] {
  const last = months[months.length - 1];
  const y = last.slice(0, 4), m = Number(last.slice(5, 7));
  return Array.from({ length: m }, (_, i) => `${y}-${pad(i + 1)}`);
}

export function buildReportForMonths(data: ApiData, months: string[], lists: TemplateLists | null): HqReport {
  const year = Number(months[months.length - 1].slice(0, 4));
  const monthSet = new Set(months);
  const resolve = makeLineResolver(data.lineMap);
  const extra = new Map(data.extras.map(x => [x.employee_id, x]));
  const unmapped = new Map<string, UnmappedItem>();
  const noteUnmapped = (division: string, position: string, emp: number, plan: number) => {
    const k = `${norm(division)}|${norm(position)}`;
    const u = unmapped.get(k) ?? { division: norm(division), position: norm(position), employees: 0, planQty: 0 };
    u.employees += emp; u.planQty += plan;
    unmapped.set(k, u);
  };

  // Planned per line (current plan, same for every month — the plan has no history).
  const plannedByLine = new Map<Line, number>();
  for (const p of data.plan) {
    const l = resolve(p.division_name, p.pos);
    if (l === EXCLUDED_LINE) continue;
    if (!l) { noteUnmapped(p.division_name, p.pos, 0, Number(p.qty) || 0); continue; }
    plannedByLine.set(l, (plannedByLine.get(l) ?? 0) + (Number(p.qty) || 0));
  }

  const staff = data.employees.filter(e => !EXCLUDED_EMP_TYPES.includes(norm(e.emp_type)));
  const lineOf = (e: ApiEmployee): Line | null => {
    const l = resolve(e.division_name, e.position);
    if (l === EXCLUDED_LINE) return null;
    if (!l) return null;
    return l;
  };
  const relevant = new Set<number>();

  const manpower: ManpowerRow[] = [];
  for (const ym of months) {
    const cut = monthEnd(ym);
    const counts = new Map<Line, { ft: number; pt: number }>();
    for (const e of staff) {
      const start = isoDate(e.start_date);
      const resign = isoDate(e.resign_date);
      if (!start || start > cut) continue;
      if (resign ? resign <= cut : e.emp_status === "resigned") continue;
      const l = resolve(e.division_name, e.position);
      if (l === EXCLUDED_LINE) continue;
      if (!l) { relevant.add(e.id); continue; }
      const c = counts.get(l) ?? { ft: 0, pt: 0 };
      if (/part\s*time/i.test(norm(e.emp_type))) c.pt += 1; else c.ft += 1;
      counts.set(l, c);
    }
    for (const l of LINES) {
      const c = counts.get(l) ?? { ft: 0, pt: 0 };
      manpower.push({ month: ym, line: l, planned: plannedByLine.get(l) ?? 0, ft: c.ft, pt: c.pt });
    }
  }

  const paid = new Map(data.laborCost.map(x => [`${x.pay_month}|${x.line}`, x]));
  const paidMonths = new Set(data.laborCost.map(x => x.pay_month));
  // OT menu actuals per month (CE "YYYY-MM") and สายงาน, used only when the next payroll is missing.
  const menuOt = new Map<string, number>();
  for (const o of data.otActual) {
    const amount = Number(o.amount) || 0;
    if (!amount) continue;
    const ceMonth = `${Number(o.year_month.slice(0, 4)) - 543}${o.year_month.slice(4, 7)}`;
    const line = otLine(o);
    menuOt.set(`${ceMonth}|${line}`, (menuOt.get(`${ceMonth}|${line}`) ?? 0) + amount);
  }
  const menuMonths = new Set(data.otActual.filter(o => Number(o.amount) > 0).map(o => `${Number(o.year_month.slice(0, 4)) - 543}${o.year_month.slice(4, 7)}`));
  const useMenu = (month: string) => !paidMonths.has(nextMonth(month)) && menuMonths.has(month);
  const labor: LaborRow[] = months.flatMap(month => LINES.map(line => {
    const own = paid.get(`${month}|${line}`), next = paid.get(`${nextMonth(month)}|${line}`);
    const base = { month, line, regular: own?.regular ?? 0, headcount: own?.headcount ?? 0 };
    if (useMenu(month)) {
      // The OT menu records ค่าเวร (shift pay); it has no separate นอกเวลา figure.
      const shift = menuOt.get(`${month}|${line}`) ?? 0;
      return { ...base, ot: 0, shift, otShift: shift };
    }
    return { ...base, ot: next?.ot ?? 0, shift: next?.shift ?? 0, otShift: next?.ot_shift ?? 0 };
  }));
  const laborStatus: LaborStatus[] = months.map(month => ({
    month, hasRegular: paidMonths.has(month),
    hasOt: paidMonths.has(nextMonth(month)) || useMenu(month), otFromMenu: useMenu(month),
  }));

  const toPerson = (e: ApiEmployee, line: Line, month: string): PersonRow => {
    const x = extra.get(e.id);
    const txt = norm(e.resign_reason) || null;
    // Pre-fill the reason when the free text is already one of HQ's raw reasons.
    const reason = x?.reason ?? (txt && lists?.reasonCat[txt] ? txt : null);
    return {
      id: e.id, name: displayName(e), position: norm(e.position), division: norm(e.division_name), line, month,
      start: isoDate(e.start_date), resign: isoDate(e.resign_date),
      age: x?.age ?? null, channel: x?.sourcing_channel ?? null, reason, resignReasonText: txt,
      required: month >= TRACK_FROM,
    };
  };

  const hires: PersonRow[] = [];
  const resigns: PersonRow[] = [];
  for (const e of staff) {
    const start = isoDate(e.start_date);
    const resign = isoDate(e.resign_date);
    const hm = start ? cycleMonth(start) : null;
    const rm = resign ? cycleMonth(resign) : null;
    if (!(hm && monthSet.has(hm)) && !(rm && monthSet.has(rm))) continue;
    const l = resolve(e.division_name, e.position);
    if (l === EXCLUDED_LINE) continue;
    if (!l) { relevant.add(e.id); continue; }
    if (hm && monthSet.has(hm)) hires.push(toPerson(e, l, hm));
    if (rm && monthSet.has(rm)) resigns.push(toPerson(e, l, rm));
  }
  for (const e of staff) if (relevant.has(e.id) && lineOf(e) === null) noteUnmapped(e.division_name, e.position ?? "", 1, 0);

  const byDate = (k: "start" | "resign") => (a: PersonRow, b: PersonRow) => (a[k] ?? "").localeCompare(b[k] ?? "");
  hires.sort(byDate("start"));
  resigns.sort(byDate("resign"));
  return {
    year, months, manpower, labor, laborStatus, hires, resigns,
    unmapped: [...unmapped.values()].sort((a, b) => a.division.localeCompare(b.division) || a.position.localeCompare(b.position)),
  };
}

// ── Summary grouped Labor Cost → Function → สายงาน (screen + print) ─────────────
// Display order follows the template's "Labor Cost" sheet. The Excel export keeps LINES.
export const SUMMARY_LINE_ORDER: Line[] = ["สายการพยาบาล", "สนับสนุนทางการแพทย์", "สายสนับสนุนบริการ", "สายบัญชีและการเงิน", "สายสำนักงาน"];

export interface SummaryCounts {
  planned: number; ft: number; pt: number; vacant: number; hired: number; resigned: number;
  /** Baht; costHeads = person-months on the payroll, avgCost = cost per person per month */
  cost: number; costHeads: number; avgCost: number;
}
export const SUMMARY_COLUMNS: { key: keyof SummaryCounts; label: string }[] = [
  { key: "planned", label: "Planned" }, { key: "ft", label: "Existing FT" }, { key: "pt", label: "Existing PT" },
  { key: "vacant", label: "Vacant" }, { key: "hired", label: "เริ่มงาน" }, { key: "resigned", label: "ลาออก" },
  { key: "cost", label: "Labor Cost (บาท)" }, { key: "avgCost", label: "เฉลี่ย/คน/เดือน" },
];
export function summaryCell(r: SummaryCounts, key: keyof SummaryCounts, hasCost: boolean): string {
  if (key !== "cost" && key !== "avgCost") return String(r[key]);
  return !hasCost || (key === "avgCost" && !r.avgCost) ? "—" : Math.round(r[key]).toLocaleString("en-US");
}
export interface SummaryRow extends SummaryCounts {
  kind: "line" | "labor" | "total";
  /** สายงาน, or the subtotal caption */
  label: string;
  labor: string; func: string;
  /** rowSpan of the merged cell; 0 = covered by the row above */
  laborSpan: number; funcSpan: number;
}
export interface SummaryBlock { key: string; title: string; note: string; rows: SummaryRow[]; hasCost: boolean; costWarning: string }

const addCounts = (rows: SummaryCounts[]): SummaryCounts => {
  const s = rows.reduce(
    (a, r) => ({ planned: a.planned + r.planned, ft: a.ft + r.ft, pt: a.pt + r.pt, vacant: a.vacant + r.vacant, hired: a.hired + r.hired, resigned: a.resigned + r.resigned, cost: a.cost + r.cost, costHeads: a.costHeads + r.costHeads, avgCost: 0 }),
    { planned: 0, ft: 0, pt: 0, vacant: 0, hired: 0, resigned: 0, cost: 0, costHeads: 0, avgCost: 0 },
  );
  return { ...s, avgCost: s.costHeads ? s.cost / s.costHeads : 0 };
};

export function costInfo(rep: HqReport, months: string[]): { hasCost: boolean; costWarning: string } {
  const status = rep.laborStatus.filter(s => months.includes(s.month));
  const hasCost = status.some(s => s.hasRegular || s.hasOt);
  const costWarning = !hasCost ? "" : status.flatMap(s => {
    if (s.hasRegular && s.hasOt) return [];
    if (s.hasRegular) return [`${monthAbbr(s.month)} ยังไม่รวมค่านอกเวลา/ค่าเวร (รองวด ${monthAbbr(nextMonth(s.month))})`];
    if (s.hasOt) return [`${monthAbbr(s.month)} มีเฉพาะค่านอกเวลา/ค่าเวร (ยังไม่มีงวด ${monthAbbr(s.month)})`];
    return [`${monthAbbr(s.month)} ยังไม่มีข้อมูลเงินเดือน`];
  }).join(" · ");
  return { hasCost, costWarning };
}

/** Headcount is taken at `snapshot`; hires/resignations are summed over `flowMonths`. */
function summaryRows(rep: HqReport, snapshot: string, flowMonths: string[]): SummaryRow[] {
  const flow = new Set(flowMonths);
  const countsOf = (line: Line): SummaryCounts => {
    const m = rep.manpower.find(x => x.month === snapshot && x.line === line);
    const planned = m?.planned ?? 0, ft = m?.ft ?? 0, pt = m?.pt ?? 0;
    const pay = rep.labor.filter(x => x.line === line && flow.has(x.month));
    const cost = pay.reduce((s, x) => s + x.regular + x.otShift, 0);
    const costHeads = pay.reduce((s, x) => s + x.headcount, 0);
    return {
      planned, ft, pt, vacant: planned - ft - pt,
      hired: rep.hires.filter(p => p.line === line && flow.has(p.month)).length,
      resigned: rep.resigns.filter(p => p.line === line && flow.has(p.month)).length,
      cost, costHeads, avgCost: costHeads ? cost / costHeads : 0,
    };
  };
  const rows: SummaryRow[] = [];
  const subtotals: SummaryCounts[] = [];
  for (const labor of new Set(SUMMARY_LINE_ORDER.map(l => LINE_LABOR[l]))) {
    const lines = SUMMARY_LINE_ORDER.filter(l => LINE_LABOR[l] === labor);
    const counts = lines.map(countsOf);
    lines.forEach((line, i) => {
      const func = LINE_FUNC[line];
      rows.push({
        kind: "line", label: line, labor, func, ...counts[i],
        laborSpan: i === 0 ? lines.length : 0,
        funcSpan: i > 0 && LINE_FUNC[lines[i - 1]] === func ? 0 : lines.filter(l => LINE_FUNC[l] === func).length,
      });
    });
    const subtotal = addCounts(counts);
    subtotals.push(subtotal);
    rows.push({ kind: "labor", label: `รวม ${labor}`, labor, func: "", laborSpan: 0, funcSpan: 0, ...subtotal });
  }
  rows.push({ kind: "total", label: "รวมทั้งหมด", labor: "", func: "", laborSpan: 0, funcSpan: 0, ...addCounts(subtotals) });
  return rows;
}

/** Whole-period summary first, then one block per month (a single-month period has just its own block). */
export function buildSummaryBlocks(rep: HqReport, periodLabel: string): SummaryBlock[] {
  const lastMonth = rep.months[rep.months.length - 1];
  const beYear = (ym: string) => Number(ym.slice(0, 4)) + 543;
  if (rep.months.length === 1) {
    return [{ key: lastMonth, title: `${periodLabel} ${beYear(lastMonth)}`, note: "", rows: summaryRows(rep, lastMonth, rep.months), ...costInfo(rep, rep.months) }];
  }
  return [
    {
      key: "period",
      title: `สรุปทั้งงวด · ${periodLabel} ${rep.year + 543}`,
      note: `Planned / Existing / Vacant ณ สิ้น ${monthAbbr(lastMonth)} · เริ่มงาน / ลาออก / Labor Cost รวมทั้งงวด`,
      rows: summaryRows(rep, lastMonth, rep.months),
      ...costInfo(rep, rep.months),
    },
    ...rep.months.map(ym => ({ key: ym, title: `${monthAbbr(ym)} ${beYear(ym)}`, note: "", rows: summaryRows(rep, ym, [ym]), ...costInfo(rep, [ym]) })),
  ];
}
