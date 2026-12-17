import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, errText, currentYearBE, type EmployeeOption } from "./historyApi";
import { btn, card, input } from "./styles";

interface Category { name: string; label: string; weight: number; raw_max: number; raters: string[]; }
interface Form { level_group: string; categories: Category[]; }
interface SavedRow { employee_id: number; level_group: string; total: number; grade: string; scores: { name: string; raters: number[] }[]; }
type Draft = string[];   // คะแนนดิบทุกช่อง เรียงตามด้านและผู้ประเมิน

// แบบประเมินรุ่นที่ใช้บนกระดาษ: ระดับ 1 / ระดับ 2-3 / ระดับ 4 (ค่า level_group ในระบบคือ "1-2" / "3" / "4")
const GROUP_LABEL: Record<string, string> = { "1-2": "แบบระดับ 1 พนักงานปฏิบัติงาน", "3": "แบบระดับ 2-3 หัวหน้างาน", "4": "แบบระดับ 4 ผู้บริหาร" };
const groupOf = (level: number | null) => level === null ? null : level === 1 ? "1-2" : level <= 3 ? "3" : "4";
// สูตรเดียวกับเซิร์ฟเวอร์ (แสดงผลเท่านั้น เซิร์ฟเวอร์คิดซ้ำตอนบันทึก)
const truncate2 = (n: number) => Math.floor(n * 100 + 1e-6) / 100;
const gradeOf = (n: number) => { const t = Math.floor(n + 1e-9); return t >= 20 ? "A" : t >= 18 ? "B+" : t >= 16 ? "B" : t >= 14 ? "C+" : t >= 12 ? "C" : "D"; };
const decimal = (s: string) => s.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1");
const fmt = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 2 });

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
  // ช่องกรอกทั้งหมด: ด้านละ 1 ช่องต่อผู้ประเมิน
  const cells = useMemo(() => cats.flatMap((c, ci) => c.raters.map((r, k) => ({ ci, k, rater: r }))), [cats]);
  const blank = useMemo(() => cells.map(() => ""), [cells]);
  const saved = useMemo(() => Object.fromEntries(rows.filter(r => r.level_group === group).map(r =>
    [r.employee_id, cells.map(x => { const v = r.scores.find(s => s.name === cats[x.ci].name)?.raters[x.k]; return v === undefined ? "" : String(v); })],
  )), [rows, group, cells, cats]);

  // คนที่กรอกปีนี้แล้วยึดแบบที่กรอกไว้ ที่เหลือใช้ระดับปัจจุบัน ; คนที่ยังไม่มีระดับแสดงทุกแบบ ให้ HR เลือกเอง
  const staff = useMemo(() => {
    const entered = new Map(rows.map(r => [r.employee_id, r.level_group]));
    return employees.filter(e => {
      const g = entered.get(e.id);
      if (g) return g === group;
      return e.emp_status !== "resigned" && e.emp_status !== "probation" && (e.job_level === null || groupOf(e.job_level) === group);
    }).sort((a, b) => Number(a.job_level === null) - Number(b.job_level === null));
  }, [employees, rows, group]);

  const valueOf = (id: number) => drafts[id] ?? saved[id] ?? blank;
  const changed = Object.keys(drafts).map(Number).filter(id => (drafts[id] ?? blank).join("|") !== (saved[id] ?? blank).join("|"));
  const dirty = changed.length > 0;
  useEffect(() => { onDirty(dirty); return () => onDirty(false); }, [dirty, onDirty]);

  const check = (d: Draft) => {
    const filled = d.filter(v => v !== "").length;
    const overAt = d.map((v, i) => v !== "" && !(Number(v) <= cats[cells[i].ci].raw_max));
    const total = truncate2(cats.reduce((sum, c, ci) => {
      const vals = cells.map((x, i) => x.ci === ci ? Number(d[i]) || 0 : null).filter((v): v is number => v !== null);
      return sum + (vals.reduce((a, b) => a + b, 0) / vals.length) * c.weight / 100;
    }, 0));
    return { empty: filled === 0, complete: cells.length > 0 && filled === cells.length, overAt, over: overAt.some(Boolean), total };
  };
  const edit = (id: number, i: number, v: string) => {
    setMsg(null);
    setDrafts(p => { const cur = [...(p[id] ?? saved[id] ?? blank)]; cur[i] = decimal(v); return { ...p, [id]: cur }; });
  };
  const switchOk = () => !dirty || window.confirm(`มี ${changed.length} คนที่ยังไม่ได้บันทึก เปลี่ยนโดยไม่บันทึก?`);

  const s = q.trim().toLowerCase();
  const shown = staff.filter(e => (!s || [e.full_name, e.emp_code, e.position, e.department_name].some(t => t?.toLowerCase().includes(s)))
    && (!onlyEmpty || !saved[e.id]));
  const done = staff.filter(e => saved[e.id]).length;

  const save = async () => {
    const bad = changed.map(id => ({ id, c: check(valueOf(id)) })).find(x => !x.c.empty && (!x.c.complete || x.c.over));
    if (bad) {
      const name = employees.find(e => e.id === bad.id)?.full_name;
      setMsg({ ok: false, text: `${name}: ${bad.c.over ? "มีคะแนนเกินคะแนนเต็มของด้านนั้น" : "กรอกคะแนนไม่ครบทุกช่อง"}` });
      return;
    }
    const removed = changed.filter(id => check(valueOf(id)).empty);
    if (removed.length && !window.confirm(`ลบคะแนนปี ${year} ของ ${removed.length} คนที่เว้นว่างไว้?`)) return;
    setBusy(true); setMsg(null);
    try {
      await api("/evals", "PUT", { year, level_group: group, rows: changed.map(id => {
        const d = valueOf(id);
        return check(d).empty ? { employee_id: id, scores: null }
          : { employee_id: id, scores: cats.map((_, ci) => cells.flatMap((x, i) => x.ci === ci ? [Number(d[i])] : [])) };
      }) });
      const n = changed.length;
      await load();
      setMsg({ ok: true, text: `บันทึกแล้ว ${n} คน` });
    } catch (e) { setMsg({ ok: false, text: errText(e) }); }
    finally { setBusy(false); }
  };

  const th = { padding: "5px 6px", fontWeight: 600, borderBottom: "1px solid #e2e8f0", verticalAlign: "bottom", fontSize: 12 } as const;
  const cell = { ...input, width: 62, textAlign: "right", padding: "5px 7px" } as const;
  const sep = (ci: number, k: number) => k === 0 && ci > 0 ? "2px solid #e2e8f0" : undefined;

  return (
    <div style={card}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <select aria-label="ปี พ.ศ." value={year} disabled={busy} style={input} onChange={e => { if (switchOk()) { setMsg(null); setYear(Number(e.target.value)); } }}>
          {Array.from({ length: 6 }, (_, i) => currentYearBE() - i).map(y => <option key={y} value={y}>ปี {y}</option>)}
        </select>
        <select aria-label="แบบประเมิน" value={group} disabled={busy} style={input} onChange={e => { if (switchOk()) { setMsg(null); setDrafts({}); setGroup(e.target.value); } }}>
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
      <div style={{ fontSize: 12, color: "#64748b", margin: "8px 0 12px", lineHeight: 1.6 }}>
        กรอก "รวมคะแนน" ของแต่ละด้านตามใบประเมิน FM-HR-01-28 (แยกช่องตามผู้ประเมิน) ระบบคิด คะแนนดิบ × น้ำหนัก ÷ 100 รวมเต็ม 20 และตัดเกรด
        (20 = A, 18-19 = B+, 16-17 = B, 14-15 = C+, 12-13 = C, ต่ำกว่า 12 = D)
        {!loading && staff.length > 0 && <b style={{ color: "#334155" }}> · กรอกแล้ว {done} จาก {staff.length} คน</b>}
      </div>
      {msg && <div role="status" style={{ borderRadius: 8, padding: "9px 14px", fontSize: 13, marginBottom: 12, overflowWrap: "anywhere",
        background: msg.ok ? "#f0fdf4" : "#fef2f2", color: msg.ok ? "#166534" : "#b91c1c" }}>{msg.text}</div>}
      {loading ? <div style={{ padding: 24, textAlign: "center", color: "#64748b" }}>กำลังโหลด…</div> : cats.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ color: "#64748b" }}>
                <th rowSpan={2} style={{ ...th, textAlign: "left" }}>พนักงาน</th>
                {cats.map((c, ci) => (
                  <th key={c.name} colSpan={c.raters.length} title={c.name} style={{ ...th, textAlign: "center", borderBottom: "none", borderLeft: sep(ci, 0) }}>
                    {c.label}<div style={{ color: "#0038C6", fontWeight: 500 }}>เต็ม {c.raw_max} · น้ำหนัก {c.weight}</div>
                  </th>
                ))}
                <th rowSpan={2} style={{ ...th, textAlign: "right", borderLeft: "2px solid #e2e8f0" }}>คะแนนรวม<div style={{ color: "#0038C6", fontWeight: 500 }}>เต็ม 20</div></th>
                <th rowSpan={2} style={{ ...th, textAlign: "center" }}>เกรด</th>
              </tr>
              <tr style={{ color: "#64748b" }}>
                {cells.map((x, i) => <th key={i} style={{ ...th, fontWeight: 500, fontSize: 11, textAlign: "right", borderLeft: sep(x.ci, x.k) }}>{x.rater}</th>)}
              </tr>
            </thead>
            <tbody>{shown.map(e => {
              const d = valueOf(e.id), c = check(d), isChanged = changed.includes(e.id);
              return (
                <tr key={e.id} style={{ borderBottom: "1px solid #f1f5f9", background: isChanged ? "#f5f8ff" : undefined }}>
                  <td style={{ padding: "5px 6px", minWidth: 160 }}>
                    {e.full_name}
                    <div style={{ fontSize: 11.5, color: "#64748b" }}>
                      {[e.emp_code, e.position].filter(Boolean).join(" · ")}
                      {e.job_level === null && e.emp_status !== "resigned" && <span style={{ color: "#b45309" }}> · ยังไม่มีระดับในระบบ</span>}
                    </div>
                  </td>
                  {cells.map((x, i) => (
                    <td key={i} style={{ padding: "5px 6px", textAlign: "right", borderLeft: sep(x.ci, x.k) }}>
                      <input aria-label={`${cats[x.ci].label} (${x.rater}) ของ ${e.full_name}`} aria-invalid={c.overAt[i]} inputMode="decimal" value={d[i]}
                        onChange={ev => edit(e.id, i, ev.target.value)}
                        style={{ ...cell, borderColor: c.overAt[i] ? "#b91c1c" : "#cbd5e1", color: c.overAt[i] ? "#b91c1c" : "#1e293b" }} />
                    </td>
                  ))}
                  <td style={{ padding: "5px 6px", textAlign: "right", fontWeight: 700, color: "#0a2463", borderLeft: "2px solid #e2e8f0" }}>{c.complete && !c.over ? fmt(c.total) : "—"}</td>
                  <td style={{ padding: "5px 6px", textAlign: "center", fontWeight: 700, color: "#0a2463" }}>{c.complete && !c.over ? gradeOf(c.total) : "—"}</td>
                </tr>);
            })}</tbody>
          </table>
          {shown.length === 0 && <div style={{ padding: 20, textAlign: "center", color: "#64748b", fontSize: 13 }}>{onlyEmpty && !s ? "กรอกครบทุกคนแล้ว" : "ไม่พบพนักงานที่ค้นหา"}</div>}
        </div>
      )}
    </div>
  );
}
