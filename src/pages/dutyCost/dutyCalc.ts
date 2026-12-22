// คำนวณค่าแรงออกหน่วยในเบราว์เซอร์ เงินเดือนรายบุคคลไม่ออกจากไฟล์นี้ ส่งต่อเฉพาะยอดรวมต่อคำสั่ง
// กติกา: 1 วัน = เงินเดือน ÷ 30, นักศึกษาฝึกงาน = 0, คนที่ออกหลายงานในวันเดียวกันหารค่าแรงวันนั้นเท่ากันทุกงาน

export interface DutyOrder {
  id: number; order_no: string; activity: string; place_name: string; address: string; event_date: string; staff_json: string;
  job_type: string; recipients: number | null; recipient_source: string; quoted: number | null; excluded: number;
  /** null = ดูจากสถานที่ในหนังสือ, 1 = ต่างอำเภอ, 0 = ใน อ.เมืองเชียงราย */
  out_district: number | null;
  labor: number | null; is_estimate: number; basis: string; updated_at: string | null;
}
export interface SalaryFile { fileName: string; month: string; people: Map<string, { days: number; salary: number }[]> }
export interface LaborRow { order: DutyOrder; labor: number | null; estimate: boolean; missing: { key: string; name: string }[] }

const t = (v: unknown) => String(v ?? "").trim();
const num = (v: unknown) => (typeof v === "number" ? v : Number(t(v).replace(/,/g, "")) || 0);
const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

/** ชื่อเทียบ: ตัดคำนำหน้าและช่องว่างออก */
export const nameKey = (s: string) =>
  t(s).replace(/\s+/g, " ").replace(/^(นางสาว|นาง|นาย|น\.ส\.|ว่าที่ ?ร\.ต\.(หญิง)?)\s*/, "").replace(/ /g, "");

export function staffOf(o: DutyOrder): { key: string; name: string; position: string; intern: boolean }[] {
  let raw: { name?: string; position?: string }[] = [];
  try { raw = JSON.parse(o.staff_json); } catch { /* ไม่มีรายชื่อ */ }
  const m = new Map<string, { key: string; name: string; position: string; intern: boolean }>();
  for (const s of Array.isArray(raw) ? raw : []) {
    const key = nameKey(s.name ?? "");
    if (key) m.set(key, { key, name: t(s.name).replace(/\s+/g, " "), position: t(s.position).replace(/\s+/g, " "), intern: /นักศึกษา/.test(s.position ?? "") });
  }
  return [...m.values()];
}

/** เปลี่ยนเมื่อวันที่หรือรายชื่อของคำสั่งเปลี่ยน */
export function basisOf(o: DutyOrder): string {
  const s = o.event_date + "|" + staffOf(o).map(p => p.key).sort().join("|");
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export const jobTypeOf = (o: DutyOrder) => o.job_type || (/วัคซีน/.test(o.activity) ? "ฉีดวัคซีน" : "ตรวจสุขภาพ");

/** เบี้ยเลี้ยงต่อคนต่อวัน เมื่อออกนอก อ.เมืองเชียงราย */
export const ALLOWANCE = 50;

/** ยึดสถานที่ในหนังสือ: อำเภอที่ระบุในชื่อสถานที่ก่อน แล้วจึงดูที่อยู่ คืน null เมื่อไม่พบอำเภอ */
export function outByPlace(o: Pick<DutyOrder, "place_name" | "address">): boolean | null {
  for (const raw of [o.place_name, o.address]) {
    const s = t(raw).replace(/เเ/g, "แ");
    const district = s.match(/(?:อำเภอ|อ\.)\s*([ก-๙]+)/)?.[1];
    if (!district) continue;
    // [^ม] กัน "บมจ." ถูกอ่านเป็นจังหวัด
    const province = s.match(/(?:จังหวัด|(?:^|[^ม])จ\.)\s*([ก-๙]+)/)?.[1];
    return !district.startsWith("เมือง") || (!!province && !province.startsWith("เชียงรา"));
  }
  return /เมือง[\s,]*เชียงราย/.test(t(o.address)) ? false : null;
}

export const isOut = (o: DutyOrder): boolean => (o.out_district === null ? outByPlace(o) === true : o.out_district === 1);

export interface Allowance { amount: number; sharedWith: string }

/**
 * เบี้ยเลี้ยงนับต่อคนต่อวัน ลงเต็มที่งานต่างอำเภองานแรกของวัน (orders ต้องเรียงตามวันที่และเลขที่)
 * งานถัดไปของคนเดิมไม่บวกซ้ำ ถ้าทั้งทีมถูกนับไปแล้ว sharedWith คือเลขที่คำสั่งที่ลงยอดไว้
 */
export function allowances(orders: DutyOrder[]): Map<number, Allowance> {
  const paidAt = new Map<string, string>(), result = new Map<number, Allowance>();
  for (const o of orders) {
    if (o.excluded || !isOut(o)) continue;
    let amount = 0;
    const shared = new Set<string>();
    for (const p of staffOf(o)) {
      const k = o.event_date + p.key, at = paidAt.get(k);
      if (at === undefined) { paidAt.set(k, o.order_no || `#${o.id}`); amount += ALLOWANCE; } else shared.add(at);
    }
    result.set(o.id, { amount, sharedWith: amount ? "" : [...shared].map(n => n.split(/[-/]/)[0]).join(", ") });
  }
  return result;
}

/** อ่านรายงานเงินเดือนประจำเดือน (.xls) ทุกแผ่นงาน หาคอลัมน์จากหัวตาราง */
export function parseSalary(sheets: unknown[][][], fileName: string): SalaryFile {
  const rows = sheets[0] ?? [];
  const h = rows.findIndex(r => r.some(v => t(v) === "ชื่อพนักงาน") && r.some(v => t(v) === "เงินเดือน"));
  if (h < 0) throw new Error(`${fileName}: ไม่พบหัวคอลัมน์ ชื่อพนักงาน / เงินเดือน`);
  const labels = rows[h].map(t), daysCol = labels.indexOf("วัน"), salaryCol = labels.indexOf("เงินเดือน");
  if (daysCol < 0) throw new Error(`${fileName}: ไม่พบคอลัมน์จำนวนวัน`);
  const date = rows.slice(0, h).map(r => t(r[0])).join(" ").match(/ถึงวันที่\s+\d{1,2}\/(\d{1,2})\/(\d{4})/);
  if (!date) throw new Error(`${fileName}: ไม่พบวันที่ของงวดเงินเดือน`);

  const people: SalaryFile["people"] = new Map();
  for (const r of sheets.flat()) {
    if (!/^\d{5,}/.test(t(r[0]))) continue;
    const key = nameKey(t(r.slice(1, daysCol).find(v => /[ก-๙]/.test(t(v)))));
    if (key) people.set(key, [...(people.get(key) ?? []), { days: num(r[daysCol]), salary: num(r[salaryCol]) }]);
  }
  if (!people.size) throw new Error(`${fileName}: ไม่พบรายชื่อพนักงานในไฟล์`);
  return { fileName, month: `${Number(date[2]) - 543}-${date[1].padStart(2, "0")}`, people };
}

const monthIndex = (ym: string) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7));

/**
 * เงินเดือนเต็มเดือนของเดือนที่ออกหน่วย ถ้าไม่มีใช้เดือนเต็มที่ใกล้ที่สุดในไฟล์ที่เลือก
 * คนที่ไม่เคยทำงานเต็มเดือน (เช่น เพิ่งเริ่มงาน) เทียบจากเงินเดือนตามวันที่ได้รับให้เป็น 30 วัน
 */
function salaryOf(key: string, month: string, files: SalaryFile[]): number | null {
  const found = files.flatMap(f => {
    const d = f.people.get(key);
    return d?.length === 1 && d[0].days > 0 && d[0].salary > 0 ? [{ month: f.month, full: d[0].days >= 30, ...d[0] }] : [];
  });
  const full = found.filter(x => x.full), pool = full.length ? full : found;
  if (!pool.length) return null;
  const gap = (m: string) => Math.abs(monthIndex(m) - monthIndex(month));
  const best = pool.reduce((a, b) => (gap(b.month) < gap(a.month) || (gap(b.month) === gap(a.month) && b.month < a.month) ? b : a));
  return best.full ? best.salary : (best.salary / best.days) * 30;
}

/**
 * คำนวณเฉพาะงานของเดือนที่มีไฟล์ และงานเดือนอื่นที่ยังไม่เคยคำนวณหรือยังเป็นประมาณการ
 * ยอดจริงที่บันทึกไว้ของเดือนที่ไม่ได้เลือกไฟล์จะไม่ถูกแตะ
 */
export function computeLabor(orders: DutyOrder[], files: SalaryFile[], manual: Map<string, number>): LaborRow[] {
  if (!files.length) return [];
  const active = orders.filter(o => !o.excluded);
  const perDay = new Map<string, number>();
  active.forEach(o => staffOf(o).forEach(p => { const k = o.event_date + p.key; perDay.set(k, (perDay.get(k) ?? 0) + 1); }));
  const loaded = new Set(files.map(f => f.month));
  return active.filter(o => loaded.has(o.event_date.slice(0, 7)) || o.labor === null || o.is_estimate).map(order => {
    const month = order.event_date.slice(0, 7), missing: LaborRow["missing"] = [];
    let total = 0;
    for (const p of staffOf(order)) {
      const salary = p.intern ? 0 : manual.get(p.key) ?? salaryOf(p.key, month, files);
      if (salary === null) missing.push({ key: p.key, name: p.name });
      else total += salary / 30 / (perDay.get(order.event_date + p.key) ?? 1);
    }
    return { order, labor: missing.length || !staffOf(order).length ? null : round2(total), estimate: !loaded.has(month), missing };
  });
}
