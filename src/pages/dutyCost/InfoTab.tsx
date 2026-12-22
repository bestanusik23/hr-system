import { useState } from "react";
import { ALLOWANCE, jobTypeOf, outByPlace, type DutyOrder } from "./dutyCalc";
import { btn, card, inp, saveCost, td, th, thDate } from "./styles";

interface Draft { type: string; recipients: string; source: string; quoted: string; out: string; excluded: boolean }
const draftOf = (o: DutyOrder): Draft => ({
  type: jobTypeOf(o), recipients: o.recipients?.toString() ?? "", source: o.recipient_source || "ผู้มาตรวจจริง", quoted: o.quoted?.toString() ?? "", out: o.out_district === null ? "" : String(o.out_district), excluded: !!o.excluded,
});

export default function InfoTab({ orders, onSaved }: { orders: DutyOrder[]; onSaved: () => Promise<void> }) {
  const [edits, setEdits] = useState<Record<number, Draft>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const changed = orders.filter(o => edits[o.id] && JSON.stringify(edits[o.id]) !== JSON.stringify(draftOf(o)));

  const save = async () => {
    setBusy(true); setMsg("");
    try {
      const info = changed.map(o => {
        const d = edits[o.id], rec = d.recipients.trim() === "" ? null : Number(d.recipients), quoted = d.quoted.trim() === "" ? null : Number(d.quoted);
        if (rec !== null && !(Number.isInteger(rec) && rec > 0)) throw new Error(`${o.order_no}: จำนวนผู้รับบริการต้องเป็นจำนวนเต็มมากกว่า 0 ถ้าไม่ทราบให้เว้นว่าง`);
        if (quoted !== null && !(quoted >= 0)) throw new Error(`${o.order_no}: มูลค่างานไม่ถูกต้อง`);
        return { order_id: o.id, job_type: d.type, recipients: rec, recipient_source: rec === null ? "" : d.source, quoted, out_district: d.out === "" ? null : Number(d.out), excluded: d.excluded };
      });
      await saveCost({ info });
      await onSaved();
      setEdits({}); setMsg(`บันทึก ${info.length} งานแล้ว`);
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  };

  return (
    <section style={card}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 10 }}>
        <span style={{ color: "#5a6a80" }}>
          ดูจำนวนผู้รับบริการและราคาในใบเสนอราคาได้จาก CRR ONE งานประกันสังคมให้เว้นช่องมูลค่าไว้ คำสั่งที่ซ้ำหรือยกเลิกให้ติ๊ก "ไม่นับ" แล้วคำนวณค่าแรงของวันนั้นใหม่
          เบี้ยเลี้ยงคนละ {ALLOWANCE} บาทต่อวันคิดให้เองเมื่อสถานที่ในหนังสืออยู่นอก อ.เมืองเชียงราย ถ้าระบบแยกผิดให้เลือกเองในช่องพื้นที่
        </span>
        <span style={{ display: "flex", gap: 12, alignItems: "center" }}>
          {msg && <b role="status">{msg}</b>}
          <button style={btn(true, busy || !changed.length)} disabled={busy || !changed.length} onClick={() => void save()}>
            {busy ? "กำลังบันทึก…" : changed.length ? `บันทึก ${changed.length} งาน` : "บันทึก"}
          </button>
        </span>
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 1160 }}>
          <thead><tr>{["เลขที่", "วันที่", "สถานที่", "ประเภทงาน", "ผู้รับบริการ (คน)", "ที่มาของจำนวน", "มูลค่างาน (บาท)", "พื้นที่", "ไม่นับ"].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>
            {orders.map(o => {
              const d = edits[o.id] ?? draftOf(o);
              const set = (p: Partial<Draft>) => setEdits(s => ({ ...s, [o.id]: { ...d, ...p } }));
              return (
                <tr key={o.id} style={{ opacity: d.excluded ? .5 : 1 }}>
                  <td style={{ ...td, whiteSpace: "nowrap" }}>{o.order_no || "-"}</td>
                  <td style={{ ...td, whiteSpace: "nowrap" }}>{thDate(o.event_date)}</td>
                  <td style={td}>{o.place_name}</td>
                  <td style={td}><select aria-label="ประเภทงาน" style={inp} value={d.type} onChange={e => set({ type: e.target.value })}><option>ฉีดวัคซีน</option><option>ตรวจสุขภาพ</option></select></td>
                  <td style={td}><input aria-label="ผู้รับบริการ" type="number" min={1} style={{ ...inp, width: 100, textAlign: "right" }} value={d.recipients} onChange={e => set({ recipients: e.target.value })} /></td>
                  <td style={td}><select aria-label="ที่มาของจำนวน" style={inp} value={d.source} disabled={!d.recipients} onChange={e => set({ source: e.target.value })}><option>ผู้มาตรวจจริง</option><option>ตามแผน</option></select></td>
                  <td style={td}><input aria-label="มูลค่างาน" type="number" min={0} step="0.01" style={{ ...inp, width: 130, textAlign: "right" }} value={d.quoted} onChange={e => set({ quoted: e.target.value })} /></td>
                  <td style={td}><select aria-label="พื้นที่" style={inp} value={d.out} onChange={e => set({ out: e.target.value })}>
                    <option value="">ตามหนังสือ: {({ true: "ต่างอำเภอ", false: "อ.เมือง", null: "ไม่ระบุอำเภอ" })[String(outByPlace(o)) as "true" | "false" | "null"]}</option>
                    <option value="1">ต่างอำเภอ</option><option value="0">อ.เมือง</option></select></td>
                  <td style={{ ...td, textAlign: "center" }}><input aria-label="ไม่นับ" type="checkbox" checked={d.excluded} onChange={e => set({ excluded: e.target.checked })} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
