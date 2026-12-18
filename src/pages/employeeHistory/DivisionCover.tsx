import { TALENT, TALENT_ORDER, type Talent } from "./talent";
import { formatThaiDate } from "../../utils/date";

// ใบปะหน้าสรุปผลประเมินประจำปีของ 1 ฝ่าย (A4 แนวตั้ง 1 หน้า) แนบหน้าชุดใบประเมินของฝ่ายนั้น
export interface CoverEval { id: number; full_name: string; department_name: string | null; total: number; grade: string; talent: Talent | null; }
export interface CoverStaff { id: number; full_name: string; department_name: string | null; }

const GRADES = ["A", "B+", "B", "C+", "C", "D"];
const GRADE_COLOR: Record<string, string> = { A: "#16a34a", "B+": "#16a34a", B: "#0038C6", "C+": "#0038C6", C: "#d97706", D: "#dc2626" };
const NO_DEPT = "ไม่ระบุแผนก";
/** เรียงแผนก: ฝ่ายบริหารบนสุด ไม่ระบุแผนกล่างสุด ที่เหลือตามตัวอักษร */
export const byDeptOrder = (a: string, b: string) => {
  const rank = (d: string) => d === "ฝ่ายบริหาร" ? 0 : d === NO_DEPT ? 2 : 1;
  return rank(a) - rank(b) || a.localeCompare(b, "th");
};
const avg = (xs: number[]) => xs.length ? Math.floor(xs.reduce((a, b) => a + b, 0) / xs.length * 100) / 100 : null;

export const COVER_CSS = `
  .eh-cover { width: 794px; max-width: 100%; margin: 0 auto 20px; background: #fff; padding: 34px 40px; color: #1c2333; font-size: 12px;
    line-height: 1.45; border-radius: 6px; box-shadow: 0 6px 28px rgba(15,35,90,.13); box-sizing: border-box; }
  .eh-cover * { box-sizing: border-box; }
  .eh-cover h4 { margin: 12px 0 4px; font-size: 12.5px; color: #0a2463; border-bottom: 1px solid #dfe5f0; padding-bottom: 3px; }
  .eh-cover table { width: 100%; border-collapse: collapse; }
  .eh-cover th, .eh-cover td { padding: 3px 5px; border-bottom: 1px solid #f0f3f9; text-align: right; font-variant-numeric: tabular-nums; }
  .eh-cover th:first-child, .eh-cover td:first-child { text-align: left; }
  .eh-cover th { color: #64748b; font-weight: 500; font-size: 11px; }
  .eh-cover .muted { color: #64748b; font-size: 11px; }
  .eh-cover .tile { background: #f6f8fc; border-radius: 6px; padding: 6px 9px; }
  .eh-cover .tile b { display: block; font-size: 18px; color: #0a2463; }
  @media print {
    @page { size: A4 portrait; margin: 10mm; }
    html, body { background: #fff !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    #root:has(.eh-cover) *:not(:has(.eh-cover)):not(.eh-cover):not(.eh-cover *) { display: none !important; }
    #root:has(.eh-cover), #root *:has(.eh-cover) { display: block !important; padding: 0 !important; margin: 0 !important; max-width: none !important;
      min-height: 0 !important; background: #fff !important; }
    .eh-cover { width: 100%; padding: 0; margin: 0; box-shadow: none; border-radius: 0; break-after: page; break-inside: avoid; }
    .eh-cover:last-child { break-after: auto; }
  }
`;

export default function DivisionCover({ division, year, evals, staff }: {
  division: string; year: number; evals: CoverEval[]; staff: CoverStaff[];
}) {
  const evaluated = new Set(evals.map(e => e.id));
  const missing = staff.filter(s => !evaluated.has(s.id));
  const expected = evals.length + missing.length;
  const depts = [...new Set([...evals, ...staff].map(x => x.department_name ?? NO_DEPT))].sort(byDeptOrder);
  const count = (xs: CoverEval[], g: string) => xs.filter(e => e.grade === g).length;
  const maxGrade = Math.max(1, ...GRADES.map(g => count(evals, g)));
  const classified = evals.flatMap(e => e.talent ? [e.talent] : []);
  const failed = count(evals, "D");

  return (
    <div className="eh-cover">
      <div style={{ display: "flex", alignItems: "center", gap: 14, borderBottom: "2px solid #0038C6", paddingBottom: 8 }}>
        <img src="/logo-nobg.png" alt="โรงพยาบาลเชียงราย ราม" style={{ height: 42 }} />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: "#0a2463" }}>สรุปผลการประเมินการปฏิบัติงานประจำปี {year}</div>
          <div className="muted" style={{ fontSize: 12 }}>{division} · โรงพยาบาลเชียงราย ราม</div>
        </div>
        <div style={{ textAlign: "right" }} className="muted">ใบปะหน้า<br /><b style={{ fontSize: 14, color: "#0a2463" }}>{evals.length} คน</b></div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, marginTop: 10 }}>
        <div className="tile"><span className="muted">พนักงานที่ต้องประเมิน</span><b>{expected}</b></div>
        <div className="tile"><span className="muted">ประเมินแล้ว</span><b>{evals.length} <span className="muted">({expected ? Math.floor(evals.length / expected * 100) : 0}%)</span></b></div>
        <div className="tile"><span className="muted">คะแนนเฉลี่ย</span><b>{avg(evals.map(e => e.total))?.toFixed(2) ?? "—"} <span className="muted">/ 20</span></b></div>
        <div className="tile" style={failed ? { background: "#fef2f2" } : undefined}><span className="muted">ไม่ผ่าน (เกรด D)</span><b style={failed ? { color: "#b91c1c" } : undefined}>{failed}</b></div>
      </div>

      <h4>การกระจายเกรด</h4>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 6, textAlign: "center" }}>
        {GRADES.map(g => { const n = count(evals, g); return (
          <div key={g}>
            <div style={{ height: 50, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
              <div style={{ width: "55%", height: n ? Math.max(4, n / maxGrade * 50) : 0, background: GRADE_COLOR[g], borderRadius: 2 }} />
            </div>
            <div><b>{g}</b> · {n} <span className="muted">({evals.length ? Math.round(n / evals.length * 100) : 0}%)</span></div>
          </div>); })}
      </div>

      <h4>สรุปรายแผนก</h4>
      <table>
        <thead><tr><th>แผนก</th><th>ประเมิน</th><th>เฉลี่ย</th>{GRADES.map(g => <th key={g}>{g}</th>)}</tr></thead>
        <tbody>
          {depts.map(d => {
            const es = evals.filter(e => (e.department_name ?? NO_DEPT) === d);
            const due = es.length + missing.filter(s => (s.department_name ?? NO_DEPT) === d).length;
            return (
              <tr key={d}>
                <td>{d}</td><td>{es.length}/{due}</td><td>{avg(es.map(e => e.total))?.toFixed(2) ?? "—"}</td>
                {GRADES.map(g => { const n = count(es, g); return <td key={g} style={g === "D" && n ? { color: "#b91c1c", fontWeight: 700 } : undefined}>{n || "–"}</td>; })}
              </tr>);
          })}
          <tr style={{ fontWeight: 700, borderTop: "1px solid #dfe5f0" }}>
            <td>รวมฝ่าย</td><td>{evals.length}/{expected}</td><td>{avg(evals.map(e => e.total))?.toFixed(2) ?? "—"}</td>
            {GRADES.map(g => <td key={g}>{count(evals, g) || "–"}</td>)}
          </tr>
        </tbody>
      </table>

      {missing.length > 0 && <div style={{ marginTop: 6, fontSize: 11, color: "#9a4a0b" }}>
        ยังไม่ได้ประเมิน {missing.length} คน: {missing.map(s => `${s.full_name} (${s.department_name ?? NO_DEPT})`).join(" · ")}
      </div>}

      <h4>การจัดกลุ่มศักยภาพบุคลากร <span className="muted" style={{ fontWeight: 400 }}>(จำนวนคน · รายชื่อดูในรายงานสรุปรายแผนก)</span></h4>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
        {TALENT_ORDER.map(k => { const n = classified.filter(t => t.key === k).length; return (
          <div key={k} style={{ background: TALENT[k].bg, color: TALENT[k].fg, borderRadius: 6, padding: "5px 8px", fontSize: 11 }}>
            <div style={{ fontWeight: 600 }}>{TALENT[k].name}</div>
            <div><b style={{ fontSize: 15 }}>{n}</b> คน</div>
          </div>); })}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 14, marginTop: 26, textAlign: "center", fontSize: 11 }}>
        {[
          { name: "", title: "รองผู้อำนวยการฝ่าย" },
          { name: "นายอนุสิกข์ ทองแผ่น", title: "รองผู้อำนวยการฝ่ายบริหารค่าตอบแทนและพัฒนาคุณภาพ" },
          { name: "นายแพทย์วัชระ เตชะธีราวัฒน์", title: "ผู้อำนวยการโรงพยาบาล" },
        ].map((s, i) => (
          <div key={i}>
            <div style={{ marginTop: 18, borderBottom: "1px dotted #64748b", textAlign: "left", color: "#64748b" }}>ลงชื่อ</div>
            <div style={{ marginTop: 4, fontWeight: 600, whiteSpace: "pre" }}>({s.name || " ".repeat(40)})</div>
            <div style={{ color: "#475569", fontSize: 10.5, minHeight: 28 }}>{s.title}</div>
            <div className="muted">วันที่ ......../......../........</div>
          </div>
        ))}
      </div>

      <div className="muted" style={{ marginTop: 14, paddingTop: 5, borderTop: "1px solid #dfe5f0", display: "flex", justifyContent: "space-between", fontSize: 10 }}>
        <span>เอกสารลับ · พัฒนาโดย ฝ่ายบริหารค่าตอบแทนและพัฒนาคุณภาพ</span>
        <span>{formatThaiDate(new Date().toISOString())}</span>
      </div>
    </div>
  );
}
