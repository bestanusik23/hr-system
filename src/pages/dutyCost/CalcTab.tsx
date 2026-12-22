import { useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { basisOf, computeLabor, parseSalary, type DutyOrder, type SalaryFile } from "./dutyCalc";
import { baht, btn, card, inp, num, saveCost, td, th, thDate, thMonth } from "./styles";

export default function CalcTab({ orders, onSaved }: { orders: DutyOrder[]; onSaved: () => Promise<void> }) {
  const [files, setFiles] = useState<SalaryFile[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [manual, setManual] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const manualMap = useMemo(() => new Map(Object.entries(manual)
    .filter(([, v]) => v.trim() !== "" && Number.isFinite(Number(v)) && Number(v) >= 0).map(([k, v]) => [k, Number(v)] as const)), [manual]);
  // รายชื่อที่ต้องกรอกคิดจากไฟล์อย่างเดียว ช่องกรอกจึงไม่หายไประหว่างพิมพ์
  const missing = useMemo(() => [...new Map(computeLabor(orders, files, new Map()).flatMap(r => r.missing.map(m => [m.key, m.name] as const)))], [orders, files]);
  const rows = useMemo(() => computeLabor(orders, files, manualMap), [orders, files, manualMap]);
  const ready = rows.filter(r => r.labor !== null);

  const pick = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true); setMsg("");
    const good = new Map<string, SalaryFile>(), bad: string[] = [];
    for (const f of Array.from(list)) {
      try {
        const wb = XLSX.read(await f.arrayBuffer(), { type: "array" });
        const sheets = wb.SheetNames.map(n => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: "", raw: true }) as unknown[][]);
        const s = parseSalary(sheets, f.name);
        if (good.has(s.month)) bad.push(`${f.name}: ซ้ำกับเดือน ${thMonth(s.month)} ที่เลือกไว้แล้ว จึงข้ามไฟล์นี้`);
        else good.set(s.month, s);
      } catch (e) { bad.push(e instanceof Error ? e.message : String(e)); }
    }
    setFiles([...good.values()].sort((a, b) => a.month.localeCompare(b.month)));
    setErrors(bad); setBusy(false);
  };

  const save = async () => {
    setBusy(true); setMsg("");
    try {
      await saveCost({ labor: ready.map(r => ({ order_id: r.order.id, labor: r.labor, is_estimate: r.estimate, basis: basisOf(r.order) })) });
      setFiles([]); setManual({});
      setMsg(`บันทึกค่าแรง ${ready.length} งานแล้ว`);
      await onSaved();
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  };

  return (
    <>
      <section style={card}>
        <b>เลือกไฟล์เงินเดือน (.xls)</b>
        <p style={{ margin: "4px 0 12px", color: "#5a6a80" }}>
          เลือกได้หลายเดือนพร้อมกัน ระบบอ่านไฟล์ในเครื่องนี้เท่านั้น เงินเดือนรายคนจะไม่ถูกส่งหรือบันทึก บันทึกเฉพาะยอดค่าแรงรวมของแต่ละงาน
          เดือนที่ยังไม่มีไฟล์จะใช้เดือนที่ใกล้ที่สุดและแสดงเป็นประมาณการ
        </p>
        <input type="file" accept=".xls,.xlsx" multiple disabled={busy} aria-label="ไฟล์เงินเดือน"
          onChange={e => { const el = e.currentTarget; void pick(el.files).finally(() => { el.value = ""; }); }} />
        {files.length > 0 && <p style={{ margin: "10px 0 0" }}>อ่านแล้ว: {files.map(f => `${thMonth(f.month)} (${f.people.size} คน)`).join(", ")}</p>}
        {errors.map(x => <p key={x} style={{ margin: "8px 0 0", color: "#b91c1c" }}>{x}</p>)}
        {msg && <p role="status" style={{ margin: "10px 0 0", fontWeight: 600 }}>{msg}</p>}
      </section>

      {missing.length > 0 && (
        <section style={card}>
          <b>ไม่พบเงินเดือนในไฟล์ {missing.length} คน</b>
          <p style={{ margin: "4px 0 12px", color: "#5a6a80" }}>
            มักเป็นผู้บริหารสัญญาจ้าง หรือชื่อในคำสั่งสะกดไม่ตรงกับไฟล์ กรอกเงินเดือนต่อเดือนเพื่อใช้คำนวณครั้งนี้ (ไม่ถูกบันทึก) ถ้าไม่มีค่าจ้างให้กรอก 0
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(280px,1fr))", gap: 10 }}>
            {missing.map(([key, name]) => (
              <label key={key} style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between", fontSize: 13.5 }}>
                {name}
                <input type="number" min={0} autoComplete="off" value={manual[key] ?? ""} placeholder="บาท/เดือน" style={{ ...inp, width: 120, textAlign: "right" }}
                  onChange={e => { const v = e.target.value; setManual(p => ({ ...p, [key]: v })); }} />
              </label>
            ))}
          </div>
        </section>
      )}

      {files.length > 0 && (
        <section style={card}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
            <span><b>ผลคำนวณ {ready.length} จาก {rows.length} งาน</b> รวม {baht(ready.reduce((s, r) => s + (r.labor ?? 0), 0))} บาท</span>
            <button style={btn(true, busy || !ready.length)} disabled={busy || !ready.length} onClick={() => void save()}>{busy ? "กำลังบันทึก…" : `บันทึก ${ready.length} งาน`}</button>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760 }}>
              <thead><tr>{["เลขที่", "วันที่", "สถานที่"].map(h => <th key={h} style={th}>{h}</th>)}
                <th style={{ ...th, textAlign: "right" }}>เดิม (บาท)</th><th style={{ ...th, textAlign: "right" }}>ใหม่ (บาท)</th><th style={th}>สถานะ</th></tr></thead>
              <tbody>
                {rows.map(({ order: o, labor, estimate, missing: ms }) => (
                  <tr key={o.id}>
                    <td style={{ ...td, whiteSpace: "nowrap" }}>{o.order_no || "-"}</td>
                    <td style={{ ...td, whiteSpace: "nowrap" }}>{thDate(o.event_date)}</td>
                    <td style={td}>{o.place_name}</td>
                    <td style={num}>{o.labor === null ? "-" : baht(o.labor)}</td>
                    <td style={{ ...num, fontWeight: 700 }}>{labor === null ? "-" : baht(labor)}</td>
                    <td style={{ ...td, color: labor === null ? "#b91c1c" : "#5a6a80" }}>
                      {ms.length ? `รอเงินเดือน ${ms.length} คน` : labor === null ? "ไม่มีรายชื่อในคำสั่ง" : estimate ? "ประมาณการ" : "ตามไฟล์เงินเดือน"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
