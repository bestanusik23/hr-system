import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, errText, currentYearBE, type EmployeeOption } from "./historyApi";
import { btn, card, input } from "./styles";

interface Form { level_group: string; categories: { name: string; max: number }[]; }
interface SavedRow { employee_id: number; level_group: string; total: number; grade: string; scores: { name: string; score: number; max: number }[]; }
interface Draft { scores: string[]; total: string; }

const GROUP_LABEL: Record<string, string> = { "1-2": "ระดับ 1-2 พนักงานและวิชาชีพ", "3": "ระดับ 3 หัวหน้าแผนก", "4": "ระดับ 4 บริหาร" };
const groupOf = (level: number | null) => level === null ? null : level <= 2 ? "1-2" : String(level);
// เกณฑ์เดียวกับเซิร์ฟเวอร์: ตัดทศนิยม 2 ตำแหน่ง ไม่ปัดขึ้น แล้วตัดเกรด (แสดงผลเท่านั้น เซิร์ฟเวอร์คิดซ้ำตอนบันทึก)
const truncate2 = (n: number) => Math.floor(n * 100 + 1e-6) / 100;
const gradeOf = (n: number) => n >= 90 ? "A" : n >= 85 ? "B+" : n >= 80 ? "B" : n >= 70 ? "C+" : n >= 60 ? "C" : "F";
const decimal = (s: string) => s.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1");
const same = (a: Draft, b: Draft) => a.total === b.total && a.scores.join("|") === b.scores.join("|");

export default function EvalEntryTab({ employees, onDirty }: { employees: EmployeeOption[]; onDirty: (dirty: boolean) => void }) {
  const [year, setYear] = useState(currentYearBE());
  const [group, setGroup] = useState("1-2");
  const [forms, setForms] = useState<Form[]>([]);
  const [rows, setRows] = useState<SavedRow[]>([]);
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [q, setQ] = useState("");
  const [onlyEmpty, setOnlyEmpty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const reqRef = useRef(0);

  const load = useCallback(async () => {
    const req = ++reqRef.current;
    setLoading(true); setForms([]); setRows([]); setDrafts({});
    try {
      const d = await api<{ forms: Form[]; rows: SavedRow[] }>(`/evals?year=${year}`);
      if (req === reqRef.current) { setForms(d.forms); setRows(d.rows); }
    } catch (e) { if (req === reqRef.current) setMsg({ ok: false, text: errText(e) }); }
    finally { if (req === reqRef.current) setLoading(false); }
  }, [year]);
  useEffect(() => { void load(); }, [load]);

  const cats = useMemo(() => forms.find(f => f.level_group === group)?.categories ?? [], [forms, group]);
  const saved = useMemo(() => Object.fromEntries(rows.filter(r => r.level_group === group).map(r => {
    const scores = cats.map(c => { const s = r.scores.find(x => x.name === c.name); return s ? String(s.score) : ""; });
    const sum = truncate2(r.scores.reduce((a, s) => a + s.score, 0));
    return [r.employee_id, { scores, total: r.total === sum ? "" : String(r.total) } as Draft];
  })), [rows, group, cats]);

  // คนที่กรอกปีนี้แล้วยึดระดับที่กรอกไว้ ที่เหลือใช้ระดับปัจจุบัน ; คนที่ยังไม่มีระดับแสดงทุกระดับ ให้ HR เลือกแบบฟอร์มเอง
  const staff = useMemo(() => {
    const entered = new Map(rows.map(r => [r.employee_id, r.level_group]));
    return employees.filter(e => {
      const g = entered.get(e.id);
      if (g) return g === group;
      return e.emp_status !== "resigned" && e.emp_status !== "probation" && (e.job_level === null || groupOf(e.job_level) === group);
    }).sort((a, b) => Number(a.job_level === null) - Number(b.job_level === null));
  }, [employees, rows, group]);

  const blank: Draft = { scores: cats.map(() => ""), total: "" };
  const valueOf = (id: number) => drafts[id] ?? saved[id] ?? blank;
  const changed = Object.keys(drafts).map(Number).filter(id => !same(drafts[id], saved[id] ?? blank));
  const dirty = changed.length > 0;
  useEffect(() => { onDirty(dirty); return () => onDirty(false); }, [dirty, onDirty]);

  const check = (d: Draft) => {
    const filled = d.scores.filter(s => s !== "").length;
    const over = d.scores.some((s, i) => s !== "" && !(Number(s) <= cats[i].max));
    const sum = truncate2(d.scores.reduce((a, s) => a + (Number(s) || 0), 0));
    const total = d.total === "" ? sum : Number(d.total);
    const complete = cats.length > 0 && filled === cats.length;
    return { empty: filled === 0 && d.total === "", complete, over, sum, total, totalBad: complete && !(Math.abs(total - sum) <= 0.05 + 1e-9 && total <= 100) };
  };
  const edit = (id: number, fn: (d: Draft) => Draft) => { setMsg(null); setDrafts(p => ({ ...p, [id]: fn(p[id] ?? saved[id] ?? blank) })); };
  const switchOk = () => !dirty || window.confirm(`มี ${changed.length} คนที่ยังไม่ได้บันทึก เปลี่ยนโดยไม่บันทึก?`);

  const s = q.trim().toLowerCase();
  const shown = staff.filter(e => (!s || [e.full_name, e.emp_code, e.position, e.department_name].some(t => t?.toLowerCase().includes(s)))
    && (!onlyEmpty || !saved[e.id]));
  const done = staff.filter(e => saved[e.id]).length;

  const save = async () => {
    const bad = changed.map(id => ({ id, c: check(valueOf(id)) })).find(x => !x.c.empty && (!x.c.complete || x.c.over || x.c.totalBad));
    if (bad) {
      const name = employees.find(e => e.id === bad.id)?.full_name;
      setMsg({ ok: false, text: `${name}: ${bad.c.over ? "มีคะแนนเกินคะแนนเต็ม" : !bad.c.complete ? "กรอกคะแนนไม่ครบทุกด้าน" : `คะแนนรวม ${bad.c.total} ไม่ตรงกับผลรวมรายด้าน ${bad.c.sum}`}` });
      return;
    }
    const removed = changed.filter(id => check(valueOf(id)).empty);
    if (removed.length && !window.confirm(`ลบคะแนนปี ${year} ของ ${removed.length} คนที่เว้นว่างไว้?`)) return;
    setBusy(true); setMsg(null);
    try {
      await api("/evals", "PUT", { year, level_group: group, rows: changed.map(id => {
        const d = valueOf(id);
        return check(d).empty ? { employee_id: id, scores: null } : { employee_id: id, scores: d.scores.map(Number), total: d.total === "" ? null : Number(d.total) };
      }) });
      const n = changed.length;
      await load();
      setMsg({ ok: true, text: `บันทึกแล้ว ${n} คน` });
    } catch (e) { setMsg({ ok: false, text: errText(e) }); }
    finally { setBusy(false); }
  };

  const th = { padding: "6px 8px", fontWeight: 600, borderBottom: "1px solid #e2e8f0", verticalAlign: "bottom" } as const;
  const cell = { ...input, width: 72, textAlign: "right", padding: "5px 8px" } as const;

  return (
    <div style={card}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <select aria-label="ปี พ.ศ." value={year} disabled={busy} style={input} onChange={e => { if (switchOk()) { setMsg(null); setYear(Number(e.target.value)); } }}>
          {Array.from({ length: 6 }, (_, i) => currentYearBE() - i).map(y => <option key={y} value={y}>ปี {y}</option>)}
        </select>
        <select aria-label="ระดับพนักงาน" value={group} disabled={busy} style={input} onChange={e => { if (switchOk()) { setMsg(null); setDrafts({}); setGroup(e.target.value); } }}>
          {Object.entries(GROUP_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <input aria-label="ค้นหาในตาราง" placeholder="ค้นหาชื่อ รหัส ตำแหน่ง หรือแผนก" value={q} onChange={e => setQ(e.target.value)} style={{ ...input, flex: "1 1 200px" }} />
        <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13, color: "#334155" }}>
          <input type="checkbox" checked={onlyEmpty} onChange={e => setOnlyEmpty(e.target.checked)} />เฉพาะที่ยังไม่กรอก
        </label>
        <button style={{ ...btn("primary"), opacity: dirty && !busy ? 1 : 0.5 }} disabled={!dirty || busy} onClick={save}>
          {busy ? "กำลังบันทึก…" : `บันทึก${dirty ? ` (${changed.length})` : ""}`}
        </button>
      </div>
      <div style={{ fontSize: 12, color: "#64748b", margin: "8px 0 12px" }}>
        กรอกคะแนนแต่ละด้านจากใบประเมิน FM-HR-01-28 ระบบรวมคะแนนและตัดเกรดให้ แก้ช่องคะแนนรวมเฉพาะเมื่อใบประเมินต่างไปเล็กน้อยจากการปัดเศษ
        {!loading && staff.length > 0 && <b style={{ color: "#334155" }}> · กรอกแล้ว {done} จาก {staff.length} คน</b>}
      </div>
      {msg && <div role="status" style={{ borderRadius: 8, padding: "9px 14px", fontSize: 13, marginBottom: 12, overflowWrap: "anywhere",
        background: msg.ok ? "#f0fdf4" : "#fef2f2", color: msg.ok ? "#166534" : "#b91c1c" }}>{msg.text}</div>}
      {loading ? <div style={{ padding: 24, textAlign: "center", color: "#64748b" }}>กำลังโหลด…</div> : cats.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr style={{ textAlign: "left", color: "#64748b", fontSize: 12 }}>
              <th style={th}>พนักงาน</th>
              {cats.map(c => <th key={c.name} style={{ ...th, width: 100, textAlign: "right" }}>{c.name}<div style={{ color: "#0038C6" }}>เต็ม {c.max}</div></th>)}
              <th style={{ ...th, width: 90, textAlign: "right" }}>คะแนนรวม<div style={{ color: "#0038C6" }}>เต็ม 100</div></th>
              <th style={{ ...th, width: 50, textAlign: "center" }}>เกรด</th>
            </tr></thead>
            <tbody>{shown.map(e => {
              const d = valueOf(e.id), c = check(d), isChanged = changed.includes(e.id);
              return (
                <tr key={e.id} style={{ borderBottom: "1px solid #f1f5f9", background: isChanged ? "#f5f8ff" : undefined }}>
                  <td style={{ padding: "5px 8px", minWidth: 170 }}>
                    {e.full_name}
                    <div style={{ fontSize: 11.5, color: "#64748b" }}>
                      {[e.emp_code, e.position].filter(Boolean).join(" · ")}
                      {e.job_level === null && e.emp_status !== "resigned" && <span style={{ color: "#b45309" }}> · ยังไม่มีระดับในระบบ</span>}
                    </div>
                  </td>
                  {cats.map((cat, i) => {
                    const v = d.scores[i], over = v !== "" && !(Number(v) <= cat.max);
                    return <td key={cat.name} style={{ padding: "5px 8px", textAlign: "right" }}>
                      <input aria-label={`${cat.name} ของ ${e.full_name}`} aria-invalid={over} inputMode="decimal" value={v}
                        onChange={ev => edit(e.id, x => ({ total: "", scores: x.scores.map((y, k) => k === i ? decimal(ev.target.value) : y) }))}
                        style={{ ...cell, borderColor: over ? "#b91c1c" : "#cbd5e1", color: over ? "#b91c1c" : "#1e293b" }} />
                    </td>;
                  })}
                  <td style={{ padding: "5px 8px", textAlign: "right" }}>
                    <input aria-label={`คะแนนรวมของ ${e.full_name}`} aria-invalid={c.totalBad} inputMode="decimal" disabled={!c.complete}
                      value={d.total !== "" ? d.total : c.complete ? String(c.sum) : ""}
                      onChange={ev => edit(e.id, x => ({ ...x, total: decimal(ev.target.value) }))}
                      style={{ ...cell, fontWeight: 700, borderColor: c.totalBad ? "#b91c1c" : "#cbd5e1", color: c.totalBad ? "#b91c1c" : "#0a2463", background: c.complete ? "#fff" : "#f8fafc" }} />
                  </td>
                  <td style={{ padding: "5px 8px", textAlign: "center", fontWeight: 700, color: "#0a2463" }}>{c.complete && !c.over && !c.totalBad ? gradeOf(truncate2(c.total)) : "—"}</td>
                </tr>);
            })}</tbody>
          </table>
          {shown.length === 0 && <div style={{ padding: 20, textAlign: "center", color: "#64748b", fontSize: 13 }}>{onlyEmpty && !s ? "กรอกครบทุกคนแล้ว" : "ไม่พบพนักงานที่ค้นหา"}</div>}
        </div>
      )}
    </div>
  );
}
