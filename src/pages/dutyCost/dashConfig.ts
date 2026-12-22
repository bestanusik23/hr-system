import { jobTypeOf, staffOf, type Allowance, type DutyOrder } from "./dutyCalc";
import { TH_MONTHS, thDate } from "./styles";

/** ชื่อที่พิมพ์ในคำสั่งไม่เหมือนกันแต่เป็นคนเดียวกัน (ไม่เว้นวรรค ไม่มีคำนำหน้า) */
const SAME_PERSON: Record<string, string> = { "พิกุลกองกูล": "พิกุลกองกุล" };

/** เจ้าหน้าที่ในคำสั่งทั้งหมด [ชื่อ, ตำแหน่งที่ใช้บ่อยที่สุด] ใช้นับจำนวนครั้งและวันเท่านั้น ไม่มีค่าแรงรายคน */
function peopleOf(orders: DutyOrder[]) {
  const index = new Map<string, number>(), names: string[] = [], roles: Map<string, number>[] = [];
  const staff = orders.map(o => staffOf(o).map(p => {
    const key = SAME_PERSON[p.key] ?? p.key;
    let i = index.get(key);
    if (i === undefined) { i = names.length; index.set(key, i); names.push(p.name); roles.push(new Map()); }
    roles[i].set(p.position, (roles[i].get(p.position) ?? 0) + 1);
    return i;
  }));
  const people = names.map((n, i) => [n, [...roles[i]].sort((a, b) => b[1] - a[1])[0][0] || "ไม่มีข้อมูลตำแหน่ง"]);
  return { people, staff };
}

/** ข้อมูลที่ส่งให้แม่แบบ Dashboard (public/templates/duty-cost-dashboard.txt) มีเฉพาะยอดรวมต่องานและรายชื่อในคำสั่ง */
export function dashConfig(orders: DutyOrder[], year: number, allowance: Map<number, Allowance>) {
  const idx = orders.map(o => Number(o.event_date.slice(5, 7)) - 1);
  const months = TH_MONTHS.slice(Math.min(...idx), Math.max(...idx) + 1);
  const latest = orders.map(o => o.updated_at ?? "").sort().at(-1) ?? "";
  const { people, staff } = peopleOf(orders);
  return {
    year, months, people,
    est: months.filter(m => orders.some((o, i) => o.is_estimate && TH_MONTHS[idx[i]] === m)),
    asof: latest ? thDate(latest) : "-",
    jobs: orders.map((o, i) => ({
      no: o.order_no || `#${o.id}`, d: thDate(o.event_date), m: TH_MONTHS[idx[i]], pl: o.place_name, n: staff[i].length, st: staff[i],
      a: allowance.get(o.id)?.amount ?? 0, w: allowance.get(o.id)?.sharedWith ?? "", c: (o.labor ?? 0) + (allowance.get(o.id)?.amount ?? 0), t: jobTypeOf(o), p: o.recipients, s: o.recipient_source, v: o.quoted, x: !!o.is_estimate,
    })),
  };
}

/** กัน "</script>" ในชื่อสถานที่ และใช้ฟังก์ชันแทนที่เพื่อไม่ให้ "$" ถูกตีความ */
export const fillTemplate = (tpl: string, cfg: object) =>
  tpl.replace("__CFG__", () => JSON.stringify(cfg).replace(/</g, "\\u003c"));
