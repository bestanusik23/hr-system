// Shared types, fetch helpers and calculations for the "ประมาณการ OT และจ่ายจริง" module.
// All derived figures (row totals, diffs, over/under labels, % budget used) are computed
// here from raw budget/actual numbers — nothing is stored pre-computed.

export interface OtCategory {
  id: number; group_name: string; name: string; sort_order: number; is_active: number;
  unit_split?: number;   // 1 = แยกยอดตามหน่วยงาน IPD/OPD/ER/CHECK UP (RN, Na ฝ่ายการพยาบาล)
  end_year?: number | null;   // ปีงบสุดท้ายที่ใช้หมวดนี้ (พ.ศ.), null = ไม่มีกำหนด
  start_year?: number | null; // ปีงบแรกที่ใช้, null = ทุกปี
  header_path?: string | null; // หัวตารางหลายชั้น คั่นด้วย | เช่น "ฝ่ายบริการ|พยาบาลส่วนใน|IPD"; null = group_name ชั้นเดียว
}

// หน่วยงานของฝ่ายการพยาบาลที่ใช้แยกยอด OT
export const OT_UNITS = [
  { key: "IPD", label: "IPD" }, { key: "OPD", label: "OPD" },
  { key: "ER", label: "ER" }, { key: "CHECKUP", label: "CHECK UP" },
] as const;
export type OtUnit = typeof OT_UNITS[number]["key"];

export interface OtUnitEntry {
  year_month: string; category_id: number; unit: OtUnit; budget_amount: number; actual_amount: number;
}

/** ชื่อตำแหน่งของหมวดที่แยกหน่วยงาน: RN → พยาบาลวิชาชีพ (RN), Na → PN / NA */
export function positionLabel(c: OtCategory): string {
  if (c.name === "RN") return "พยาบาลวิชาชีพ (RN)";
  if (c.name === "Na") return "PN / NA";
  return c.name;
}

export interface OtMonthlyEntry {
  year_month: string; category_id: number; budget_amount: number; actual_amount: number;
  paid_date: string | null; updated_by: string | null; updated_at: string;
}

export interface OtFactor {
  id: number; year_month: string; factor_text: string; sort_order: number; created_by: string | null;
}

export interface OtSignoff {
  fiscal_year: string;
  preparer_name: string | null; preparer_title: string | null; preparer_status: string; preparer_at: string | null;
  reviewer_name: string | null; reviewer_title: string | null; reviewer_status: string; reviewer_at: string | null;
  approver_name: string | null; approver_title: string | null; approver_status: string; approver_at: string | null;
}

export interface OtApproverOption { name: string; title: string }

export interface CategoryGroup {
  group_name: string;
  categories: OtCategory[];
}

/** หัวตารางของหมวด (ไม่รวมชื่อหมวด): header_path แยกชั้น หรือ group_name ชั้นเดียว */
export function headerPath(c: OtCategory): string[] {
  return c.header_path ? c.header_path.split("|") : [c.group_name];
}

export interface HeaderCell { key: string; label: string; colSpan: number; rowSpan: number }

/**
 * หัวตารางหลายชั้นจาก header_path: ช่องที่หัวชั้นบนเหมือนกันและอยู่ติดกันจะรวมกัน (colSpan)
 * ชื่อหมวดอยู่ใต้หัวชั้นสุดท้ายของมันและยืดลงถึงแถวล่างสุด (rowSpan) เช่น LAB > เทคนิคการแพทย์
 */
export function buildHeaderRows(categories: OtCategory[]): HeaderCell[][] {
  const cats = [...categories].sort((a, b) => a.sort_order - b.sort_order);
  const paths = cats.map(headerPath);
  const depth = Math.max(1, ...paths.map(p => p.length)) + 1;
  const rows: HeaderCell[][] = Array.from({ length: depth }, () => []);
  for (let level = 0; level < depth; level++) {
    let i = 0;
    while (i < cats.length) {
      const p = paths[i];
      if (level > p.length) { i++; continue; }            // อยู่ใต้ชื่อหมวดที่ยืดลงมาแล้ว
      if (level === p.length) {                           // ชื่อหมวด
        rows[level].push({ key: `c${cats[i].id}`, label: cats[i].name, colSpan: 1, rowSpan: depth - level });
        i++; continue;
      }
      const prefix = p.slice(0, level + 1).join("|");
      let j = i + 1;
      while (j < cats.length && paths[j].length > level && paths[j].slice(0, level + 1).join("|") === prefix) j++;
      rows[level].push({ key: `h${level}-${i}`, label: p[level], colSpan: j - i, rowSpan: 1 });
      i = j;
    }
  }
  return rows;
}

export function groupCategories(categories: OtCategory[]): CategoryGroup[] {
  const sorted = [...categories].sort((a, b) => a.sort_order - b.sort_order);
  const groups: CategoryGroup[] = [];
  for (const c of sorted) {
    const last = groups[groups.length - 1];
    if (last && last.group_name === c.group_name) last.categories.push(c);
    else groups.push({ group_name: c.group_name, categories: [c] });
  }
  return groups;
}

const THAI_MONTHS_SHORT = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
];

/** "2569-07" → "ก.ค. 69" */
export function formatYearMonthShort(ym: string): string {
  const [y, m] = ym.split("-");
  const mi = Number(m) - 1;
  const yy = y.slice(-2);
  return `${THAI_MONTHS_SHORT[mi] ?? m} ${yy}`;
}

/** "2569-07" → "กรกฎาคม 2569" */
const THAI_MONTHS_LONG = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
];
export function formatYearMonthLong(ym: string): string {
  const [y, m] = ym.split("-");
  const mi = Number(m) - 1;
  return `${THAI_MONTHS_LONG[mi] ?? m} ${y}`;
}

export function monthsOfFiscalYear(year: string): string[] {
  return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
}

export function fmtNum(n: number): string {
  if (n === 0) return "-";
  return n.toLocaleString("en-US");
}

/** Sum of budget_amount / actual_amount for one month, across every category. */
export function monthTotal(entries: OtMonthlyEntry[], yearMonth: string): { budget: number; actual: number } {
  let budget = 0, actual = 0;
  for (const e of entries) {
    if (e.year_month !== yearMonth) continue;
    budget += e.budget_amount;
    actual += e.actual_amount;
  }
  return { budget, actual };
}

export function diffLabel(budget: number, actual: number): { diff: number; label: "มากกว่า" | "น้อยกว่า" | null } {
  // No actual yet (month not paid) isn't "under budget" — the original sheet left this blank.
  if (actual === 0) return { diff: 0, label: null };
  const diff = actual - budget;
  if (diff === 0) return { diff: 0, label: null };
  return { diff: Math.abs(diff), label: diff > 0 ? "มากกว่า" : "น้อยกว่า" };
}

export function entryFor(entries: OtMonthlyEntry[], yearMonth: string, categoryId: number): OtMonthlyEntry | null {
  return entries.find(e => e.year_month === yearMonth && e.category_id === categoryId) ?? null;
}
