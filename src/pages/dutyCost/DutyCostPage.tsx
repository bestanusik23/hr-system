import { useCallback, useEffect, useMemo, useState } from "react";
import PageLayout from "../../components/PageLayout";
import { useAuth } from "../../context/AuthContext";
import DashboardTab from "./DashboardTab";
import CalcTab from "./CalcTab";
import InfoTab from "./InfoTab";
import { allowances, basisOf, outByPlace, type DutyOrder } from "./dutyCalc";
import { btn, card } from "./styles";

type Tab = "dash" | "calc" | "info";
const TABS: [Tab, string][] = [["dash", "Dashboard"], ["calc", "คำนวณค่าแรง"], ["info", "ผู้รับบริการและมูลค่างาน"]];

export default function DutyCostPage() {
  const { user } = useAuth();
  const allowed = !!user && user.role === "admin";
  const [orders, setOrders] = useState<DutyOrder[] | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<Tab>("dash");
  const [pickedYear, setYear] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await fetch("/api/order-out/cost").then(r => r.json()) as { ok: boolean; error?: string; orders?: DutyOrder[] };
      if (!d.ok) throw new Error(d.error ?? "โหลดข้อมูลไม่สำเร็จ");
      setOrders(d.orders ?? []); setErr("");
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }, []);
  useEffect(() => { if (allowed) void load(); }, [allowed, load]);

  const years = useMemo(() => [...new Set((orders ?? []).map(o => Number(o.event_date.slice(0, 4)) + 543))].sort((a, b) => b - a), [orders]);
  const year = pickedYear ?? years[0] ?? null;
  const ofYear = useMemo(() => (orders ?? []).filter(o => Number(o.event_date.slice(0, 4)) + 543 === year), [orders, year]);
  const allowance = useMemo(() => allowances(ofYear), [ofYear]);
  const active = ofYear.filter(o => !o.excluded);
  const todo = active.filter(o => o.labor === null).length;
  const stale = active.filter(o => o.labor !== null && o.basis !== basisOf(o)).map(o => o.order_no);

  const unknown = active.filter(o => o.out_district === null && outByPlace(o) === null).map(o => o.order_no);

  if (!allowed) return <PageLayout title="Staff Cost ออกหน่วย"><div style={card}>หน้านี้เปิดเฉพาะผู้ดูแลระบบ</div></PageLayout>;
  return (
    <PageLayout title="Staff Cost ออกหน่วย" maxWidth={1640}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14, alignItems: "center" }}>
        {TABS.map(([k, l]) => <button key={k} onClick={() => setTab(k)} style={btn(tab === k)}>{l}</button>)}
        {years.length > 1 && year !== null && (
          <select aria-label="ปี" value={year} onChange={e => setYear(Number(e.target.value))} style={{ ...btn(false), marginLeft: "auto" }}>
            {years.map(y => <option key={y} value={y}>ปี {y}</option>)}
          </select>
        )}
      </div>
      {err && <div role="alert" style={{ ...card, color: "#b91c1c", background: "#fef2f2" }}>{err}</div>}
      {(todo > 0 || stale.length > 0) && tab !== "calc" && (
        <div style={{ ...card, background: "#fff8e6", color: "#7a5200", display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <span>
            {todo > 0 && `มี ${todo} งานที่ยังไม่คำนวณค่าแรง จึงยังไม่อยู่ใน Dashboard `}
            {stale.length > 0 && `คำสั่ง ${stale.join(", ")} ถูกแก้วันที่หรือรายชื่อหลังคำนวณค่าแรงแล้ว ควรคำนวณใหม่`}
          </span>
          <button style={btn(false)} onClick={() => setTab("calc")}>ไปคำนวณ</button>
        </div>
      )}
      {unknown.length > 0 && tab !== "info" && (
        <div style={{ ...card, background: "#fff8e6", color: "#7a5200", display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <span>คำสั่ง {unknown.join(", ")} ไม่ได้ระบุอำเภอ จึงยังไม่คิดเบี้ยเลี้ยง</span>
          <button style={btn(false)} onClick={() => setTab("info")}>ไปกำหนด</button>
        </div>
      )}
      {!orders ? !err && <div style={card}>กำลังโหลด…</div>
        : year === null ? <div style={card}>ยังไม่มีคำสั่งออกหน่วย</div>
        : tab === "dash" ? <DashboardTab orders={active.filter(o => o.labor !== null)} year={year} allowance={allowance} />
        : tab === "calc" ? <CalcTab orders={orders} onSaved={load} />
        : <InfoTab key={year} orders={ofYear} onSaved={load} />}
    </PageLayout>
  );
}
