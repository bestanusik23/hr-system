import { useEffect, useState, type ReactNode } from "react";
import { formatThaiDate } from "../../utils/date";
import { api, errText, fmtNum, yearBE, type History } from "./historyApi";
import { btn, card, input } from "./styles";

const LEVELS = ["ตักเตือนด้วยวาจา", "ตักเตือนเป็นลายลักษณ์อักษร", "พักงาน"];
const DEFAULT_SKILLS = ["ความรู้ในงาน", "คุณภาพผลงาน", "การเรียนรู้และพัฒนา", "การทำงานเป็นทีม", "การแก้ปัญหา", "วินัยและความรับผิดชอบ"];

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

export default function ManagePanel({ data, year, onChanged }: { data: History; year: number; onChanged: () => Promise<void> }) {
  const empId = data.employee.id;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [committee, setCommittee] = useState("");
  const [role, setRole] = useState("");
  const [warnDate, setWarnDate] = useState("");
  const [level, setLevel] = useState(LEVELS[0]);
  const [reason, setReason] = useState("");
  const [skills, setSkills] = useState<{ skill: string; score: string }[]>([]);

  const saved = data.radar.find(r => r.kind === "manual" && r.year_be === year);
  // ใช้เนื้อหาเป็น key เพื่อไม่ให้ทับคะแนนที่กำลังกรอก เมื่อบันทึกส่วนอื่นแล้วข้อมูลถูกโหลดใหม่
  const savedKey = JSON.stringify(saved?.axes ?? []);
  useEffect(() => {
    const axes = JSON.parse(savedKey) as { label: string; value: number }[];
    setSkills(axes.length
      ? axes.map(a => ({ skill: a.label, score: String(a.value) }))
      : DEFAULT_SKILLS.map(skill => ({ skill, score: "" })));
  }, [year, savedKey]);

  const run = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true); setError("");
    try { await fn(); after?.(); await onChanged(); }
    catch (e) { setError(errText(e)); }
    finally { setBusy(false); }
  };
  const del = (path: string, label: string) => {
    if (window.confirm(`ลบ "${label}" ออกจากประวัติ?`)) void run(() => api(path, "DELETE"));
  };
  const saveSkills = () => {
    if (skills.some(s => !s.skill.trim() || s.score.trim() === "")) { setError("กรอกชื่อทักษะและคะแนน 0–5 ให้ครบทุกข้อ"); return; }
    void run(() => api("/skills", "PUT", { employee_id: empId, year_be: year, skills: skills.map(s => ({ skill: s.skill, score: Number(s.score) })) }));
  };
  const training = data.training.filter(t => yearBE(t.course_date) === year);

  return (
    <div style={{ marginTop: 28 }}>
      <h2 style={{ fontSize: 16, color: "#0a2463", margin: "0 0 12px" }}>จัดการข้อมูลประวัติ</h2>
      {error && <div role="alert" style={{ background: "#fef2f2", color: "#b91c1c", border: "1px solid #fecaca", borderRadius: 8, padding: "9px 14px", fontSize: 13, marginBottom: 12 }}>{error}</div>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 380px), 1fr))", gap: 16, alignItems: "start" }}>

        <Section title={`คะแนนทักษะ ปี ${year}`} hint="ใช้วาดแผนภูมิเรดาร์ เต็ม 5 คะแนน เมื่อยังไม่มีผลประเมินประจำปีในระบบ">
          {skills.map((s, i) => (
            <div key={i} style={{ display: "flex", gap: 8, marginBottom: 7 }}>
              <input aria-label={`ชื่อทักษะข้อ ${i + 1}`} value={s.skill} style={{ ...input, flex: 1, minWidth: 0 }}
                onChange={e => setSkills(p => p.map((x, k) => k === i ? { ...x, skill: e.target.value } : x))} />
              <input aria-label={`คะแนน ${s.skill}`} type="number" min={0} max={5} step={0.5} value={s.score} placeholder="0–5" style={{ ...input, width: 74 }}
                onChange={e => setSkills(p => p.map((x, k) => k === i ? { ...x, score: e.target.value } : x))} />
              <button aria-label={`ตัดทักษะ ${s.skill}`} disabled={skills.length <= 3} onClick={() => setSkills(p => p.filter((_, k) => k !== i))}
                style={{ ...btn("ghost"), padding: "0 10px", opacity: skills.length <= 3 ? 0.4 : 1 }}>✕</button>
            </div>
          ))}
          <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
            <button style={btn("primary")} disabled={busy} onClick={saveSkills}>บันทึกคะแนนทักษะ</button>
            <button style={btn("ghost")} disabled={skills.length >= 10} onClick={() => setSkills(p => [...p, { skill: "", score: "" }])}>เพิ่มทักษะ</button>
            {saved && <button style={{ ...btn("ghost"), color: "#b91c1c" }} disabled={busy}
              onClick={() => { if (window.confirm(`ลบคะแนนทักษะทั้งหมดของปี ${year}?`)) void run(() => api("/skills", "PUT", { employee_id: empId, year_be: year, skills: [] })); }}>ลบคะแนนปีนี้</button>}
          </div>
        </Section>

        <Section title="คณะกรรมการประจำปี" hint={`รายการใหม่จะบันทึกเป็นปี ${year}`}>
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
        </Section>

        <Section title="การได้รับการตักเตือน">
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
        </Section>

        <Section title={`การอบรมทั้งหมด ปี ${year} (${training.length})`} hint="ดึงจากระบบฝึกอบรมเฉพาะหลักสูตรที่เช็คชื่อแล้ว ชั่วโมงคิดจากเวลาเริ่มถึงเวลาเลิก">
          {training.length === 0 && <div style={{ fontSize: 13, color: "#64748b" }}>ไม่มีการอบรมในปีนี้</div>}
          <div style={{ maxHeight: 260, overflowY: "auto" }}>
            {training.map(t => (
              <Row key={t.id} label={t.course}>
                {t.is_trainer && <b>[วิทยากร] </b>}{t.course}
                <div style={{ color: "#64748b", fontSize: 12 }}>{formatThaiDate(t.course_date)} · {t.hours === null ? "ไม่ได้ระบุเวลา" : `${fmtNum(t.hours)} ชม.`}</div>
              </Row>
            ))}
          </div>
        </Section>
      </div>
    </div>
  );
}
