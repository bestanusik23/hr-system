import { useEffect, useMemo, useState } from "react";
import { api, errText } from "./historyApi";
import { classifyTalent, TALENT, TALENT_ORDER, LOW, HIGH, type Talent, type TalentInput, type TalentKey } from "./talent";
import { formatThaiDate } from "../../utils/date";
import { btn, card, input } from "./styles";
import DivisionCover, { COVER_CSS, type CoverStaff } from "./DivisionCover";

interface Row extends TalentInput {
  id: number; emp_code: string | null; full_name: string; position: string | null; emp_status: string;
  department_name: string | null; division_name: string | null; total: number;
}

const CSS = `
  .eh-report { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 22px 24px; color: #1c2333; font-size: 12px; line-height: 1.45; }
  .eh-report table { width: 100%; border-collapse: collapse; }
  .eh-report th, .eh-report td { padding: 4px 6px; border-bottom: 1px solid #eef2f7; text-align: left; vertical-align: top; }
  .eh-report th { color: #64748b; font-weight: 500; font-size: 11px; white-space: nowrap; }
  .eh-report .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .eh-report .muted { color: #64748b; font-size: 11px; }
  .eh-report h3 { margin: 14px 0 4px; font-size: 13px; color: #0a2463; }
  .eh-report tr { break-inside: avoid; }
  @media print {
    @page { size: A4 landscape; margin: 10mm; }
    html, body { background: #fff !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    #root:has(.eh-report) *:not(:has(.eh-report)):not(.eh-report):not(.eh-report *) { display: none !important; }
    #root:has(.eh-report), #root *:has(.eh-report) { display: block !important; padding: 0 !important; margin: 0 !important; max-width: none !important;
      min-height: 0 !important; background: #fff !important; }
    .eh-report { border: none; border-radius: 0; padding: 0; }
  }
`;

const S = 130, A = 26, B = 104;
const pos = (v: number) => v < LOW ? v / LOW * A : v < HIGH ? A + (v - LOW) / (HIGH - LOW) * (B - A) : B + Math.min(1, (v - HIGH) / (100 - HIGH)) * (S - B);

function Grid({ items }: { items: { t: Talent; name: string }[] }) {
  return (
    <svg viewBox="0 0 150 150" width={170} height={170} role="img" aria-label="ตารางผลงานกับทักษะของพนักงาน">
      <rect x={20} y={0} width={S} height={S} fill="#f6f8fc" stroke="#e3e8f2" />
      <rect x={20 + B} y={0} width={S - B} height={A} fill="#dcfce7" />
      <rect x={20 + A} y={0} width={B - A} height={A} fill="#e0e7ff" />
      <rect x={20} y={0} width={A} height={S} fill="#fee2e2" />
      <rect x={20} y={B} width={S} height={S - B} fill="#fee2e2" />
      {[A, B].map(v => <g key={v} stroke="#cbd5e1" strokeDasharray="2 2">
        <line x1={20 + v} y1={0} x2={20 + v} y2={S} /><line x1={20} y1={v} x2={20 + S} y2={v} />
      </g>)}
      {items.map(({ t, name }, i) => (
        <circle key={i} cx={20 + pos(t.perf)} cy={S - pos(t.comp)} r={3.5} fill={TALENT[t.key].fg} fillOpacity={0.75} stroke="#fff" strokeWidth={0.8}>
          <title>{`${name}: ผลงาน ${t.perf}% ทักษะ ${t.comp}%`}</title>
        </circle>
      ))}
      <text x={85} y={146} textAnchor="middle" fontSize={11} fill="#64748b">ผลงาน →</text>
      <text x={10} y={65} textAnchor="middle" fontSize={11} fill="#64748b" transform="rotate(-90 10 65)">ทักษะ →</text>
    </svg>
  );
}

const Badge = ({ k }: { k: TalentKey }) => (
  <span style={{ display: "inline-block", padding: "1px 8px", borderRadius: 999, fontWeight: 600, fontSize: 11, whiteSpace: "nowrap", background: TALENT[k].bg, color: TALENT[k].fg }}>{TALENT[k].name}</span>
);

export default function TalentReportTab({ year, years, setYear, printedBy }: {
  year: number; years: number[]; setYear: (y: number) => void; printedBy: string;
}) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [staff, setStaff] = useState<(CoverStaff & { division_name: string | null })[]>([]);
  const [view, setView] = useState<"cover" | "list">("cover");
  const [error, setError] = useState("");
  const [division, setDivision] = useState("");
  const [dept, setDept] = useState("");
  const [group, setGroup] = useState<TalentKey | "">("");

  useEffect(() => {
    let live = true;
    setRows(null);
    api<{ rows: Row[]; staff: (CoverStaff & { division_name: string | null })[] }>(`/talent?year=${year}`)
      .then(d => { if (live) { setRows(d.rows); setStaff(d.staff); setError(""); } })
      .catch(e => { if (live) setError(errText(e)); });
    return () => { live = false; };
  }, [year]);

  const all = useMemo(() => (rows ?? []).flatMap(r => { const t = classifyTalent(r); return t ? [{ r, t }] : []; }), [rows]);
  const divisions = [...new Set(all.map(x => x.r.division_name ?? "ไม่ระบุฝ่าย"))].sort();
  const depts = [...new Set(all.filter(x => !division || (x.r.division_name ?? "ไม่ระบุฝ่าย") === division).map(x => x.r.department_name ?? "ไม่ระบุแผนก"))].sort();
  const scoped = all.filter(x => (!division || (x.r.division_name ?? "ไม่ระบุฝ่าย") === division) && (!dept || (x.r.department_name ?? "ไม่ระบุแผนก") === dept));
  const shown = scoped.filter(x => !group || x.t.key === group);
  const byDept = [...new Set(shown.map(x => x.r.department_name ?? "ไม่ระบุแผนก"))].map(d => ({ d, items: shown.filter(x => (x.r.department_name ?? "ไม่ระบุแผนก") === d) }));
  const scope = dept || division || "ทุกฝ่าย";

  const divOf = (x: { division_name: string | null }) => x.division_name ?? "ไม่ระบุฝ่าย";
  const coverDivs = (division ? [division] : [...new Set([...(rows ?? []).map(divOf), ...staff.map(divOf)])].sort());
  const print = () => {
    const old = document.title;
    document.title = view === "cover" ? `ใบปะหน้าประเมินประจำปี_${division || "ทุกฝ่าย"}_${year}` : `สรุปศักยภาพบุคลากร_${scope}_${year}`;
    window.print();
    document.title = old;
  };

  return (
    <>
      <style>{view === "cover" ? COVER_CSS : CSS}</style>
      <div style={{ ...card, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 20 }}>
        <button aria-pressed={view === "cover"} style={btn(view === "cover" ? "primary" : "ghost")} onClick={() => setView("cover")}>ใบปะหน้าฝ่าย</button>
        <button aria-pressed={view === "list"} style={btn(view === "list" ? "primary" : "ghost")} onClick={() => setView("list")}>รายชื่อตามกลุ่มศักยภาพ</button>
        <select aria-label="ปี พ.ศ." value={year} onChange={e => setYear(Number(e.target.value))} style={input}>
          {years.map(y => <option key={y} value={y}>ปี {y}</option>)}
        </select>
        <select aria-label="ฝ่าย" value={division} onChange={e => { setDivision(e.target.value); setDept(""); }} style={{ ...input, maxWidth: 240 }}>
          <option value="">ทุกฝ่าย</option>
          {divisions.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
        {view === "list" && <><select aria-label="แผนก" value={dept} onChange={e => setDept(e.target.value)} style={{ ...input, maxWidth: 240 }}>
          <option value="">ทุกแผนก</option>
          {depts.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
        <select aria-label="กลุ่ม" value={group} onChange={e => setGroup(e.target.value as TalentKey | "")} style={input}>
          <option value="">ทุกกลุ่ม</option>
          {TALENT_ORDER.map(k => <option key={k} value={k}>{TALENT[k].name}</option>)}
        </select></>}
        <button style={{ ...btn("primary"), opacity: (view === "cover" ? coverDivs.length : scoped.length) ? 1 : 0.5 }} disabled={!(view === "cover" ? coverDivs.length : scoped.length)} onClick={print}>พิมพ์ / บันทึก PDF</button>
      </div>

      {error && <div role="alert" style={{ color: "#b91c1c", marginBottom: 12 }}>{error}</div>}
      {rows === null ? !error && <div style={{ textAlign: "center", color: "#64748b", padding: 48 }}>กำลังโหลด…</div>
        : view === "cover" ? <div>{coverDivs.map(d => (
            <DivisionCover key={d} division={d} year={year} staff={staff.filter(x => divOf(x) === d)}
              evals={(rows ?? []).filter(r => divOf(r) === d).map(r => ({ id: r.id, full_name: r.full_name, department_name: r.department_name, total: r.total, grade: r.grade, talent: classifyTalent(r) }))} />
          ))}</div>
        : all.length === 0 ? <div style={{ ...card, textAlign: "center", color: "#64748b", padding: "48px 20px" }}>ยังไม่มีคะแนนประเมินประจำปีรายด้านของปี {year}</div>
        : (
        <div className="eh-report">
          <div style={{ display: "flex", alignItems: "center", gap: 14, borderBottom: "2px solid #0038C6", paddingBottom: 8 }}>
            <img src="/logo-nobg.png" alt="โรงพยาบาลเชียงราย ราม" style={{ height: 38 }} />
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: "#0a2463" }}>สรุปการจัดกลุ่มศักยภาพบุคลากร (Talent Classification)</div>
              <div className="muted">{scope}{division && dept ? ` · ${division}` : ""} · ผลประเมินประจำปี {year} · สำหรับผู้บริหาร</div>
            </div>
            <div className="muted" style={{ textAlign: "right" }}>{scoped.length} คน</div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "170px minmax(0, 1fr)", gap: 20, alignItems: "center", marginTop: 10 }}>
            <Grid items={scoped.map(x => ({ t: x.t, name: x.r.full_name }))} />
            <div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8 }}>
                {TALENT_ORDER.map(k => {
                  const n = scoped.filter(x => x.t.key === k).length;
                  return (
                    <div key={k} style={{ background: TALENT[k].bg, borderRadius: 8, padding: "8px 10px" }}>
                      <div style={{ fontSize: 11, color: TALENT[k].fg, fontWeight: 600 }}>{TALENT[k].name}</div>
                      <div style={{ fontSize: 20, fontWeight: 700, color: TALENT[k].fg, lineHeight: 1.2 }}>{n} <span style={{ fontSize: 11, fontWeight: 500 }}>คน · {scoped.length ? Math.round(n / scoped.length * 100) : 0}%</span></div>
                      <div style={{ fontSize: 10.5, color: TALENT[k].fg }}>{TALENT[k].action}</div>
                    </div>
                  );
                })}
              </div>
              <div className="muted" style={{ marginTop: 8 }}>
                เกณฑ์: Need Improvement = เกรด D หรือผลงาน/ทักษะต่ำกว่า {LOW}% · กลุ่มศักยภาพสูงต้องเกรด B ขึ้นไป ทักษะและวินัย ≥ {HIGH}%
                ไม่มีใบเตือนลายลักษณ์อักษร และระดับ 1–2 ต้องเป็นกรรมการ ≥ 1 ชุด (High Performer ผลงาน ≥ {HIGH}%, High Potential ผลงาน {LOW}–{HIGH - 1}%)
              </div>
            </div>
          </div>

          {byDept.map(({ d, items }) => (
            <div key={d}>
              <h3>{d} <span className="muted" style={{ fontWeight: 400 }}>({items.length} คน)</span></h3>
              <table>
                <thead><tr>
                  <th>ชื่อ-สกุล</th><th>ตำแหน่ง</th><th className="num">ระดับ</th><th className="num">คะแนน</th><th className="num">เกรด</th>
                  <th className="num">ผลงาน</th><th className="num">ทักษะ</th><th className="num">วินัย</th><th className="num">กรรมการ</th><th>กลุ่ม</th><th>หมายเหตุ</th>
                </tr></thead>
                <tbody>{[...items].sort((a, b) => TALENT_ORDER.indexOf(a.t.key) - TALENT_ORDER.indexOf(b.t.key) || b.r.total - a.r.total).map(({ r, t }) => (
                  <tr key={r.id}>
                    <td>{r.full_name}{r.emp_status === "resigned" && <span style={{ color: "#b91c1c" }}> (ลาออก)</span>}</td>
                    <td>{r.position ?? "—"}</td>
                    <td className="num">{r.level_group}</td>
                    <td className="num">{r.total.toFixed(2)}</td>
                    <td className="num">{r.grade}</td>
                    <td className="num">{t.perf}%</td>
                    <td className="num">{t.comp}%</td>
                    <td className="num">{t.disc === null ? "—" : `${t.disc}%`}</td>
                    <td className="num">{t.committee === null ? "—" : t.committee ? `✓ ${r.committees}` : "✗"}</td>
                    <td><Badge k={t.key} /></td>
                    <td style={{ fontSize: 11, color: "#9a4a0b" }}>{[...t.why, ...(t.note ? [t.note] : [])].join(" · ")}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ))}

          <div className="muted" style={{ marginTop: 14, borderTop: "1px solid #dfe5f0", paddingTop: 6 }}>
            ใช้ประกอบการพิจารณาร่วมกับอายุงาน ประสบการณ์ และความเห็นของผู้บังคับบัญชา ไม่ใช้คะแนนเพียงอย่างเดียวในการตัดสินเลื่อนตำแหน่ง
          </div>
          <div className="muted" style={{ marginTop: 4, display: "flex", justifyContent: "space-between", gap: 12, fontSize: 10 }}>
            <span>เอกสารลับ สำหรับผู้บริหาร · พัฒนาโดย ฝ่ายบริหารค่าตอบแทนและพัฒนาคุณภาพ</span>
            <span>พิมพ์โดย {printedBy} · {formatThaiDate(new Date().toISOString())}</span>
          </div>
        </div>
      )}
    </>
  );
}
