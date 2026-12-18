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
  .eh-printonly { display: none; }
  @media print { .eh-talent { break-inside: auto; } .eh-noprint { display: none !important; } .eh-printonly { display: block; } }
`;

const GRADES = ["A", "B+", "B", "C+", "C", "D"];
// สีแท่ง: ตัวอักษรในแท่งผ่าน WCAG AA (≥ 4.5:1) ทุกสี — สีเข้มใช้ตัวขาว สีอ่อนใช้ตัวเข้ม
type Swatch = { bg: string; text: string; short: string };
const GRADE_SWATCH: Record<string, Swatch> = {
  A: { bg: "#15803d", text: "#ffffff", short: "A" },     // เขียว 5.0:1
  "B+": { bg: "#a3e635", text: "#1a2e05", short: "B+" }, // เขียวอ่อน 9.7:1
  B: { bg: "#0369a1", text: "#ffffff", short: "B" },     // ฟ้า 5.9:1
  "C+": { bg: "#facc15", text: "#422006", short: "C+" }, // เหลือง 9.5:1
  C: { bg: "#f97316", text: "#431407", short: "C" },     // ส้ม 5.6:1
  D: { bg: "#b91c1c", text: "#ffffff", short: "D" },     // แดง 6.5:1
};
const TALENT_SWATCH: Record<TalentKey, Swatch> = {
  hp: { bg: "#14532d", text: "#ffffff", short: "HPF" },  // เขียวเข้ม 9.1:1
  po: { bg: "#6d28d9", text: "#ffffff", short: "HPT" },  // ม่วง 7.1:1
  co: { bg: "#64748b", text: "#ffffff", short: "Core" }, // เทา 4.8:1
  ni: { bg: "#c2410c", text: "#ffffff", short: "NI" },   // ส้มแดง 5.2:1
};

type Part = { label: string; n: number; swatch: Swatch };

/** ปุ่ม (i) — hover/โฟกัสแล้วแสดงเกณฑ์ กดเพื่อปักค้าง (มือถือ) ไม่พิมพ์ลงกระดาษ */
function InfoTip({ label, lines }: { label: string; lines: React.ReactNode[] }) {
  const [pinned, setPinned] = useState(false);
  const [hover, setHover] = useState(false);
  const open = pinned || hover;
  return (
    <span className="eh-noprint" style={{ position: "relative", display: "inline-block", marginLeft: 6, verticalAlign: 1 }}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <button type="button" aria-label={`เกณฑ์${label}`} aria-expanded={open} onClick={() => setPinned(p => !p)}
        onFocus={() => setHover(true)} onBlur={() => { setHover(false); setPinned(false); }}
        onKeyDown={e => { if (e.key === "Escape") { setPinned(false); setHover(false); } }}
        style={{ width: 18, height: 18, borderRadius: 999, border: "1.5px solid #0038C6", background: open ? "#0038C6" : "#fff",
          color: open ? "#fff" : "#0038C6", fontSize: 11, fontWeight: 700, lineHeight: "14px", padding: 0, cursor: "pointer", fontFamily: "Georgia, serif", fontStyle: "italic" }}>i</button>
      {open && (
        <span role="tooltip" style={{ position: "absolute", top: 24, left: -8, zIndex: 20, width: "min(340px, 82vw)", background: "#fff", color: "#1e293b",
          border: "1px solid #cbd5e1", borderRadius: 8, boxShadow: "0 8px 24px rgba(15,23,42,.15)", padding: "8px 10px", fontSize: 11.5, fontWeight: 400, lineHeight: 1.5 }}>
          <ul style={{ margin: 0, paddingLeft: 16 }}>{lines.map((l, i) => <li key={i} style={{ marginBottom: 3 }}>{l}</li>)}</ul>
        </span>
      )}
    </span>
  );
}

/** แถบสัดส่วน 100% — ในแท่งมีชื่อย่อ จำนวน และร้อยละ (ไม่พึ่งสีอย่างเดียว) legend แสดงเฉพาะกลุ่มที่มีคน */
function ShareBar({ title, parts, tip, allIn }: { title: string; parts: Part[]; tip: React.ReactNode[]; allIn: (label: string) => string }) {
  const total = parts.reduce((a, p) => a + p.n, 0);
  const pct = (n: number) => total ? Math.round(n / total * 100) : 0;
  const present = parts.filter(p => p.n > 0), absent = parts.filter(p => p.n === 0);
  const single = present.length === 1 ? present[0] : null;
  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ fontWeight: 600, color: "#0a2463", fontSize: 11.5, marginBottom: 4, display: "flex", alignItems: "center" }}>
        {title}<InfoTip label={title} lines={tip} />
      </div>
      <div role="img" aria-label={`${title}: ${present.map(p => `${p.label} ${p.n} คน ${pct(p.n)}%`).join(", ") || "ไม่มีข้อมูล"}`}
        style={{ display: "flex", height: single ? 18 : 24, borderRadius: 4, overflow: "hidden", background: "#eef2f7", gap: present.length > 1 ? 2 : 0 }}>
        {present.map(p => {
          const w = p.n / total * 100;
          return (
            <div key={p.label} title={`${p.label}: ${p.n} คน (${pct(p.n)}%)`} style={{ width: `${w}%`, minWidth: 18, background: p.swatch.bg, color: p.swatch.text,
              display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10.5, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", padding: "0 4px" }}>
              {w >= 22 ? `${p.swatch.short} · ${p.n} (${pct(p.n)}%)` : w >= 10 ? `${p.swatch.short} ${p.n}` : p.n}
            </div>
          );
        })}
      </div>
      {single && <div style={{ fontSize: 11, color: "#334155", marginTop: 3 }}>{allIn(single.label)}</div>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "3px 16px", marginTop: 4, fontSize: 11, color: "#334155" }}>
        {present.map(p => (
          <span key={p.label} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span aria-hidden style={{ width: 13, height: 13, borderRadius: 3, background: p.swatch.bg, flex: "none" }} />
            {p.label}{p.swatch.short !== p.label.replace("เกรด ", "") && <span style={{ color: "#64748b" }}>({p.swatch.short})</span>}
          </span>
        ))}
      </div>
      {absent.length > 0 && <div style={{ fontSize: 10, color: "#64748b", marginTop: 2 }}>ไม่มี: {absent.map(p => p.label).join(", ")}</div>}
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

      <ShareBar title="สัดส่วนกลุ่มศักยภาพ"
        parts={TALENT_ORDER.map(k => ({ label: TALENT[k].name, n: items.filter(x => x.t.key === k).length, swatch: TALENT_SWATCH[k] }))}
        allIn={l => `พนักงานทั้งหมดอยู่ในกลุ่ม ${l}`}
        tip={[
          <><b>High Performer</b>: ผลงาน ≥ {HIGH}% และทักษะ ≥ {HIGH}%</>,
          <><b>High Potential</b>: ผลงาน {LOW}–{HIGH - 1}% และทักษะ ≥ {HIGH}%</>,
          <>สองกลุ่มบนต้องได้เกรด B ขึ้นไป วินัย ≥ {HIGH}% ไม่มีใบเตือนลายลักษณ์อักษร และระดับ 1–2 ต้องเป็นกรรมการ ≥ 1 ชุด</>,
          <><b>Need Improvement</b>: เกรด D หรือผลงาน/ทักษะต่ำกว่า {LOW}%</>,
          <><b>Core Employee</b>: กรณีอื่นทั้งหมด</>,
          <><b>หัวหน้า (ระดับ 3–4)</b>: ช่องทักษะคือภาวะผู้นำ ไม่ใช้เงื่อนไขกรรมการ</>,
          ...(items.some(x => x.t.leader) ? TALENT_ORDER.map(k => <>หัวหน้า {TALENT[k].name}: {LEADER_ACTION[k]}</>) : []),
        ]} />
      <ShareBar title="สัดส่วนเกรดประเมินประจำปี"
        parts={GRADES.map(g => ({ label: `เกรด ${g}`, n: items.filter(x => x.r.grade === g).length, swatch: GRADE_SWATCH[g] }))}
        allIn={l => `พนักงานทั้งหมดได้${l}`}
        tip={[<><b>A</b>: 20 คะแนน</>, <><b>B+</b>: 18–19</>, <><b>B</b>: 16–17</>, <><b>C+</b>: 14–15</>,
          <><b>C</b>: 12–13 (ผ่านพอดี)</>, <><b>D</b>: ต่ำกว่า 12 (ไม่ผ่าน)</>, <>คะแนนเต็ม 20 ตัดทศนิยมก่อนตัดเกรด</>]} />
      {/* กระดาษไม่มี tooltip — พิมพ์เกณฑ์แบบย่อแทน */}
      <div className="eh-printonly" style={{ marginTop: 6, fontSize: 9.5, color: "#475569", lineHeight: 1.45 }}>
        เกณฑ์: High Performer ผลงาน ≥ {HIGH}% ทักษะ ≥ {HIGH}% · High Potential ผลงาน {LOW}–{HIGH - 1}% ทักษะ ≥ {HIGH}%
        (ต้องเกรด B ขึ้นไป วินัย ≥ {HIGH}% ไม่มีใบเตือน ระดับ 1–2 เป็นกรรมการ ≥ 1 ชุด) · Need Improvement เกรด D หรือผลงาน/ทักษะ &lt; {LOW}% ·
        Core Employee กรณีอื่น · หัวหน้าระดับ 3–4 ช่องทักษะคือภาวะผู้นำ ไม่ใช้เงื่อนไขกรรมการ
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

/** ใบสรุปทั้งโรงพยาบาล (A4 แนวตั้ง 1 หน้า) — พิมพ์เป็นหน้าแรกเมื่อเลือก "ทุกฝ่าย" ไม่มีชื่อพนักงาน */
function HospitalSummary({ year, divisions, rows, staff }: {
  year: number; divisions: string[]; rows: Row[]; staff: (CoverStaff & { division_name: string | null })[];
}) {
  const divOf = (x: { division_name: string | null }) => x.division_name ?? "ไม่ระบุฝ่าย";
  const avg = (xs: number[]) => xs.length ? Math.floor(xs.reduce((a, b) => a + b, 0) / xs.length * 100) / 100 : null;
  const all = rows.map(r => ({ r, t: classifyTalent(r) }));
  const stats = (es: typeof all, st: typeof staff) => {
    const done = new Set(es.map(x => x.r.id));
    const due = es.length + st.filter(s => !done.has(s.id)).length;
    return {
      done: es.length, due, pct: due ? Math.floor(es.length / due * 100) : 0, avg: avg(es.map(x => x.r.total)),
      grade: (g: string) => es.filter(x => x.r.grade === g).length,
      talent: (k: TalentKey) => es.filter(x => x.t?.key === k).length,
    };
  };
  const per = divisions.map(d => ({ d, s: stats(all.filter(x => divOf(x.r) === d), staff.filter(x => divOf(x) === d)) }));
  const tot = stats(all, staff);
  const behind = per.filter(p => p.s.due > 0 && p.s.pct < 50);
  const flagged = per.filter(p => p.s.grade("D") > 0 || p.s.talent("ni") > 0);
  const zero = (n: number) => n || "–";

  return (
    <div className="eh-cover">
      <div style={{ display: "flex", alignItems: "center", gap: 14, borderBottom: "2px solid #0038C6", paddingBottom: 8 }}>
        <img src="/logo-nobg.png" alt="โรงพยาบาลเชียงราย ราม" style={{ height: 42 }} />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: "#0a2463" }}>สรุปผลการประเมินการปฏิบัติงานประจำปี {year} — ทั้งโรงพยาบาล</div>
          <div className="muted" style={{ fontSize: 12 }}>โรงพยาบาลเชียงราย ราม · {divisions.length} ฝ่าย · สำหรับผู้บริหาร</div>
        </div>
        <div style={{ textAlign: "right" }} className="muted">ใบสรุปรวม<br /><b style={{ fontSize: 14, color: "#0a2463" }}>{tot.done} คน</b></div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, marginTop: 10 }}>
        <div className="tile"><span className="muted">พนักงานที่ต้องประเมิน</span><b>{tot.due}</b></div>
        <div className="tile"><span className="muted">ประเมินแล้ว</span><b>{tot.done} <span className="muted">({tot.pct}%)</span></b></div>
        <div className="tile"><span className="muted">คะแนนเฉลี่ย</span><b>{tot.avg?.toFixed(2) ?? "—"} <span className="muted">/ 20</span></b></div>
        <div className="tile" style={tot.grade("D") ? { background: "#fef2f2" } : undefined}><span className="muted">ไม่ผ่าน (เกรด D)</span>
          <b style={tot.grade("D") ? { color: "#b91c1c" } : undefined}>{tot.grade("D")}</b></div>
      </div>

      <ShareBar title="สัดส่วนเกรดประเมินประจำปี (ทั้งโรงพยาบาล)"
        parts={GRADES.map(g => ({ label: `เกรด ${g}`, n: tot.grade(g), swatch: GRADE_SWATCH[g] }))}
        allIn={l => `พนักงานที่ประเมินแล้วทั้งหมดได้${l}`}
        tip={[<><b>A</b>: 20 คะแนน</>, <><b>B+</b>: 18–19</>, <><b>B</b>: 16–17</>, <><b>C+</b>: 14–15</>,
          <><b>C</b>: 12–13 (ผ่านพอดี)</>, <><b>D</b>: ต่ำกว่า 12 (ไม่ผ่าน)</>]} />
      <ShareBar title="สัดส่วนกลุ่มศักยภาพ (ทั้งโรงพยาบาล)"
        parts={TALENT_ORDER.map(k => ({ label: TALENT[k].name, n: tot.talent(k), swatch: TALENT_SWATCH[k] }))}
        allIn={l => `พนักงานที่ประเมินแล้วทั้งหมดอยู่ในกลุ่ม ${l}`}
        tip={[<>เกณฑ์เดียวกับหน้า 2 ของแต่ละฝ่าย</>, <><b>High Performer</b>: ผลงานและทักษะ ≥ {HIGH}%</>,
          <><b>High Potential</b>: ผลงาน {LOW}–{HIGH - 1}% ทักษะ ≥ {HIGH}%</>, <><b>Need Improvement</b>: เกรด D หรือผลงาน/ทักษะ &lt; {LOW}%</>,
          <><b>Core Employee</b>: กรณีอื่นทั้งหมด</>]} />

      <h4>เทียบรายฝ่าย</h4>
      <table>
        <thead>
          <tr><th rowSpan={2}>ฝ่าย</th><th rowSpan={2}>ประเมิน</th><th rowSpan={2}>%</th><th rowSpan={2}>เฉลี่ย</th>
            <th colSpan={6} style={{ textAlign: "center", borderBottom: "1px solid #dfe5f0" }}>เกรด</th>
            <th colSpan={4} style={{ textAlign: "center", borderBottom: "1px solid #dfe5f0" }}>กลุ่มศักยภาพ</th></tr>
          <tr>{GRADES.map(g => <th key={g}>{g}</th>)}{TALENT_ORDER.map(k => <th key={k} title={TALENT[k].name}>{TALENT_SWATCH[k].short}</th>)}</tr>
        </thead>
        <tbody>
          {per.map(({ d, s }) => (
            <tr key={d}>
              <td>{d.replace(/^ฝ่าย/, "")}</td><td>{s.done}/{s.due}</td>
              <td style={s.due && s.pct < 50 ? { color: "#9a3412", fontWeight: 700 } : undefined}>{s.due ? `${s.pct}%` : "—"}</td>
              <td>{s.avg?.toFixed(2) ?? "—"}</td>
              {GRADES.map(g => <td key={g} style={g === "D" && s.grade(g) ? { color: "#b91c1c", fontWeight: 700 } : undefined}>{zero(s.grade(g))}</td>)}
              {TALENT_ORDER.map(k => <td key={k} style={k === "ni" && s.talent(k) ? { color: "#b91c1c", fontWeight: 700 } : undefined}>{zero(s.talent(k))}</td>)}
            </tr>
          ))}
          <tr style={{ fontWeight: 700, borderTop: "1.5px solid #0a2463" }}>
            <td>รวมทั้งโรงพยาบาล</td><td>{tot.done}/{tot.due}</td><td>{tot.pct}%</td><td>{tot.avg?.toFixed(2) ?? "—"}</td>
            {GRADES.map(g => <td key={g}>{zero(tot.grade(g))}</td>)}
            {TALENT_ORDER.map(k => <td key={k}>{zero(tot.talent(k))}</td>)}
          </tr>
        </tbody>
      </table>
      <div className="muted" style={{ fontSize: 10, marginTop: 3 }}>
        กลุ่มศักยภาพ: {TALENT_ORDER.map(k => `${TALENT_SWATCH[k].short} = ${TALENT[k].name}`).join(" · ")}
      </div>

      <h4>จุดที่ควรติดตาม</h4>
      <ul style={{ margin: "2px 0 0", paddingLeft: 18, fontSize: 11.5, lineHeight: 1.6 }}>
        {behind.length > 0
          ? <li>ประเมินไม่ถึงครึ่ง {behind.length} ฝ่าย: {behind.map(p => `${p.d.replace(/^ฝ่าย/, "")} (${p.s.done}/${p.s.due})`).join(" · ")}</li>
          : <li>ทุกฝ่ายประเมินแล้วอย่างน้อยครึ่งหนึ่ง</li>}
        {flagged.length > 0
          ? <li>มีเกรด D หรือ Need Improvement: {flagged.map(p => `${p.d.replace(/^ฝ่าย/, "")} (D ${p.s.grade("D")} · NI ${p.s.talent("ni")})`).join(" · ")}</li>
          : <li>ไม่มีฝ่ายใดมีเกรด D หรือ Need Improvement</li>}
      </ul>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 40, marginTop: 28, textAlign: "center", fontSize: 11, padding: "0 40px" }}>
        {[
          { name: "นายอนุสิกข์ ทองแผ่น", title: "รองผู้อำนวยการฝ่ายบริหารค่าตอบแทนและพัฒนาคุณภาพ" },
          { name: "นายแพทย์วัชระ เตชะธีราวัฒน์", title: "ผู้อำนวยการโรงพยาบาล" },
        ].map(s => (
          <div key={s.name}>
            <div style={{ marginTop: 18, borderBottom: "1px dotted #64748b", textAlign: "left", color: "#64748b" }}>ลงชื่อ</div>
            <div style={{ marginTop: 4, fontWeight: 600 }}>({s.name})</div>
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
        <span className="muted" style={{ fontSize: 12, color: "#64748b" }}>ทุกฝ่าย: ใบสรุปทั้งโรงพยาบาล 1 หน้า แล้วฝ่ายละ 2 หน้า (ใบปะหน้า และรายชื่อการจัดกลุ่มศักยภาพ)</span>
      </div>

      {error && <div role="alert" style={{ color: "#b91c1c", marginBottom: 12 }}>{error}</div>}
      {rows === null ? !error && <div style={{ textAlign: "center", color: "#64748b", padding: 48 }}>กำลังโหลด…</div> : (
        <div>{!division && shown.length > 1 && <HospitalSummary year={year} divisions={shown} rows={rows} staff={staff} />}
          {shown.map(d => {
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
