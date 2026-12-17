import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toGregorian } from "../../utils/date";
import { api, errText, currentYearBE, MONTHS, type EmployeeOption } from "./historyApi";
import { readLateFile } from "./lateImport";
import { btn, card, input } from "./styles";

type Values = Record<number, string>;

export default function LateEntryTab({ employees, onDirty }: { employees: EmployeeOption[]; onDirty: (dirty: boolean) => void }) {
  const [year, setYear] = useState(currentYearBE());
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [saved, setSaved] = useState<Values>({});
  const [values, setValues] = useState<Values>({});
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const reqRef = useRef(0);

  const load = useCallback(async () => {
    const req = ++reqRef.current;
    setLoading(true); setFailed(false); setSaved({}); setValues({});
    try {
      const d = await api<{ rows: { employee_id: number; minutes: number }[] }>(`/late?year=${year}&month=${month}`);
      if (req !== reqRef.current) return;
      const v = Object.fromEntries(d.rows.map(r => [r.employee_id, String(r.minutes)]));
      setSaved(v); setValues(v);
    } catch (e) { if (req === reqRef.current) { setFailed(true); setMsg({ ok: false, text: errText(e) }); } }
    finally { if (req === reqRef.current) setLoading(false); }
  }, [year, month]);
  useEffect(() => { void load(); }, [load]);

  // คนที่ลาออกก่อนเดือนที่เลือกไม่ต้องกรอก
  const staff = useMemo(() => {
    const first = new Date(year - 543, month - 1, 1);
    return employees.filter(e => e.emp_status !== "resigned" || (e.resign_date && toGregorian(e.resign_date) >= first) || saved[e.id] !== undefined);
  }, [employees, year, month, saved]);
  const s = q.trim().toLowerCase();
  const shown = staff.filter(e => !s || [e.full_name, e.emp_code, e.department_name].some(t => t?.toLowerCase().includes(s)));

  const changed = [...new Set([...Object.keys(values), ...Object.keys(saved)])].map(Number).filter(id => (values[id] ?? "") !== (saved[id] ?? ""));
  const dirty = changed.length > 0;
  useEffect(() => { onDirty(dirty); return () => onDirty(false); }, [dirty, onDirty]);
  const leaveOk = () => changed.length === 0 || window.confirm(`มี ${changed.length} รายการที่ยังไม่ได้บันทึก เปลี่ยนเดือนโดยไม่บันทึก?`);

  const save = async () => {
    const rows = changed.map(id => ({ employee_id: id, minutes: (values[id] ?? "") === "" ? null : Number(values[id]) }));
    setBusy(true); setMsg(null);
    try {
      await api("/late", "PUT", { year, month, rows });
      setSaved({ ...values });
      setMsg({ ok: true, text: `บันทึกแล้ว ${rows.length} คน` });
    } catch (e) { setMsg({ ok: false, text: errText(e) }); }
    finally { setBusy(false); }
  };

  const importFile = async (file: File) => {
    setMsg(null);
    try {
      const r = await readLateFile(file, staff);
      setValues(p => ({ ...p, ...Object.fromEntries([...r.minutes].map(([id, n]) => [id, String(n)])) }));
      const notes = [
        `อ่านคอลัมน์ "${r.column}" ได้ ${r.minutes.size} คน ตรวจแล้วกดบันทึก`,
        r.unmatched.length ? `รหัสที่ไม่อยู่ในรายชื่อเดือนนี้: ${r.unmatched.join(", ")}` : "",
        r.unreadable.length ? `อ่านนาทีไม่ได้: ${r.unreadable.join(", ")}` : "",
      ].filter(Boolean);
      setMsg({ ok: !r.unmatched.length && !r.unreadable.length, text: notes.join(" · ") });
    } catch (e) { setMsg({ ok: false, text: errText(e) }); }
  };

  return (
    <div style={card}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <select aria-label="เดือน" value={month} disabled={busy} style={input} onChange={e => { if (leaveOk()) { setMsg(null); setMonth(Number(e.target.value)); } }}>
          {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <select aria-label="ปี พ.ศ." value={year} disabled={busy} style={input} onChange={e => { if (leaveOk()) { setMsg(null); setYear(Number(e.target.value)); } }}>
          {Array.from({ length: 6 }, (_, i) => currentYearBE() - i).map(y => <option key={y}>{y}</option>)}
        </select>
        <input aria-label="ค้นหาพนักงาน" placeholder="ค้นหาชื่อ รหัส หรือแผนก" value={q} onChange={e => setQ(e.target.value)} style={{ ...input, flex: "1 1 200px" }} />
        <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" hidden
          onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void importFile(f); }} />
        <button style={btn("ghost")} disabled={loading || failed} onClick={() => fileRef.current?.click()}>นำเข้าจาก Excel</button>
        <button style={{ ...btn("primary"), opacity: changed.length && !busy ? 1 : 0.5 }} disabled={!changed.length || busy} onClick={save}>
          {busy ? "กำลังบันทึก…" : `บันทึก${changed.length ? ` (${changed.length})` : ""}`}
        </button>
      </div>
      <div style={{ fontSize: 12, color: "#64748b", margin: "8px 0 12px" }}>
        ใส่ 0 เมื่อไม่มาสาย เว้นว่างเมื่อยังไม่มีข้อมูล ไฟล์ Excel ต้องมีหัวคอลัมน์ "รหัสพนักงาน" และ "นาทีมาสาย"
      </div>
      {msg && <div role="status" style={{ borderRadius: 8, padding: "9px 14px", fontSize: 13, marginBottom: 12, overflowWrap: "anywhere",
        background: msg.ok ? "#f0fdf4" : "#fef2f2", color: msg.ok ? "#166534" : "#b91c1c" }}>{msg.text}</div>}
      {loading ? <div style={{ padding: 24, textAlign: "center", color: "#64748b" }}>กำลังโหลด…</div> : !failed && (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr style={{ textAlign: "left", color: "#64748b", fontSize: 12 }}>
              {["รหัส", "ชื่อ-นามสกุล", "แผนก", "มาสาย (นาที)"].map(h => <th key={h} style={{ padding: "6px 8px", fontWeight: 600, borderBottom: "1px solid #e2e8f0" }}>{h}</th>)}
            </tr></thead>
            <tbody>{shown.map(e => (
              <tr key={e.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                <td style={{ padding: "4px 8px", color: "#64748b" }}>{e.emp_code ?? "—"}</td>
                <td style={{ padding: "4px 8px" }}>{e.full_name}</td>
                <td style={{ padding: "4px 8px", color: "#64748b" }}>{e.department_name ?? "—"}</td>
                <td style={{ padding: "4px 8px", width: 130 }}>
                  <input aria-label={`นาทีมาสายของ ${e.full_name}`} inputMode="numeric" value={values[e.id] ?? ""}
                    onChange={ev => setValues(p => ({ ...p, [e.id]: ev.target.value.replace(/\D/g, "") }))}
                    style={{ ...input, width: 100, textAlign: "right", padding: "5px 8px", borderColor: changed.includes(e.id) ? "#0038C6" : "#cbd5e1" }} />
                </td>
              </tr>))}
            </tbody>
          </table>
          {shown.length === 0 && <div style={{ padding: 20, textAlign: "center", color: "#64748b", fontSize: 13 }}>ไม่พบพนักงานที่ค้นหา</div>}
        </div>
      )}
    </div>
  );
}
