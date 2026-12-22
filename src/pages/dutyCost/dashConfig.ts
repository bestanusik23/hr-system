import { jobTypeOf, staffOf, type Allowance, type DutyOrder } from "./dutyCalc";
import { TH_MONTHS, thDate } from "./styles";

/** ข้อมูลที่ส่งให้แม่แบบ Dashboard (public/templates/duty-cost-dashboard.txt) มีเฉพาะยอดรวมต่องาน */
export function dashConfig(orders: DutyOrder[], year: number, allowance: Map<number, Allowance>) {
  const idx = orders.map(o => Number(o.event_date.slice(5, 7)) - 1);
  const months = TH_MONTHS.slice(Math.min(...idx), Math.max(...idx) + 1);
  const latest = orders.map(o => o.updated_at ?? "").sort().at(-1) ?? "";
  return {
    year, months,
    est: months.filter(m => orders.some((o, i) => o.is_estimate && TH_MONTHS[idx[i]] === m)),
    asof: latest ? thDate(latest) : "-",
    jobs: orders.map((o, i) => ({
      no: o.order_no || `#${o.id}`, d: thDate(o.event_date), m: TH_MONTHS[idx[i]], pl: o.place_name, n: staffOf(o).length,
      a: allowance.get(o.id)?.amount ?? 0, w: allowance.get(o.id)?.sharedWith ?? "", c: (o.labor ?? 0) + (allowance.get(o.id)?.amount ?? 0), t: jobTypeOf(o), p: o.recipients, s: o.recipient_source, v: o.quoted, x: !!o.is_estimate,
    })),
  };
}

/** กัน "</script>" ในชื่อสถานที่ และใช้ฟังก์ชันแทนที่เพื่อไม่ให้ "$" ถูกตีความ */
export const fillTemplate = (tpl: string, cfg: object) =>
  tpl.replace("__CFG__", () => JSON.stringify(cfg).replace(/</g, "\\u003c"));
