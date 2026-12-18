import { Fragment, useEffect, useMemo, useState } from "react";
import { api, errText } from "./historyApi";
import { classifyTalent, TALENT, TALENT_ORDER, LEADER_ACTION, LOW, HIGH, type Talent, type TalentInput, type TalentKey } from "./talent";
import { formatThaiDate } from "../../utils/date";
import { btn, card, input } from "./styles";
import DivisionCover, { COVER_CSS, byDeptOrder, type CoverStaff } from "./DivisionCover";

interface Row extends TalentInput {
  id: number; emp_code: string | null; full_name: string; position: string | null; emp_status: string;
  department_name: string | null; division_name: string | null; total: number;
}

const CSS = `
  .eh-talent th, .eh-talent td { padding: 3px 5px; border-bottom: 1px solid #eef2f7; text-align: left; vertical-align: top; font-size: 11px; }
  .eh-talent th { color: #64748b; font-weight: 500; font-size: 10.5px; white-space: nowrap; }
  .eh-talent .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .eh-talent h3 { margin: 12px 0 3px; font-size: 12.5px; color: #0a2463; }
  .eh-talent tr { break-inside: avoid; }
  @media print { .eh-talent { break-inside: auto; } }
`;

const GRADES = ["A", "B+", "B", "C+", "C", "D"];
const GRADE_COLOR: Record<string, string> = { A: "#15803d", "B+": "#16a34a", B: "#0038C6", "C+": "#3b82f6", C: "#d97706", D: "#dc2626" };

/** แถบสัดส่วน 100% แต่ละช่องบอกจำนวนคนและร้อยละ — ช่องที่ไม่มีคนไม่แสดงในแถบแต่ยังอยู่ในคำอธิบาย */
function ShareBar({ title, parts }: { title: string; parts: { label: string; n: number; color: string; text?: string }[] }) {
  const total = parts.reduce((a, p) => a + p.n, 0);
  const pct = (n: number) => total ? Math.round(n / total * 100) : 0;
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ fontWeight: 600, color: "#0a2463", fontSize: 11.5, marginBottom: 3 }}>{title}</div>
      <div style={{ display: "flex", height: 22, borderRadius: 4, overflow: "hidden", background: "#eef2f7" }}>
        {parts.filter(p => p.n > 0).map(p => (
          <div key={p.label} title={`${p.label}: ${p.n} คน`} style={{ width: `${p.n / total * 100}%`, background: p.color, color: p.text ?? "#fff",
            display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10.5, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden" }}>
            {pct(p.n) >= 8 ? `${p.n} (${pct(p.n)}%)` : p.n}
          </div>
        ))}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 14px", marginTop: 3, fontSize: 10.5, color: "#475569" }}>
        {parts.map(p => (
          <span key={p.label}><span style={{ display: "inline-block", width: 9, height: 9, borderRadius: 2, background: p.color, marginRight: 4, verticalAlign: -1 }} />
            {p.label} <b>{p.n}</b> คน ({pct(p.n)}%)</span>
        ))}
      </div>
    </div>
  );
}

const Badge = ({ k }: { k: TalentKey }) => (
  <span style={{ display: "inline-block", padding: "1px 8px", borderRadius: 999, fontWeight: 600, fontSize: 11, whiteSpace: "nowrap", background: TALENT[k].bg, color: TALENT[k].fg }}>{TALENT[k].name}</span>
);

/** หน้า 2 ของแต่ละฝ่าย: รายชื่อการจัดกลุ่มศักยภาพแยกตามแผนก */
function TalentPage({ division, year, items, printedBy }: { division: string; year: number; items: { r: Row; t: Talent }[]; printedBy: string }) {
  const byDept = [...new Set(items.map(x => x.r.department_name ?? "ไม่ระบุแผนก"))].sort(byDeptOrder)
    .map(d => ({ d, rows: items.filter(x => (x.r.department_name ?? "ไม่ระบุแผนก") === d) }));
  return (
    <div className="eh-cover eh-talent">
      <div style={{ display: "flex", alignItems: "center", gap: 14, borderBottom: "2px solid #0038C6", paddingBottom: 8 }}>
        <img src="/logo-nobg.png" alt="โรงพยาบาลเชียงราย ราม" style={{ height: 38 }} />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: "#0a2463" }}>การจัดกลุ่มศักยภาพบุคลากร (Talent Classification)</div>
          <div className="muted">{division} · ผลประเมินประจำปี {year} · สำหรับผู้บริหาร</div>
        </div>
        <div className="muted" style={{ textAlign: "right" }}>หน้า 2<br /><b style={{ fontSize: 13, color: "#0a2463" }}>{items.length} คน</b></div>
      </div>

      <ShareBar title="สัดส่วนกลุ่มศักยภาพ" parts={TALENT_ORDER.map(k => ({ label: TALENT[k].name, n: items.filter(x => x.t.key === k).length,
        color: TALENT[k].fg }))} />
      <ShareBar title="สัดส่วนเกรดประเมินประจำปี" parts={GRADES.map(g => ({ label: `เกรด ${g}`, n: items.filter(x => x.r.grade === g).length, color: GRADE_COLOR[g] }))} />
      <div className="muted" style={{ marginTop: 8, lineHeight: 1.55, fontSize: 10.5 }}>
        <b style={{ color: TALENT.ni.fg }}>Need Improvement</b>: เกรด D หรือผลงาน/ทักษะต่ำกว่า {LOW}% ·{" "}
        <b style={{ color: TALENT.hp.fg }}>High Performer</b> / <b style={{ color: TALENT.po.fg }}>High Potential</b>: เกรด B ขึ้นไป ทักษะและวินัย ≥ {HIGH}%
        ไม่มีใบเตือนลายลักษณ์อักษร ระดับ 1–2 ต้องเป็นกรรมการ ≥ 1 ชุด (ผลงาน ≥ {HIGH}% = High Performer, {LOW}–{HIGH - 1}% = High Potential) ·{" "}
        <b style={{ color: TALENT.co.fg }}>Core Employee</b>: กรณีอื่นทั้งหมด
        {items.some(x => x.t.leader) && <div style={{ marginTop: 3 }}>
          <b>หัวหน้า (ระดับ 3–4)</b>: ใช้ 4 กลุ่มเดียวกัน แต่ช่องทักษะคือคะแนนภาวะผู้นำ/การบริหาร ไม่ใช้เงื่อนไขกรรมการ ·{" "}
          {TALENT_ORDER.map(k => `${TALENT[k].name} = ${LEADER_ACTION[k]}`).join(" · ")}
        </div>}
      </div>

      {byDept.map(({ d, rows }) => (
        <div key={d}>
          <h3>{d} <span className="muted" style={{ fontWeight: 400 }}>({rows.length} คน)</span></h3>
          <table>
            <thead><tr>
              <th>ชื่อ-สกุล</th><th>ตำแหน่ง</th><th className="num">คะแนน</th><th className="num">เกรด</th>
              <th className="num">ผลงาน</th><th className="num">ทักษะ/ผู้นำ</th><th className="num">วินัย</th><th className="num">กรรมการ</th><th>กลุ่ม</th><th>หมายเหตุ</th>
            </tr></thead>
            <tbody>{[...rows].sort((a, b) => Number(b.t.leader) - Number(a.t.leader) || TALENT_ORDER.indexOf(a.t.key) - TALENT_ORDER.indexOf(b.t.key) || b.r.total - a.r.total).map(({ r, t }) => (
              <tr key={r.id}>
                <td>{r.full_name}{t.leader && <span style={{ marginLeft: 4, fontSize: 9.5, padding: "0 5px", borderRadius: 4, background: "#e0e7ff", color: "#3730a3", whiteSpace: "nowrap" }}>หัวหน้า</span>}{r.emp_status === "resigned" && <span style={{ color: "#b91c1c" }}> (ลาออก)</span>}</td>
                <td>{r.position ?? "—"}</td>
                <td className="num">{r.total.toFixed(2)}</td>
                <td className="num">{r.grade}</td>
                <td className="num">{t.perf}%</td>
                <td className="num">{t.comp}%</td>
                <td className="num">{t.disc === null ? "—" : `${t.disc}%`}</td>
                <td className="num">{t.committee === null ? "—" : t.committee ? `✓ ${r.committees}` : "✗"}</td>
                <td><Badge k={t.key} /></td>
                <td style={{ fontSize: 10.5, color: "#9a4a0b" }}>{[...t.why, ...(t.note ? [t.note] : [])].join(" · ")}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ))}

      <div className="muted" style={{ marginTop: 12, borderTop: "1px solid #dfe5f0", paddingTop: 5 }}>
        ใช้ประกอบการพิจารณาร่วมกับอายุงาน ประสบการณ์ และความเห็นของผู้บังคับบัญชา ไม่ใช้คะแนนเพียงอย่างเดียวในการตัดสินเลื่อนตำแหน่ง
      </div>
      <div className="muted" style={{ marginTop: 3, display: "flex", justifyContent: "space-between", gap: 12, fontSize: 10 }}>
        <span>เอกสารลับ สำหรับผู้บริหาร · พัฒนาโดย ฝ่ายบริหารค่าตอบแทนและพัฒนาคุณภาพ</span>
        <span>พิมพ์โดย {printedBy} · {formatThaiDate(new Date().toISOString())}</span>
      </div>
    </div>
  );
}

// แต่ละฝ่าย: หน้า 1 ใบปะหน้าสรุปผลประเมิน, หน้า 2 รายชื่อการจัดกลุ่มศักยภาพ
export default function TalentReportTab({ year, years, setYear, printedBy }: {
  year: number; years: number[]; setYear: (y: number) => void; printedBy: string;
}) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [staff, setStaff] = useState<(CoverStaff & { division_name: string | null })[]>([]);
  const [error, setError] = useState("");
  const [division, setDivision] = useState("");

  useEffect(() => {
    let live = true;
    setRows(null);
    api<{ rows: Row[]; staff: (CoverStaff & { division_name: string | null })[] }>(`/talent?year=${year}`)
      .then(d => { if (live) { setRows(d.rows); setStaff(d.staff); setError(""); } })
      .catch(e => { if (live) setError(errText(e)); });
    return () => { live = false; };
  }, [year]);

  const divOf = (x: { division_name: string | null }) => x.division_name ?? "ไม่ระบุฝ่าย";
  const all = useMemo(() => (rows ?? []).flatMap(r => { const t = classifyTalent(r); return t ? [{ r, t }] : []; }), [rows]);
  const divisions = [...new Set([...(rows ?? []).map(divOf), ...staff.map(divOf)])].sort();
  const shown = division ? [division] : divisions;

  const print = () => {
    const old = document.title;
    document.title = `สรุปผลประเมินประจำปี_${division || "ทุกฝ่าย"}_${year}`;
    window.print();
    document.title = old;
  };

  return (
    <>
      <style>{COVER_CSS + CSS}</style>
      <div style={{ ...card, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 20 }}>
        <select aria-label="ปี พ.ศ." value={year} onChange={e => setYear(Number(e.target.value))} style={input}>
          {years.map(y => <option key={y} value={y}>ปี {y}</option>)}
        </select>
        <select aria-label="ฝ่าย" value={division} onChange={e => setDivision(e.target.value)} style={{ ...input, maxWidth: 260 }}>
          <option value="">ทุกฝ่าย</option>
          {divisions.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
        <button style={{ ...btn("primary"), opacity: shown.length ? 1 : 0.5 }} disabled={!shown.length} onClick={print}>พิมพ์ / บันทึก PDF</button>
        <span className="muted" style={{ fontSize: 12, color: "#64748b" }}>ฝ่ายละ 2 หน้า: ใบปะหน้า และรายชื่อการจัดกลุ่มศักยภาพ</span>
      </div>

      {error && <div role="alert" style={{ color: "#b91c1c", marginBottom: 12 }}>{error}</div>}
      {rows === null ? !error && <div style={{ textAlign: "center", color: "#64748b", padding: 48 }}>กำลังโหลด…</div> : (
        <div>{shown.map(d => {
          const items = all.filter(x => divOf(x.r) === d);
          return (
            <Fragment key={d}>
              <DivisionCover division={d} year={year} staff={staff.filter(x => divOf(x) === d)}
                evals={(rows ?? []).filter(r => divOf(r) === d).map(r => ({ id: r.id, full_name: r.full_name, department_name: r.department_name, total: r.total, grade: r.grade, talent: classifyTalent(r) }))} />
              {items.length > 0 && <TalentPage division={d} year={year} items={items} printedBy={printedBy} />}
            </Fragment>
          );
        })}</div>
      )}
    </>
  );
}
