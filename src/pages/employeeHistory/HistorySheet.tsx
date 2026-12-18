import { useEffect, useRef, type ReactNode } from "react";
import { formatThaiDate, tenure } from "../../utils/date";
import { RadarChart, LateChart } from "./charts";
import { disciplineRows } from "./disciplineDetail";
import { yearBE, fmtNum, MONTHS, type History, type RadarSource } from "./historyApi";
import { classifyTalent, TALENT, LOW, HIGH, type Talent } from "./talent";

// หน้าสรุป 1 หน้า A4 — จำนวนแถวแต่ละส่วนถูกจำกัดไว้ให้พอดีหน้าเดียวเสมอ รายการที่เกินดูได้ใต้หน้าสรุป (อบรม) หรือในแท็บของหัวข้อนั้น
export const MAX_TRAIN = 0;   // หน้าสรุปแสดงเป็นรายเดือน รายชื่อหลักสูตรทั้งหมดอยู่ใต้หน้าสรุป
const MAX_COMMITTEE = 4, MAX_WARN = 2, MAX_EVAL = 5;

export const SHEET_CSS = `
  .eh-sheet { width: 794px; max-width: 100%; margin: 0 auto; background: #fff; padding: 34px 38px; color: #1c2333;
    border-radius: 6px; box-shadow: 0 6px 28px rgba(15,35,90,.13); font-size: 12px; line-height: 1.45; box-sizing: border-box; }
  .eh-sheet * { box-sizing: border-box; }
  .eh-sheet h3 { margin: 0 0 6px; font-size: 12.5px; font-weight: 700; color: #0a2463; border-bottom: 1px solid #dfe5f0; padding-bottom: 4px;
    display: flex; justify-content: space-between; gap: 8px; }
  .eh-sheet h3 span { font-weight: 400; font-size: 11px; color: #64748b; }
  .eh-sheet table { width: 100%; border-collapse: collapse; }
  .eh-sheet td, .eh-sheet th { padding: 2px 4px; text-align: left; vertical-align: top; border-bottom: 1px solid #f0f3f9; font-size: 11.5px; }
  .eh-sheet th { color: #64748b; font-weight: 500; font-size: 10.5px; }
  .eh-sheet .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .eh-sheet .clip { display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; word-break: break-all; }
  .eh-sheet .muted { color: #64748b; font-size: 11px; }
  .eh-disc { margin-top: 8px; border: 1px solid #fde2c4; background: #fffaf3; border-radius: 6px; padding: 6px 8px; font-size: 11px; }
  .eh-disc-h { font-weight: 600; color: #9a4a0b; margin-bottom: 3px; }
  .eh-disc-r { padding: 2px 0; border-top: 1px dashed #f3d9bb; }
  .eh-bar { height: 4px; border-radius: 2px; background: #e8edf6; margin-top: 3px; position: relative; }
  .eh-bar i { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 2px; background: #0038C6; }
  .eh-empty-box { height: 92px; border: 1px dashed #cbd5e1; border-radius: 8px; display: flex; align-items: center; justify-content: center; color: #64748b; font-size: 11.5px; }
  .eh-two { display: grid; grid-template-columns: 1.15fr 1fr; gap: 12px 22px; margin-top: 12px; }
  .eh-two > div { min-width: 0; }
  .eh-tiles { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; margin-top: 12px; }
  .eh-sign { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-top: 10px; text-align: center; font-size: 11px; line-height: 1.35; break-inside: avoid; }
  .eh-sign > div { min-width: 0; }
  .eh-sign-line { margin-top: 18px; border-bottom: 1px dotted #64748b; text-align: left; color: #64748b; padding-bottom: 1px; }
  .eh-sign-name { margin-top: 4px; font-weight: 600; color: #1c2333; white-space: pre; overflow: hidden; text-overflow: ellipsis; }
  .eh-sign-title { font-size: 10px; color: #475569; line-height: 1.3; min-height: 26px; }
  @media screen and (max-width: 720px) {
    .eh-sign { grid-template-columns: repeat(2, 1fr); }
    .eh-sheet { padding: 20px 16px; }
    .eh-two { grid-template-columns: minmax(0, 1fr); }
    .eh-tiles { grid-template-columns: repeat(2, 1fr); }
  }
  @media print {
    @page { size: A4 portrait; margin: 10mm; }
    html, body { background: #fff !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    #root *:not(:has(.eh-sheet)):not(.eh-sheet):not(.eh-sheet *) { display: none !important; }
    #root, #root *:has(.eh-sheet) { display: block !important; padding: 0 !important; margin: 0 !important; max-width: none !important;
      min-height: 0 !important; background: #fff !important; }
    .eh-sheet { width: 100%; padding: 0; box-shadow: none; border-radius: 0; break-inside: avoid; zoom: var(--eh-fit, 1); }
  }
`;

const STATUS: Record<string, string> = { probation: "ทดลองงาน", passed: "พนักงานปัจจุบัน", transferred: "พนักงานปัจจุบัน (โอนย้าย)", resigned: "ลาออก" };

function Tile({ label, value, unit, note, alert }: { label: string; value: string; unit?: string; note: string; alert?: boolean }) {
  return (
    <div style={{ background: alert ? "#fef2f2" : "#f6f8fc", border: `1px solid ${alert ? "#fecaca" : "#e3e8f2"}`, borderRadius: 8, padding: "8px 10px" }}>
      <div style={{ fontSize: 10.5, color: "#64748b" }}>{alert ? "⚠ " : ""}{label}</div>
      <div style={{ fontSize: 20, fontWeight: 700, color: alert ? "#b91c1c" : "#0a2463", lineHeight: 1.25 }}>
        {value}{unit && <span style={{ fontSize: 11, fontWeight: 500, color: "#64748b" }}> {unit}</span>}
      </div>
      <div style={{ fontSize: 10, color: "#64748b" }}>{note}</div>
    </div>
  );
}

const Empty = ({ children }: { children: ReactNode }) => <div style={{ color: "#64748b", padding: "8px 0", fontSize: 11.5 }}>{children}</div>;
const More = ({ n, unit }: { n: number; unit: string }) => n > 0 ? <div className="muted" style={{ marginTop: 3 }}>และอีก {n} {unit}</div> : null;

/** ตารางผลงาน (แกนนอน) × ทักษะ (แกนตั้ง) แบ่งช่วง <60 / 60–79 / ≥80 ; ช่วงกลางกว้างกว่าเพื่อให้เห็นตำแหน่งชัด */
function TalentBox({ t }: { t: Talent | null }) {
  const S = 130, a = 26, b = 104;   // ขอบช่วงในพิกัด svg
  const pos = (v: number) => v < LOW ? v / LOW * a : v < HIGH ? a + (v - LOW) / (HIGH - LOW) * (b - a) : b + Math.min(1, (v - HIGH) / (100 - HIGH)) * (S - b);
  const g = t ? TALENT[t.key] : null;
  return (
    <div style={{ marginTop: 12, breakInside: "avoid" }}>
      <h3>การจัดกลุ่มศักยภาพบุคลากร (Talent Classification)<span>{t ? t.source.label : ""}</span></h3>
      {!t || !g ? <Empty>ยังไม่มีผลประเมินประจำปีที่บันทึกคะแนนรายด้าน จึงยังจัดกลุ่มไม่ได้</Empty> : (
        <div style={{ display: "grid", gridTemplateColumns: "120px minmax(0, 1fr)", gap: 16, alignItems: "center" }}>
          <svg viewBox="0 0 150 150" width={120} height={120} role="img" aria-label={`ผลงาน ${t.perf}% ทักษะ ${t.comp}%`}>
            <rect x={20} y={0} width={S} height={S} fill="#f6f8fc" stroke="#e3e8f2" />
            <rect x={20 + b} y={0} width={S - b} height={a} fill="#dcfce7" />
            <rect x={20 + a} y={0} width={b - a} height={a} fill="#e0e7ff" />
            <rect x={20} y={0} width={a} height={S} fill="#fee2e2" />
            <rect x={20} y={b} width={S} height={S - b} fill="#fee2e2" />
            {[a, b].map(v => <g key={v} stroke="#cbd5e1" strokeDasharray="2 2">
              <line x1={20 + v} y1={0} x2={20 + v} y2={S} /><line x1={20} y1={v} x2={20 + S} y2={v} />
            </g>)}
            <circle cx={20 + pos(t.perf)} cy={S - pos(t.comp)} r={5.5} fill="#0038C6" stroke="#fff" strokeWidth={1.5} />
            <text x={85} y={146} textAnchor="middle" fontSize={11} fill="#64748b">ผลงาน →</text>
            <text x={10} y={65} textAnchor="middle" fontSize={11} fill="#64748b" transform="rotate(-90 10 65)">ทักษะ →</text>
          </svg>
          <div>
            <span style={{ display: "inline-block", padding: "2px 10px", borderRadius: 999, fontWeight: 700, fontSize: 12.5, background: g.bg, color: g.fg }}>{g.name}</span>
            <div style={{ marginTop: 3, color: "#475569" }}>{g.trait}</div>
            <div style={{ marginTop: 2 }}><span className="muted">แนวทางบริหาร:</span> <b>{g.action}</b></div>
            <div className="muted" style={{ marginTop: 3 }}>
              เกรด {t.grade} · ผลงาน {t.perf}% · ทักษะ {t.comp}%{t.disc !== null && ` · วินัย ${t.disc}%`}{t.committee !== null && ` · กรรมการปี ${t.year} ${t.committee ? "✓" : "—"}`}
            </div>
            {t.why.length > 0 && <div style={{ marginTop: 2, fontSize: 11, color: "#9a4a0b" }}>
              {t.key === "ni" ? "" : "ยังไม่เข้ากลุ่มศักยภาพสูงเพราะ: "}{t.why.join(" · ")}
            </div>}
            {t.note && <div style={{ marginTop: 2, fontSize: 11, color: "#9a4a0b" }}>{t.note}</div>}
          </div>
        </div>
      )}
      <div className="muted" style={{ marginTop: 4, fontSize: 10.5 }}>ใช้ประกอบการพิจารณาร่วมกับอายุงาน ประสบการณ์ และความเห็นของผู้บังคับบัญชา ไม่ใช้คะแนนเพียงอย่างเดียวในการตัดสินเลื่อนตำแหน่ง</div>
    </div>
  );
}

/** จุดเด่น/ควรพัฒนา เทียบเป็นร้อยละของคะแนนเต็มแต่ละด้าน
 *  ห่างกันไม่เกิน 10% ถือว่าใกล้เคียงกัน ; ควรพัฒนา = ต่ำกว่าด้านที่ดีที่สุดเกิน 10% */
const GAP = 10;
function highlights(source: RadarSource) {
  const pct = source.axes.map(a => ({ label: a.label, p: Math.round(a.value / 5 * 100) }));
  const hi = Math.max(...pct.map(x => x.p)), lo = Math.min(...pct.map(x => x.p));
  if (hi - lo <= GAP) return { even: true as const };
  const list = (xs: typeof pct) => xs.slice(0, 3).map(x => x.label).join(", ") + (xs.length > 3 ? ` และอีก ${xs.length - 3} ด้าน` : "");
  const strong = pct.filter(x => x.p === hi), weak = pct.filter(x => x.p < hi - GAP).sort((a, b) => a.p - b.p);
  return {
    even: false as const,
    strong: `${list(strong)} (${hi}%)`,
    weak: weak.length === 1 ? `${weak[0].label} (${weak[0].p}%)` : `${list(weak)} (${weak[0].p}–${weak[weak.length - 1].p}%)`,
  };
}

export default function HistorySheet({ data, year, radar, previous, printedBy }: {
  data: History; year: number; radar: RadarSource | null; previous: RadarSource | null; printedBy: string;
}) {
  const e = data.employee;
  const training = data.training.filter(t => yearBE(t.course_date) === year);
  // หลักสูตรที่เป็นวิทยากรนับรวมเป็นการอบรมด้วย (1 หลักสูตร)
  const taught = training.filter(t => t.is_trainer).length;
  // จำนวนหลักสูตรที่เข้าอบรมรายเดือน (รวมที่เป็นวิทยากร) เฉพาะเดือนที่มีการอบรม
  const byMonth = MONTHS.map((m, i) => ({ m, n: training.filter(t => Number(t.course_date?.slice(5, 7)) === i + 1).length })).filter(x => x.n > 0);

  const late = Array.from({ length: 12 }, (_, i) => data.late.find(l => l.year_be === year && l.month === i + 1)?.minutes ?? null);
  const lateKnown = late.filter((m): m is number => m !== null);
  const lateSum = lateKnown.reduce((a, b) => a + b, 0);

  const comYear = data.committees.filter(c => c.year_be === year).length;
  const warnYear = data.warnings.filter(w => yearBE(w.warn_date) === year).length;
  const latestEval = data.evaluations.find(v => v.approved && v.percent !== null);
  const hl = radar && radar.axes.length > 1 ? highlights(radar) : null;
  const detailed = !!radar && radar.axes.every(a => a.detail);
  // ด้านวินัยเสียคะแนน → แจกแจงข้อที่ตรวจได้จากข้อมูลในระบบ (มาสาย อบรม ใบเตือน กรรมการ)
  const disc = detailed && radar!.year_be && radar!.total?.level_group
    && radar!.axes.some(a => a.label === "วินัยและการมีส่วนร่วม" && a.detail!.raw < a.detail!.raw_max)
    ? disciplineRows(data, radar!.year_be, radar!.total.level_group) : null;
  const discShown = disc && disc.length > 0 ? disc : null;

  // ตอนพิมพ์ ย่อทั้งแผ่นให้พอดี A4 หน้าเดียวเสมอ (รวมช่องลงชื่อ) — ความกว้างเนื้อหาบนจอ 718px เท่ากับพื้นที่พิมพ์ 190mm
  const sheetRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const PAGE_H = 1035;   // 277mm (A4 สูง 297mm ลบขอบ 10mm บนล่าง) ≈ 1047px เผื่อไว้เล็กน้อย
    const fit = () => {
      const el = sheetRef.current;
      if (!el) return;
      const cs = getComputedStyle(el);
      const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
      const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
      const h = (el.offsetHeight - padY) * ((el.clientWidth - padX) / 718);
      el.style.setProperty("--eh-fit", String(Math.min(1, PAGE_H / h)));
    };
    window.addEventListener("beforeprint", fit);
    return () => window.removeEventListener("beforeprint", fit);
  }, []);

  return (
    <div className="eh-sheet" ref={sheetRef}>
      <div style={{ display: "flex", alignItems: "center", gap: 14, borderBottom: "2px solid #0038C6", paddingBottom: 10 }}>
        <img src="/logo-nobg.png" alt="โรงพยาบาลเชียงราย ราม" style={{ height: 44 }} />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 17, fontWeight: 700, color: "#0a2463" }}>ประวัติพนักงาน</div>
          <div className="muted">โรงพยาบาลเชียงราย ราม</div>
        </div>
        <div style={{ textAlign: "right" }}>
          <div className="muted">ข้อมูลประจำปี</div>
          <div style={{ fontSize: 17, fontWeight: 700, color: "#0038C6" }}>{year}</div>
        </div>
      </div>

      <div style={{ marginTop: 12 }}>
        <div style={{ fontSize: 19, fontWeight: 700, color: "#0a2463" }}>{e.full_name}</div>
        <div style={{ color: "#475569" }}>{[e.position, e.department_name, e.division_name].filter(Boolean).join(" · ") || "—"}</div>
        <div className="muted" style={{ marginTop: 3, display: "flex", flexWrap: "wrap", gap: "2px 18px" }}>
          <span>รหัสพนักงาน {e.emp_code || "—"}</span>
          <span>เริ่มงาน {formatThaiDate(e.start_date)}</span>
          {e.emp_status === "resigned"
            ? <span>ลาออก {formatThaiDate(e.resign_date)}</span>
            : <span>อายุงาน {tenure(e.start_date)}</span>}
          <span>สถานะ {STATUS[e.emp_status] ?? e.emp_status}{e.emp_type ? ` (${e.emp_type})` : ""}</span>
        </div>
      </div>

      <div className="eh-tiles">
        <Tile label={`อบรม ปี ${year}`} value={String(training.length)} unit="หลักสูตร" note={`${byMonth.length} เดือนที่มีการอบรม${taught ? ` · รวมวิทยากร ${taught}` : ""}`} />
        <Tile label={`มาสายรวม ปี ${year}`} value={lateKnown.length ? fmtNum(lateSum) : "—"} unit={lateKnown.length ? "นาที" : undefined}
          note={lateKnown.length ? `บันทึกแล้ว ${lateKnown.length} เดือน` : "ไม่มีประวัติการมาทำงานสาย"} />
        <Tile label={`คณะกรรมการ ปี ${year}`} value={String(comYear)} unit="ชุด" note={`ทุกปีรวม ${data.committees.length} ชุด`} />
        <Tile label={`ตักเตือน ปี ${year}`} value={String(warnYear)} unit="ครั้ง" note={`ทุกปีรวม ${data.warnings.length} ครั้ง`} alert={warnYear > 0} />
        <Tile label="ผลประเมินล่าสุด" value={latestEval ? fmtNum(latestEval.percent!) : "—"} unit={latestEval ? `/ ${latestEval.max}` : undefined}
          note={latestEval ? `เกรด ${latestEval.grade ?? "—"} · ${latestEval.label}` : "ยังไม่มีผลที่อนุมัติแล้ว"} />
      </div>

      <div className="eh-two">
        <div>
          <h3>แผนภูมิเรดาร์ทักษะ<span>คะแนนเต็ม 5</span></h3>
          {radar ? <>
            <RadarChart axes={radar.axes} previous={previous?.axes} />
            <div className="muted" style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "2px 16px" }}>
              <span><span style={{ color: "#0038C6", fontWeight: 700 }}>━</span> {radar.label}</span>
              {previous && <span><span style={{ color: "#8a94a8", fontWeight: 700 }}>╌</span> {previous.label}</span>}
            </div>
          </> : <Empty>ยังไม่มีคะแนนประเมินประจำปี</Empty>}
        </div>
        <div>
          <h3>{detailed ? "คะแนนรายด้าน" : "คะแนนรายทักษะ"}{detailed ? <span>เทียบกับใบประเมิน</span> : previous && <span>ล่าสุด / ครั้งก่อน</span>}</h3>
          {radar ? <>
            {detailed ? <table>
              <thead><tr><th>ด้าน (น้ำหนัก)</th><th className="num">ตามใบ</th><th className="num">ได้จริง</th></tr></thead>
              <tbody>
                {radar.axes.map(a => { const d = a.detail!; return (
                  <tr key={a.label}>
                    <td>
                      <div className="clip" title={a.label}>{a.label} <span className="muted">({d.weight})</span></div>
                      <div className="eh-bar"><i style={{ width: `${Math.min(100, a.value / 5 * 100)}%` }} /></div>
                    </td>
                    <td className="num">{fmtNum(d.raw)}<span className="muted">/{fmtNum(d.raw_max)}</span></td>
                    <td className="num"><b>{d.score.toFixed(2)}</b><span className="muted">/{fmtNum(d.max)}</span></td>
                  </tr>); })}
                {radar.total && <tr>
                  <td><b>รวม</b></td><td />
                  <td className="num"><b>{radar.total.score.toFixed(2)}</b><span className="muted">/{radar.total.max}</span> · <b>{radar.total.grade}</b></td>
                </tr>}
              </tbody>
            </table> : <table><tbody>
              {radar.axes.map((a, i) => (
                <tr key={a.label}>
                  <td><div className="clip" title={a.label}>{a.label}</div></td>
                  <td className="num"><b>{a.value.toFixed(2)}</b>{previous && <span className="muted"> / {previous.axes[i]?.value.toFixed(2) ?? "—"}</span>}</td>
                </tr>
              ))}
            </tbody></table>}
            {hl && <div style={{ marginTop: 7, fontSize: 11.5 }}>
              {hl.even ? <div><b style={{ color: "#0a2463" }}>ภาพรวม:</b> ทุกด้านอยู่ในระดับใกล้เคียงกัน</div> : <>
                <div><b style={{ color: "#166534" }}>จุดเด่น:</b> {hl.strong}</div>
                <div><b style={{ color: "#b45309" }}>ควรพัฒนา:</b> {hl.weak}</div>
              </>}
            </div>}
            {discShown && <div className="eh-disc">
              <div className="eh-disc-h">วินัยและการมีส่วนร่วม: ข้อที่คะแนนตก (ปี {radar!.year_be})</div>
              {discShown.map(r => (
                <div key={r.label} className="eh-disc-r">
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <span>{r.label} <span className="muted">· {r.fact}</span></span>
                    <b style={{ color: r.score < 5 ? "#b91c1c" : "#166534", whiteSpace: "nowrap" }}>{r.score}/5</b>
                  </div>
                  {r.tip && <div className="muted">→ {r.tip}</div>}
                </div>
              ))}
              <div className="muted" style={{ marginTop: 2 }}>คิดตามเกณฑ์ในแบบประเมิน · การลาและกิจกรรม รพ. ดูจากใบประเมิน</div>
            </div>}
          </> : <Empty>—</Empty>}
        </div>

        <div>
          <h3>นาทีที่มาสายรายเดือน<span>ปี {year} · นาที</span></h3>
          {lateKnown.length ? <LateChart minutes={late} />
            : <div className="eh-empty-box">ไม่มีประวัติการมาทำงานสาย</div>}
        </div>
        <div>
          <h3>ประวัติคะแนนการประเมิน</h3>
          {data.evaluations.length === 0 ? <Empty>ยังไม่มีผลประเมิน</Empty> : <>
            <table>
              <thead><tr><th>รอบประเมิน</th><th className="num">คะแนน</th><th className="num">เกรด</th></tr></thead>
              <tbody>{data.evaluations.slice(0, MAX_EVAL).map(v => (
                <tr key={v.key}>
                  <td><div className="clip" title={v.label}>{v.label}{!v.approved && <span className="muted"> (รออนุมัติ)</span>}</div></td>
                  <td className="num">{v.percent === null ? "—" : fmtNum(v.percent)}<span className="muted"> / {v.max}</span></td>
                  <td className="num">{v.grade ?? "—"}</td>
                </tr>))}
              </tbody>
            </table>
            <More n={data.evaluations.length - MAX_EVAL} unit="รอบ" />
          </>}
        </div>

        <div>
          <h3>ประวัติการอบรม<span>ปี {year}</span></h3>
          {training.length === 0 ? <Empty>ไม่มีการอบรมในปีนี้</Empty> : <>
            <table>
              <thead><tr><th>เดือน</th><th className="num">จำนวนหลักสูตร</th></tr></thead>
              <tbody>{byMonth.map(x => (
                <tr key={x.m}><td>{x.m}</td><td className="num">{x.n}</td></tr>))}
              </tbody>
            </table>
            {taught > 0 && <div className="muted" style={{ marginTop: 3 }}>รวมที่เป็นวิทยากร {taught} หลักสูตร</div>}
          </>}
        </div>
        <div>
          <h3>ประวัติคณะกรรมการประจำปี</h3>
          {data.committees.length === 0 ? <Empty>ไม่มีรายการ</Empty> : <>
            <table><tbody>{data.committees.slice(0, MAX_COMMITTEE).map(c => (
              <tr key={c.id}>
                <td style={{ width: 36 }}>{c.year_be}</td>
                <td><div className="clip" title={c.committee}>{c.committee}{c.role ? <span className="muted"> · {c.role}</span> : null}</div></td>
              </tr>))}
            </tbody></table>
            <More n={data.committees.length - MAX_COMMITTEE} unit="ชุด" />
          </>}
          <h3 style={{ marginTop: 12 }}>ประวัติการได้รับการตักเตือน</h3>
          {data.warnings.length === 0 ? <Empty>ไม่มีรายการ</Empty> : <>
            <table><tbody>{data.warnings.slice(0, MAX_WARN).map(w => (
              <tr key={w.id}>
                <td style={{ whiteSpace: "nowrap", width: 70 }}>{formatThaiDate(w.warn_date)}</td>
                <td><b>{w.level}</b><div className="clip" title={w.reason}>{w.reason}</div></td>
              </tr>))}
            </tbody></table>
            <More n={data.warnings.length - MAX_WARN} unit="ครั้ง" />
          </>}
        </div>
      </div>

      <TalentBox t={classifyTalent(data, radar)} />

      <div className="eh-sign">
        {[
          { role: "พนักงานผู้ถูกประเมิน", name: e.full_name, title: e.position },
          { role: "หัวหน้าแผนก" },
          { role: "รองผู้อำนวยการฝ่าย" },
          { role: "", name: "นายอนุสิกข์ ทองแผ่น", title: "รองผู้อำนวยการฝ่ายบริหารค่าตอบแทนและพัฒนาคุณภาพ" },
        ].map((s, i) => (
          <div key={i}>
            <div className="eh-sign-line">ลงชื่อ</div>
            <div className="eh-sign-name">({s.name || " ".repeat(40)})</div>
            <div className="eh-sign-title">{s.title || "ตำแหน่ง ......................................"}</div>
            <div className="muted">{s.role || " "}</div>
            <div className="muted">วันที่ ......../......../........</div>
          </div>
        ))}
      </div>

      <div className="muted" style={{ marginTop: 8, paddingTop: 6, borderTop: "1px solid #dfe5f0", display: "flex", justifyContent: "space-between", gap: 12, fontSize: 10 }}>
        <span>พัฒนาโดย ฝ่ายบริหารค่าตอบแทนและพัฒนาคุณภาพ</span>
        <span>ออกโดย นายอนุสิกข์ ทองแผ่น รองผู้อำนวยการฝ่ายบริหารค่าตอบแทนและพัฒนาคุณภาพ · {formatThaiDate(new Date().toISOString())}</span>
      </div>
    </div>
  );
}
