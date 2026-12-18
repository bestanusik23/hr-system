import { useCallback, useEffect, useRef, useState } from "react";
import PageLayout from "../../components/PageLayout";
import { useAuth } from "../../context/AuthContext";
import { api, errText, currentYearBE, yearBE, type EmployeeOption, type History, type RadarSource } from "./historyApi";
import { formatThaiDate } from "../../utils/date";
import HistorySheet, { MAX_TRAIN, SHEET_CSS } from "./HistorySheet";
import ManagePanel, { type ManageSection } from "./ManagePanel";
import EvalEntryTab from "./EvalEntryTab";
import LateEntryTab from "./LateEntryTab";
import TalentReportTab from "./TalentReportTab";
import { btn, card, input } from "./styles";

/** ใช้คะแนนของปีที่เลือกก่อน (ผลประเมินประจำปี > คะแนนที่ HR กรอก) ไม่มีจึงใช้แหล่งล่าสุดที่ไม่เกินปีนั้น */
function defaultSource(radar: RadarSource[], year: number): RadarSource | null {
  return radar.find(r => r.year_be === year) ?? radar.find(r => r.year_be === null || r.year_be < year) ?? null;
}
/** ครั้งก่อนหน้าของแหล่งเดียวกัน เทียบได้เฉพาะเมื่อแกนเหมือนกันทุกแกน */
function previousOf(radar: RadarSource[], cur: RadarSource | null): RadarSource | null {
  if (!cur) return null;
  const next = radar.slice(radar.indexOf(cur) + 1).find(r => r.kind === cur.kind);
  return next && next.axes.length === cur.axes.length && next.axes.every((a, i) => a.label === cur.axes[i].label) ? next : null;
}

type Tab = "sheet" | "talent" | "eval" | "late" | ManageSection;
// แท็บแรกรวบรวมข้อมูลอย่างเดียว การกรอกทั้งหมดอยู่ในแท็บถัดไป
// แผนภูมิเรดาร์ใช้คะแนนรายด้านจากแท็บคะแนนประเมินประจำปี (ไม่มีการกรอกคะแนนทักษะแยก)
const TABS: [Tab, string][] = [
  ["sheet", "ประวัติรายบุคคล"], ["talent", "สรุปรายแผนก (ผู้บริหาร)"], ["eval", "คะแนนประเมินประจำปี"], ["late", "นาทีมาสาย"],
  ["committee", "คณะกรรมการ"], ["warning", "การตักเตือน"]
];

function EmployeePicker({ employees, value, onPick }: { employees: EmployeeOption[]; value: number | null; onPick: (id: number) => void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const current = employees.find(e => e.id === value);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  const s = q.trim().toLowerCase();
  const found = employees.filter(e => !s || [e.full_name, e.emp_code, e.position, e.department_name].some(t => t?.toLowerCase().includes(s)));
  const pick = (id: number) => { onPick(id); setOpen(false); setQ(""); };
  return (
    <div ref={ref} style={{ position: "relative", flex: "1 1 280px" }}>
      <input aria-label="ค้นหาพนักงาน" style={{ ...input, width: "100%" }} placeholder="ค้นหาชื่อ รหัส ตำแหน่ง หรือแผนก"
        value={open ? q : current?.full_name ?? ""} onFocus={() => setOpen(true)} onChange={e => { setQ(e.target.value); setOpen(true); }}
        onKeyDown={e => {
          if (e.key === "Enter" && s && found.length) { pick(found[0].id); e.currentTarget.blur(); }
          if (e.key === "Escape") { setOpen(false); e.currentTarget.blur(); }
        }} />
      {open && (
        <div style={{ position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 40, background: "#fff", border: "1px solid #cbd5e1",
          borderRadius: 10, boxShadow: "0 10px 30px rgba(15,35,90,.16)", maxHeight: 340, overflowY: "auto" }}>
          {found.map(e => (
            <button key={e.id} onClick={() => pick(e.id)} style={{ display: "block", width: "100%", textAlign: "left", border: "none", borderBottom: "1px solid #f1f5f9",
              background: e.id === value ? "#eef3ff" : "#fff", padding: "8px 12px", cursor: "pointer", fontFamily: "inherit" }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: "#1e293b" }}>{e.full_name}</span>
              {e.emp_status === "resigned" && <span style={{ fontSize: 11, color: "#b91c1c" }}> ลาออก</span>}
              <span style={{ display: "block", fontSize: 11.5, color: "#64748b" }}>{[e.emp_code, e.position, e.department_name].filter(Boolean).join(" · ")}</span>
            </button>
          ))}
          {found.length === 0 && <div style={{ padding: 14, fontSize: 13, color: "#64748b" }}>ไม่พบพนักงานที่ค้นหา</div>}
        </div>
      )}
    </div>
  );
}

export default function EmployeeHistoryPage() {
  const { user } = useAuth();
  const allowed = !!user && ["hr", "deputyHR", "admin"].includes(user.role);
  const [tab, setTab] = useState<Tab>("sheet");
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [empId, setEmpId] = useState<number | null>(null);
  const [year, setYear] = useState(currentYearBE());
  const [data, setData] = useState<History | null>(null);
  const [radarKey, setRadarKey] = useState("");
  const [error, setError] = useState("");
  const reqRef = useRef(0);
  const [dirty, setDirty] = useState(false);
  const grid = tab === "eval" || tab === "late" || tab === "talent";   // กรอกเป็นตารางหลายคน ไม่ต้องเลือกพนักงาน

  useEffect(() => {
    if (!allowed) return;
    api<{ employees: EmployeeOption[] }>("").then(d => setEmployees(d.employees)).catch(e => setError(errText(e)));
  }, [allowed]);

  const load = useCallback(async () => {
    const req = ++reqRef.current;
    if (empId === null) return;
    try {
      const d = await api<History>(`/${empId}`);
      if (req === reqRef.current) { setData(d); setError(""); }
    } catch (e) { if (req === reqRef.current) setError(errText(e)); }
  }, [empId]);
  // โหลดใหม่เมื่อกลับมาจากแท็บที่กรอกเป็นตารางด้วย
  useEffect(() => { if (!grid) void load(); }, [load, grid]);

  if (!allowed) return <PageLayout title="ประวัติพนักงาน"><div style={card}>เมนูนี้เปิดให้เฉพาะฝ่ายบุคคลและผู้ดูแลระบบ</div></PageLayout>;

  const radar = data ? data.radar.find(r => r.key === radarKey) ?? defaultSource(data.radar, year) : null;
  const thisYear = currentYearBE();
  const years = [...new Set([
    ...Array.from({ length: 6 }, (_, i) => thisYear - i), year,
    ...(data ? [...data.late.map(l => l.year_be), ...data.committees.map(c => c.year_be), ...data.training.map(t => yearBE(t.course_date) ?? thisYear)] : []),
  ])].sort((a, b) => b - a);

  const training = (data?.training ?? []).filter(t => yearBE(t.course_date) === year);
  const openTab = (t: Tab) => {
    if (t !== tab && (!dirty || window.confirm("มีข้อมูลที่ยังไม่ได้บันทึก ออกจากหน้านี้โดยไม่บันทึก?"))) { setTab(t); setError(""); }
  };

  const print = () => {
    const old = document.title;
    document.title = `ประวัติพนักงาน_${data?.employee.full_name ?? ""}_${year}`;   // ใช้เป็นชื่อไฟล์ตอนบันทึก PDF
    window.print();
    document.title = old;
  };

  return (
    <PageLayout title="ประวัติพนักงาน">
      <style>{SHEET_CSS}</style>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 16 }}>
        {TABS.map(([k, label]) => (
          <button key={k} aria-pressed={tab === k} onClick={() => openTab(k)} style={btn(tab === k ? "primary" : "ghost")}>{label}</button>
        ))}
      </div>

      {error && <div role="alert" style={{ background: "#fef2f2", color: "#b91c1c", border: "1px solid #fecaca", borderRadius: 8, padding: "10px 14px", fontSize: 13, marginBottom: 14 }}>{error}</div>}

      {tab === "talent" ? <TalentReportTab year={year} years={years} setYear={setYear} printedBy={user!.full_name} />
        : tab === "eval" ? <EvalEntryTab employees={employees} onDirty={setDirty} /> : tab === "late" ? <LateEntryTab employees={employees} onDirty={setDirty} /> : <>
        <div style={{ ...card, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 20 }}>
          <EmployeePicker employees={employees} value={empId} onPick={id => { if (id !== empId) { setEmpId(id); setData(null); setRadarKey(""); } }} />
          {tab !== "warning" && <select aria-label="ปี พ.ศ." value={year} onChange={e => { setYear(Number(e.target.value)); setRadarKey(""); }} style={input}>
            {years.map(y => <option key={y} value={y}>ปี {y}</option>)}
          </select>}
          {tab === "sheet" && data && data.radar.length > 1 && (
            <select aria-label="แหล่งคะแนนเรดาร์" value={radar?.key ?? ""} onChange={e => setRadarKey(e.target.value)} style={{ ...input, maxWidth: 260 }}>
              {!radar && <option value="">เลือกคะแนนเรดาร์</option>}
              {data.radar.map(r => <option key={r.key} value={r.key}>เรดาร์: {r.label}</option>)}
            </select>
          )}
          {tab === "sheet" && <button style={{ ...btn("primary"), opacity: data ? 1 : 0.5 }} disabled={!data} onClick={print}>พิมพ์ / บันทึก PDF</button>}
        </div>

        {empId === null ? (
          <div style={{ ...card, textAlign: "center", color: "#64748b", padding: "48px 20px", fontSize: 14 }}>{tab === "sheet" ? "เลือกพนักงานเพื่อดูประวัติสรุป 1 หน้า" : "เลือกพนักงานที่ต้องการกรอกข้อมูล"}</div>
        ) : !data ? (
          !error && <div style={{ textAlign: "center", color: "#64748b", padding: 48 }}>กำลังโหลด…</div>
        ) : tab !== "sheet" ? (
          <ManagePanel key={data.employee.id} section={tab} data={data} year={year} onChanged={load} />
        ) : <>
          <HistorySheet data={data} year={year} radar={radar} previous={previousOf(data.radar, radar)} printedBy={user.full_name} />
          {training.length > MAX_TRAIN && (
            <section style={{ ...card, maxWidth: 794, margin: "20px auto 0", boxSizing: "border-box" }}>
              <div style={{ fontWeight: 700, fontSize: 14, color: "#0a2463", marginBottom: 6 }}>การอบรมทั้งหมด ปี {year} ({training.length})</div>
              {training.map(t => (
                <div key={t.id} style={{ padding: "6px 0", borderBottom: "1px solid #f1f5f9", fontSize: 13, overflowWrap: "anywhere" }}>
                  {t.is_trainer && <b>[วิทยากร] </b>}{t.course}
                  <div style={{ color: "#64748b", fontSize: 12 }}>{formatThaiDate(t.course_date)}</div>
                </div>
              ))}
            </section>
          )}
        </>}
      </>}
    </PageLayout>
  );
}
