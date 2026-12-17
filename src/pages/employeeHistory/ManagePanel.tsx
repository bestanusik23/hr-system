import { useState, type ReactNode } from "react";
import { formatThaiDate } from "../../utils/date";
import { api, errText, type History } from "./historyApi";
import { btn, card, input } from "./styles";

const LEVELS = ["ตักเตือนด้วยวาจา", "ตักเตือนเป็นลายลักษณ์อักษร", "พักงาน"];

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section style={card}>
      <div style={{ fontWeight: 700, fontSize: 14, color: "#0a2463" }}>{title}</div>
      {hint && <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>{hint}</div>}
      <div style={{ marginTop: 12 }}>{children}</div>
    </section>
  );
}

function Row({ children, onDelete, label }: { children: ReactNode; onDelete?: () => void; label: string }) {
  return (
    <div style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "7px 0", borderBottom: "1px solid #f1f5f9", fontSize: 13 }}>
      <div style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>{children}</div>
      {onDelete && <button onClick={onDelete} aria-label={`ลบ ${label}`}
        style={{ background: "none", border: "none", color: "#b91c1c", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5 }}>ลบ</button>}
    </div>
  );
}

export type ManageSection = "committee" | "warning";

/** แบบกรอกข้อมูลของพนักงาน 1 คน แสดงทีละหัวข้อตามแท็บ */
export default function ManagePanel({ section, data, year, onChanged }: { section: ManageSection; data: History; year: number; onChanged: () => Promise<void> }) {
  const empId = data.employee.id;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [committee, setCommittee] = useState("");
  const [role, setRole] = useState("");
  const [warnDate, setWarnDate] = useState("");
  const [level, setLevel] = useState(LEVELS[0]);
  const [reason, setReason] = useState("");
  const run = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true); setError("");
    try { await fn(); after?.(); await onChanged(); }
    catch (e) { setError(errText(e)); }
    finally { setBusy(false); }
  };
  const del = (path: string, label: string) => {
    if (window.confirm(`ลบ "${label}" ออกจากประวัติ?`)) void run(() => api(path, "DELETE"));
  };
  return (
    <div style={{ maxWidth: 760 }}>
      {error && <div role="alert" style={{ background: "#fef2f2", color: "#b91c1c", border: "1px solid #fecaca", borderRadius: 8, padding: "9px 14px", fontSize: 13, marginBottom: 12 }}>{error}</div>}
        {section === "committee" && <Section title="คณะกรรมการประจำปี" hint={`รายการใหม่จะบันทึกเป็นปี ${year}`}>
          {data.committees.length === 0 && <div style={{ fontSize: 13, color: "#64748b" }}>ยังไม่มีรายการ</div>}
          {data.committees.map(c => (
            <Row key={c.id} label={c.committee} onDelete={() => del(`/committees?id=${c.id}`, c.committee)}>
              <b>{c.year_be}</b> {c.committee}{c.role && <span style={{ color: "#64748b" }}> · {c.role}</span>}
            </Row>
          ))}
          <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
            <input aria-label="ชื่อคณะกรรมการ" placeholder="ชื่อคณะกรรมการ" value={committee} onChange={e => setCommittee(e.target.value)} style={{ ...input, flex: "2 1 180px" }} />
            <input aria-label="ตำแหน่งในคณะกรรมการ" placeholder="เช่น ประธาน, เลขานุการ" value={role} onChange={e => setRole(e.target.value)} style={{ ...input, flex: "1 1 130px" }} />
            <button style={btn("primary")} disabled={busy || !committee.trim()}
              onClick={() => run(() => api("/committees", "POST", { employee_id: empId, year_be: year, committee, role }), () => { setCommittee(""); setRole(""); })}>เพิ่ม</button>
          </div>
        </Section>}

        {section === "warning" && <Section title="การได้รับการตักเตือน">
          {data.warnings.length === 0 && <div style={{ fontSize: 13, color: "#64748b" }}>ยังไม่มีรายการ</div>}
          {data.warnings.map(w => (
            <Row key={w.id} label={w.reason} onDelete={() => del(`/warnings?id=${w.id}`, `${w.level} ${formatThaiDate(w.warn_date)}`)}>
              <b>{formatThaiDate(w.warn_date)}</b> {w.level}<div style={{ color: "#475569" }}>{w.reason}</div>
            </Row>
          ))}
          <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
            <input aria-label="วันที่ตักเตือน" type="date" value={warnDate} onChange={e => setWarnDate(e.target.value)} style={{ ...input, flex: "1 1 130px" }} />
            <select aria-label="ระดับการตักเตือน" value={level} onChange={e => setLevel(e.target.value)} style={{ ...input, flex: "1 1 170px" }}>
              {LEVELS.map(l => <option key={l}>{l}</option>)}
            </select>
            <input aria-label="เรื่องที่ตักเตือน" placeholder="เรื่องที่ตักเตือน" value={reason} onChange={e => setReason(e.target.value)} style={{ ...input, flex: "1 1 100%" }} />
            <button style={btn("primary")} disabled={busy || !warnDate || !reason.trim()}
              onClick={() => run(() => api("/warnings", "POST", { employee_id: empId, warn_date: warnDate, level, reason }), () => { setWarnDate(""); setReason(""); })}>เพิ่ม</button>
          </div>
        </Section>}
    </div>
  );
}
