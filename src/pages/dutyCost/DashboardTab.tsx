import { useEffect, useMemo, useRef, useState } from "react";
import type { Allowance, DutyOrder } from "./dutyCalc";
import { dashConfig, fillTemplate } from "./dashConfig";
import { card } from "./styles";

export default function DashboardTab({ orders, year, allowance }: { orders: DutyOrder[]; year: number; allowance: Map<number, Allowance> }) {
  const [tpl, setTpl] = useState("");
  const [err, setErr] = useState("");
  const [height, setHeight] = useState(900);
  const watcher = useRef<ResizeObserver | null>(null);

  useEffect(() => {
    fetch("/templates/duty-cost-dashboard.txt").then(r => r.ok ? r.text() : Promise.reject(new Error()))
      .then(s => s.includes("__CFG__") ? setTpl(s) : Promise.reject(new Error()))
      .catch(() => setErr("โหลดแม่แบบ Dashboard ไม่สำเร็จ ลองรีเฟรชหน้าอีกครั้ง"));
    return () => watcher.current?.disconnect();
  }, []);

  const html = useMemo(() => tpl && orders.length ? fillTemplate(tpl, dashConfig(orders, year, allowance)) : "", [tpl, orders, year, allowance]);

  if (err) return <div role="alert" style={{ ...card, color: "#b91c1c" }}>{err}</div>;
  if (!orders.length) return <div style={card}>ยังไม่มีงานที่คำนวณค่าแรงแล้วในปี {year}</div>;
  if (!html) return <div style={card}>กำลังโหลด…</div>;
  return (
    <iframe title={`Dashboard Staff Cost ออกหน่วย ${year}`} srcDoc={html}
      style={{ width: "100%", height, border: "1px solid #e1e8f3", borderRadius: 12, background: "#f5f7fb", display: "block" }}
      onLoad={e => {
        const body = e.currentTarget.contentDocument?.body;
        watcher.current?.disconnect();
        if (!body) return;
        const fit = () => setHeight(Math.ceil(body.getBoundingClientRect().height) + 2);
        watcher.current = new ResizeObserver(fit);
        watcher.current.observe(body);
        fit();
      }} />
  );
}
