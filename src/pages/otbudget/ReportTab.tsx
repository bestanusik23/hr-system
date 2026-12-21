import { Fragment, useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { useAuth, hasRole } from "../../context/AuthContext";
import {
  type OtCategory, type OtMonthlyEntry, type OtFactor, type OtSignoff, type OtApproverOption, type OtUnitEntry,
  groupCategories, buildHeaderRows, headerPath, formatYearMonthShort, formatYearMonthLong, monthsOfFiscalYear,
  fmtNum, monthTotal, diffLabel, entryFor, OT_UNITS, positionLabel,
} from "./otBudgetApi";

const NAVY = "#1F3864";
const NAVY_2 = "#2F5597";
const BUDGET_BG = "#D9E2F3";

export default function ReportTab({ year, onYearChange }: {
  year: string; onYearChange: (y: string) => void;
}) {
  const { user } = useAuth();
  const [categories, setCategories] = useState<OtCategory[]>([]);
  const [entries, setEntries] = useState<OtMonthlyEntry[]>([]);
  const [unitEntries, setUnitEntries] = useState<OtUnitEntry[]>([]);
  const [factors, setFactors] = useState<OtFactor[]>([]);
  const [signoff, setSignoff] = useState<OtSignoff | null>(null);
  const [approverOptions, setApproverOptions] = useState<OtApproverOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyStep, setBusyStep] = useState<string | null>(null);
  const [editingStep, setEditingStep] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [printedAt, setPrintedAt] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setPrintedAt(new Date());
    window.addEventListener("beforeprint", refresh);
    return () => window.removeEventListener("beforeprint", refresh);
  }, []);

  function load() {
    setLoading(true);
    Promise.all([
      fetch(`/api/ot-budget/categories?year=${year}`).then(r => r.json()),
      fetch(`/api/ot-budget/monthly?year=${year}`).then(r => r.json()),
      fetch(`/api/ot-budget/factors?year=${year}`).then(r => r.json()),
      fetch(`/api/ot-budget/signoff?year=${year}`).then(r => r.json()),
    ]).then(([c, m, f, s]: [
      { ok: boolean; categories: OtCategory[] },
      { ok: boolean; entries: OtMonthlyEntry[]; units?: OtUnitEntry[] },
      { ok: boolean; factors: OtFactor[] },
      { ok: boolean; signoff: OtSignoff; approverOptions: OtApproverOption[] },
    ]) => {
      if (c.ok) setCategories(c.categories);
      if (m.ok) { setEntries(m.entries); setUnitEntries(m.units ?? []); }
      if (f.ok) setFactors(f.factors);
      if (s.ok) { setSignoff(s.signoff); setApproverOptions(s.approverOptions ?? []); }
      setLoading(false);
    }).catch(() => setLoading(false));
  }

  useEffect(() => { load(); }, [year]); // eslint-disable-line react-hooks/exhaustive-deps

  const groups = useMemo(() => groupCategories(categories), [categories]);
  // หัวตารางหลายชั้น (ปี 2570: ฝ่าย > หน่วยงาน > ER/OPD > ตำแหน่ง; ปีเก่า: กลุ่ม > หมวด)
  const headerRows = useMemo(() => buildHeaderRows(categories), [categories]);
  const allMonths = useMemo(() => monthsOfFiscalYear(year), [year]);
  // Months with no budget entered yet (not reached in the planning cycle) are
  // dropped from the table/stats entirely, rather than printed as a row of dashes.
  const months = useMemo(() =>
    allMonths.filter(m => monthTotal(entries, m).budget > 0),
  [allMonths, entries]);

  const yearTotals = useMemo(() => {
    let budget = 0, actual = 0;
    for (const m of months) { const t = monthTotal(entries, m); budget += t.budget; actual += t.actual; }
    return { budget, actual };
  }, [entries, months]);
  const monthsOverBudget = useMemo(() =>
    months.filter(m => { const t = monthTotal(entries, m); return t.actual > t.budget; }).length,
  [entries, months]);
  const pctUsed = yearTotals.budget > 0 ? (yearTotals.actual / yearTotals.budget) * 100 : 0;

  // สัดส่วนค่าใช้จ่ายแต่ละฝ่าย (หัวตารางชั้นบนสุด) เทียบกับยอดรวมทั้งตาราง — เริ่มแสดงปีงบ 2570
  const showDivisionShare = Number(year) >= 2570;
  const divisionShare = useMemo(() => {
    const rows: { division: string; budget: number; actual: number }[] = [];
    for (const c of [...categories].sort((a, b) => a.sort_order - b.sort_order)) {
      const division = headerPath(c)[0];
      let row = rows.find(r => r.division === division);
      if (!row) { row = { division, budget: 0, actual: 0 }; rows.push(row); }
      for (const m of months) {
        const e = entryFor(entries, m, c.id);
        row.budget += e?.budget_amount ?? 0;
        row.actual += e?.actual_amount ?? 0;
      }
    }
    const total = rows.reduce((t, r) => ({ budget: t.budget + r.budget, actual: t.actual + r.actual }), { budget: 0, actual: 0 });
    return { rows, total };
  }, [categories, entries, months]);
  const pct = (part: number, whole: number) => whole > 0 ? `${(part / whole * 100).toFixed(1)}%` : "-";

  // ฝ่ายการพยาบาลแยกหน่วยงาน: แสดงเฉพาะเดือนที่กรอกยอดแยกไว้
  const splitCats = useMemo(() => categories.filter(c => c.unit_split), [categories]);
  // เดือนเดียวกับตารางหลัก (เดือนที่ตั้งงบแล้ว) + เดือนที่มียอดแยกหน่วยงาน
  const unitMonths = useMemo(() => allMonths.filter(m => months.includes(m) || unitEntries.some(u => u.year_month === m)),
    [allMonths, months, unitEntries]);
  const unitCell = (m: string, catId: number, unit: string) =>
    unitEntries.find(u => u.year_month === m && u.category_id === catId && u.unit === unit);
  const unitMonthTotal = (m: string) => unitEntries.filter(u => u.year_month === m)
    .reduce((t, u) => ({ budget: t.budget + u.budget_amount, actual: t.actual + u.actual_amount }), { budget: 0, actual: 0 });

  const factorsByMonth = useMemo(() => {
    const map = new Map<string, OtFactor[]>();
    for (const f of factors) {
      if (!map.has(f.year_month)) map.set(f.year_month, []);
      map.get(f.year_month)!.push(f);
    }
    return map;
  }, [factors]);

  async function setSignoffStep(step: "preparer" | "reviewer" | "approver", status: "done" | "pending") {
    setBusyStep(step);
    await fetch("/api/ot-budget/signoff", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fiscal_year: year, step, status }),
    });
    setBusyStep(null);
    load();
  }

  async function setSignerName(step: "preparer" | "reviewer" | "approver", name: string, title: string) {
    setBusyStep(step);
    await fetch("/api/ot-budget/signoff", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fiscal_year: year, step, name, title }),
    });
    setBusyStep(null);
    load();
  }

  function exportExcel() {
    const aoa: (string | number)[][] = [];
    aoa.push([`ประมาณการ OT และจ่ายจริง ปี ${year}`]);
    aoa.push([]);
    // หัวตารางหลายชั้น: วางลงตาราง 2 มิติ แล้ว merge ช่องตาม colSpan/rowSpan
    const nCols = groups.reduce((n, g) => n + g.categories.length, 0) + 3;
    const top = aoa.length, depth = headerRows.length;
    const grid: (string | number)[][] = Array.from({ length: depth }, () => Array(nCols).fill(""));
    const merges: XLSX.Range[] = [];
    const taken = Array.from({ length: depth }, () => Array(nCols).fill(false));
    const place = (r: number, c: number, label: string, cs: number, rs: number) => {
      grid[r][c] = label;
      for (let y = r; y < r + rs; y++) for (let x = c; x < c + cs; x++) taken[y][x] = true;
      if (cs > 1 || rs > 1) merges.push({ s: { r: top + r, c }, e: { r: top + r + rs - 1, c: c + cs - 1 } });
    };
    place(0, 0, "เดือน", 1, depth);
    headerRows.forEach((row, r) => {
      let c = 1;
      for (const cell of row) {
        while (taken[r][c]) c++;
        place(r, c, cell.label, cell.colSpan, cell.rowSpan);
        c += cell.colSpan;
      }
    });
    place(0, nCols - 2, "Total", 1, depth);
    place(0, nCols - 1, "หมายเหตุ", 1, depth);
    aoa.push(...grid);

    for (const m of months) {
      const t = monthTotal(entries, m);
      const { diff, label } = diffLabel(t.budget, t.actual);
      const budgetRow: (string | number)[] = [`${formatYearMonthShort(m)} (Budget)`];
      const actualRow: (string | number)[] = [`${formatYearMonthShort(m)} (Actual)`];
      for (const g of groups) for (const c of g.categories) {
        const e = entryFor(entries, m, c.id);
        budgetRow.push(e?.budget_amount ?? 0);
        actualRow.push(e?.actual_amount ?? 0);
      }
      budgetRow.push(t.budget, "");
      actualRow.push(t.actual, label ? `${label} ${diff}` : "");
      aoa.push(budgetRow, actualRow);
    }

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!merges"] = merges;
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, year);

    if (unitMonths.length && splitCats.length) {
      const u: (string | number)[][] = [[`OT ฝ่ายการพยาบาล แยกหน่วยงาน ปี ${year}`], []];
      u.push(["เดือน", ...OT_UNITS.flatMap(x => [x.label, ...Array(splitCats.length - 1).fill("")]), "รวม"]);
      u.push(["", ...OT_UNITS.flatMap(() => splitCats.map(positionLabel)), ""]);
      for (const m of unitMonths) {
        const t = unitMonthTotal(m);
        u.push([`${formatYearMonthShort(m)} (Budget)`, ...OT_UNITS.flatMap(x => splitCats.map(c => unitCell(m, c.id, x.key)?.budget_amount ?? 0)), t.budget]);
        u.push([`${formatYearMonthShort(m)} (Actual)`, ...OT_UNITS.flatMap(x => splitCats.map(c => unitCell(m, c.id, x.key)?.actual_amount ?? 0)), t.actual]);
      }
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(u), "ฝ่ายการพยาบาล");
    }
    if (showDivisionShare) {
      const d: (string | number)[][] = [[`สัดส่วนค่าใช้จ่าย OT แยกตามฝ่าย ปี ${year}`], [],
        ["ฝ่าย", "Budget", "% ของงบรวม", "Actual", "% ของค่าใช้จ่ายรวม", "% ใช้งบของฝ่าย"]];
      for (const r of divisionShare.rows) d.push([r.division, r.budget, pct(r.budget, divisionShare.total.budget),
        r.actual, pct(r.actual, divisionShare.total.actual), pct(r.actual, r.budget)]);
      d.push(["รวม", divisionShare.total.budget, "100%", divisionShare.total.actual, "100%",
        pct(divisionShare.total.actual, divisionShare.total.budget)]);
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(d), "สัดส่วนตามฝ่าย");
    }
    XLSX.writeFile(wb, `ประมาณการ_OT_ปี_${year}.xlsx`);
  }

  // ตารางฝ่ายการพยาบาลแยกหน่วยงาน x ตำแหน่ง (RN, PN/NA)
  const unitSection = (cls: string) => unitMonths.length > 0 && splitCats.length > 0 && (
    <div className={`ot-unit-card ${cls}`} style={{ marginTop: 22, paddingTop: 16, borderTop: "2px solid #E6EBF5" }}>
      <div style={{ fontWeight: 800, color: NAVY, fontSize: 15, marginBottom: 4 }}>
        OT ฝ่ายการพยาบาล แยกหน่วยงานและตำแหน่ง — ปีงบ {year}
      </div>
      <div style={{ fontSize: 12, color: "#6B7A99", marginBottom: 12 }}>
        ยอดรวมเท่ากับหมวด {splitCats.map(c => c.name).join(" + ")} ในตารางหลัก · เดือนที่ยังไม่ได้กรอกยอดแยกหน่วยงานแสดงเป็น -
      </div>
      <div className="ot-table-wrap">
        <table className="ot-table" style={{ minWidth: 760 }}>
          <thead>
            <tr>
              <th className="ot-month-th" rowSpan={2} style={{ minWidth: 110 }}>เดือน</th>
              {OT_UNITS.map(u => <th key={u.key} colSpan={splitCats.length}>{u.label}</th>)}
              <th rowSpan={2}>รวม</th>
            </tr>
            <tr>
              {OT_UNITS.flatMap(u => splitCats.map(c => <th key={`${u.key}-${c.id}`}>{positionLabel(c)}</th>))}
            </tr>
          </thead>
          <tbody>
            {unitMonths.map(m => {
              const t = unitMonthTotal(m);
              return (
                <Fragment key={m}>
                  <tr>
                    <td className="ot-month-cell" rowSpan={2}>{formatYearMonthShort(m)}</td>
                    {OT_UNITS.flatMap(u => splitCats.map(c => (
                      <td key={`${u.key}-${c.id}`} style={{ background: BUDGET_BG }}>{fmtNum(unitCell(m, c.id, u.key)?.budget_amount ?? 0)}</td>
                    )))}
                    <td style={{ background: BUDGET_BG, fontWeight: 700 }}>{fmtNum(t.budget)}</td>
                  </tr>
                  <tr>
                    {OT_UNITS.flatMap(u => splitCats.map(c => {
                      const e = unitCell(m, c.id, u.key);
                      const over = (e?.actual_amount ?? 0) > (e?.budget_amount ?? 0) && (e?.actual_amount ?? 0) > 0;
                      return (
                        <td key={`${u.key}-${c.id}`} style={over ? { background: "#fee2e2", color: "#dc2626", fontWeight: 700 } : undefined}>
                          {fmtNum(e?.actual_amount ?? 0)}
                        </td>
                      );
                    }))}
                    <td style={{ fontWeight: 700, color: t.actual > t.budget && t.actual > 0 ? "#dc2626" : undefined }}>{fmtNum(t.actual)}</td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );

  const divisionSection = (cls: string) => showDivisionShare && divisionShare.rows.length > 0 && (
    <div className={`ot-division-share ${cls}`} style={{ marginTop: 22, paddingTop: 16, borderTop: "2px solid #E6EBF5" }}>
      <div style={{ fontWeight: 800, color: NAVY, fontSize: 15, marginBottom: 4 }}>สัดส่วนค่าใช้จ่าย OT แยกตามฝ่าย — ปีงบ {year}</div>
      <div style={{ fontSize: 12, color: "#6B7A99", marginBottom: 12 }}>
        % ของค่าใช้จ่ายรวม = จ่ายจริงของฝ่าย ÷ จ่ายจริงรวมทุกฝ่าย (เดือนที่ตั้งงบแล้ว)
      </div>
      <div className="ot-table-wrap">
        <table className="ot-table" style={{ minWidth: 640 }}>
          <thead>
            <tr>
              <th style={{ textAlign: "left" }}>ฝ่าย</th>
              <th>Budget</th><th>% ของงบรวม</th>
              <th>Actual</th><th>% ของค่าใช้จ่ายรวม</th><th>% ใช้งบของฝ่าย</th>
            </tr>
          </thead>
          <tbody>
            {divisionShare.rows.map(r => {
              const share = divisionShare.total.actual > 0 ? r.actual / divisionShare.total.actual * 100 : 0;
              return (
                <tr key={r.division}>
                  <td style={{ textAlign: "left", fontWeight: 700, color: "#334155" }}>{r.division}</td>
                  <td style={{ background: BUDGET_BG }}>{fmtNum(r.budget)}</td>
                  <td style={{ background: BUDGET_BG }}>{pct(r.budget, divisionShare.total.budget)}</td>
                  <td>{fmtNum(r.actual)}</td>
                  <td style={{ minWidth: 150 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <div style={{ flex: 1, height: 8, background: "#EEF2FA", borderRadius: 4, overflow: "hidden" }}>
                        <div style={{ width: `${share}%`, height: "100%", background: NAVY_2 }} />
                      </div>
                      <span style={{ fontWeight: 700, color: NAVY, minWidth: 44, textAlign: "right" }}>{pct(r.actual, divisionShare.total.actual)}</span>
                    </div>
                  </td>
                  <td style={r.actual > r.budget && r.actual > 0 ? { color: "#dc2626", fontWeight: 700 } : undefined}>{pct(r.actual, r.budget)}</td>
                </tr>
              );
            })}
            <tr style={{ fontWeight: 800 }}>
              <td style={{ textAlign: "left" }}>รวม</td>
              <td style={{ background: BUDGET_BG }}>{fmtNum(divisionShare.total.budget)}</td>
              <td style={{ background: BUDGET_BG }}>100%</td>
              <td>{fmtNum(divisionShare.total.actual)}</td>
              <td>{divisionShare.total.actual > 0 ? "100%" : "-"}</td>
              <td>{pct(divisionShare.total.actual, divisionShare.total.budget)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );

  if (loading) return <div style={{ padding: 40, textAlign: "center", color: "#94a3b8" }}>กำลังโหลด…</div>;

  return (
    <div id="ot-report" style={{ fontFamily: "'Sarabun', sans-serif" }}>
      <style>{`
        .ot-credit { display: none; }
        .ot-print-only { display: none; }
        .ot-table-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; }
        .ot-table { border-collapse: collapse; font-size: 12px; min-width: 1100px; }
        .ot-table th, .ot-table td { border: 1px solid #C9D3E8; padding: 4px 7px; text-align: center; white-space: nowrap; }
        .ot-table thead th { background: ${NAVY}; color: #fff; font-weight: 700; position: sticky; top: 0; z-index: 2; }
        .ot-table td.ot-month-cell, .ot-table th.ot-month-th { position: sticky; left: 0; z-index: 1; text-align: left; background: #fff; }
        .ot-table thead th.ot-month-th { z-index: 3; background: ${NAVY}; }

        /* Print: everything (stats + table + legend + factors + signoff) must fit one A4 landscape
           page, matching the original Excel ปะหน้า sheet's print area — so this drops decorative
           chrome (card borders/shadows) and shrinks hard. */
        @media print {
          .print-hide { display: none !important; }
          body { margin: 0; background: #fff; }
          @page { size: A4 landscape; margin: 6mm; }
          /* Without this, browsers drop background colors by default — the navy header row's
             white text then prints invisible on white paper. */
          #ot-report, #ot-report * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          #ot-report { font-size: 7pt; }
          #ot-report h2 { font-size: 12pt; line-height: 34px !important; }
          .ot-title-row { margin: 0 0 6px !important; min-height: 34px !important; }
          .ot-logo { height: 34px !important; }
          .ot-table thead tr:not(:first-child) th { font-size: 5.6pt; letter-spacing: -0.15px; }
          .ot-table.ot-wide { font-size: 5.4pt; }
          .ot-table.ot-wide thead th { font-size: 5pt !important; }
          .ot-report-card { border: none !important; box-shadow: none !important; padding: 0 !important; border-radius: 0 !important; }
          .ot-stats-row { grid-template-columns: repeat(4, 1fr) !important; gap: 6px !important; margin-bottom: 8px !important; }
          .ot-stats-row > div { padding: 3px 8px !important; border-radius: 4px !important; }
          .ot-stats-row > div > div:first-child { font-size: 6.5pt !important; }
          .ot-stats-row > div > div:last-child { font-size: 10pt !important; }
          .ot-table-wrap { overflow: visible !important; }
          .ot-table { width: 100%; min-width: 0; table-layout: fixed; font-size: 6.3pt; }
          .ot-table th, .ot-table td { padding: 1px 2px !important; white-space: normal; word-break: break-word; }
          .ot-table th.ot-month-th, .ot-table td.ot-month-cell { position: static !important; width: 42px; }
          .ot-table thead th { position: static !important; }
          .ot-legend { font-size: 6.3pt !important; gap: 8px !important; margin-top: 4px !important; }
          .ot-swatch { width: 8px !important; height: 8px !important; }
          .ot-factors-card { border: none !important; box-shadow: none !important; padding: 4px 0 0 !important;
            border-top: 1px solid #C9D3E8 !important; border-radius: 0 !important; margin-top: 6px !important; }
          .ot-factors-card > div:first-child { font-size: 7pt !important; margin-bottom: 4px !important; }
          .ot-factors-card ul { font-size: 6.3pt !important; }
          .ot-credit { display: block; margin-top: 10px; padding-top: 3px; border-top: 1px solid #C9D3E8;
            text-align: right; font-size: 6pt; color: #64748b; }
          .ot-signoff-row { margin-top: 14px !important; gap: 10px !important; }
          .ot-signoff-row * { font-size: 7pt !important; }
          .ot-print-only { display: block; }
          .ot-division-share { break-before: page; border-top: none !important; margin-top: 0 !important; }
          .ot-division-share .ot-table { width: auto; min-width: 0 !important; table-layout: auto; font-size: 8pt; }
          .ot-unit-card { break-before: page; border-top: none !important; margin-top: 0 !important; }
          .ot-unit-card .ot-table { width: 100%; font-size: 7pt; }
        }
      `}</style>

      {/* Controls */}
      <div className="print-hide" style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 14, flexWrap: "wrap" }}>
        <label style={{ fontSize: 13, color: "#334155", display: "flex", alignItems: "center", gap: 6 }}>
          ปีงบ:
          <input type="number" value={year} onChange={e => onYearChange(e.target.value)}
                 style={{ width: 90, padding: "6px 10px", borderRadius: 8, border: "1px solid #E6EBF5", fontFamily: "inherit" }} />
        </label>
        <button onClick={() => window.print()} style={{ padding: "8px 16px", borderRadius: 8, border: "none",
          background: NAVY, color: "#fff", fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>
          🖨️ พิมพ์
        </button>
        <button onClick={exportExcel} style={{ padding: "8px 16px", borderRadius: 8, border: `1.5px solid ${NAVY}`,
          background: "#fff", color: NAVY, fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit" }}>
          📥 Export Excel
        </button>
      </div>

      {/* Report card — title, summary, table and legend together as one page */}
      <div className="ot-report-card" style={{ background: "#fff", border: "1px solid #E6EBF5", borderRadius: 14,
        boxShadow: "0 2px 10px rgba(20,40,90,.05)", padding: "20px 22px", marginBottom: 16 }}>
        <div className="ot-title-row" style={{ position: "relative", margin: "0 0 16px", minHeight: 48 }}>
          <img className="ot-logo" src="/logo-nobg.png" alt="Chiangrai Ram Hospital"
            style={{ position: "absolute", left: 0, top: "50%", transform: "translateY(-50%)", height: 48, objectFit: "contain" }} />
          <h2 style={{ textAlign: "center", color: NAVY, fontSize: 20, fontWeight: 800, margin: 0, lineHeight: "48px" }}>
            ประมาณการ OT และจ่ายจริง ปี {year}
          </h2>
        </div>

        {/* Summary stat row — shown on screen and in print (compact in print, see .ot-stats-row rules) */}
        <div className="ot-stats-row" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px,1fr))", gap: 10, marginBottom: 18 }}>
          {[
            { label: "งบประมาณรวม", value: fmtNum(yearTotals.budget) },
            { label: "จ่ายจริงสะสม", value: fmtNum(yearTotals.actual) },
            { label: "% การใช้งบ", value: `${pctUsed.toFixed(1)}%` },
            { label: "เดือนที่เกินงบ", value: String(monthsOverBudget) },
          ].map(s => (
            <div key={s.label} style={{ background: "#F6F8FD", borderRadius: 10, padding: "10px 14px" }}>
              <div style={{ fontSize: 11, color: "#6B7A99" }}>{s.label}</div>
              <div style={{ fontSize: 18, fontWeight: 800, color: NAVY }}>{s.value}</div>
            </div>
          ))}
        </div>

        {/* Table */}
        <div className="ot-table-wrap">
          <table className={categories.length > 20 ? "ot-table ot-wide" : "ot-table"}>
            <thead>
              {headerRows.map((row, r) => (
                <tr key={r}>
                  {r === 0 && <th className="ot-month-th" rowSpan={headerRows.length} style={{ minWidth: 110 }}>เดือน</th>}
                  {row.map(cell => <th key={cell.key} colSpan={cell.colSpan} rowSpan={cell.rowSpan}>{cell.label}</th>)}
                  {r === 0 && <th rowSpan={headerRows.length}>Total</th>}
                  {r === 0 && <th rowSpan={headerRows.length}>หมายเหตุ</th>}
                </tr>
              ))}
            </thead>
            <tbody>
              {months.map(m => {
                const t = monthTotal(entries, m);
                const { diff, label } = diffLabel(t.budget, t.actual);
                const factorsThisMonth = factorsByMonth.get(m) ?? [];
                return (
                  <Fragment key={m}>
                    <tr>
                      <td className="ot-month-cell" rowSpan={2}>
                        {formatYearMonthShort(m)}
                        {factorsThisMonth.length > 0 && <span title="มีปัจจัยที่มีผล" style={{ marginLeft: 4 }}>📌</span>}
                      </td>
                      {groups.flatMap(g => g.categories).map(c => {
                        const e = entryFor(entries, m, c.id);
                        return <td key={c.id} style={{ background: BUDGET_BG }}>{fmtNum(e?.budget_amount ?? 0)}</td>;
                      })}
                      <td style={{ background: BUDGET_BG, fontWeight: 700 }}>{fmtNum(t.budget)}</td>
                      <td rowSpan={2} style={{ color: label === "มากกว่า" ? "#dc2626" : label === "น้อยกว่า" ? "#16a34a" : "#94a3b8", fontWeight: 700 }}>
                        {label ? `${label} ${fmtNum(diff)}` : "-"}
                      </td>
                    </tr>
                    <tr>
                      {groups.flatMap(g => g.categories).map(c => {
                        const e = entryFor(entries, m, c.id);
                        const over = (e?.actual_amount ?? 0) > (e?.budget_amount ?? 0) && (e?.actual_amount ?? 0) > 0;
                        return (
                          <td key={c.id} style={over ? { background: "#fee2e2", color: "#dc2626", fontWeight: 700 } : undefined}>
                            {fmtNum(e?.actual_amount ?? 0)}
                          </td>
                        );
                      })}
                      <td style={{ fontWeight: 700 }}>{fmtNum(t.actual)}</td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Legend */}
        <div className="ot-legend" style={{ display: "flex", gap: 18, flexWrap: "wrap", fontSize: 12, color: "#334155", marginTop: 14 }}>
          <div><span className="ot-swatch" style={{ display: "inline-block", width: 14, height: 14, background: BUDGET_BG, border: "1px solid #C9D3E8", marginRight: 6, verticalAlign: "middle" }} />Budget</div>
          <div><span className="ot-swatch" style={{ display: "inline-block", width: 14, height: 14, background: "#fff", border: "1px solid #C9D3E8", marginRight: 6, verticalAlign: "middle" }} />Actual</div>
          <div><span className="ot-swatch" style={{ display: "inline-block", width: 14, height: 14, background: "#fee2e2", border: "1px solid #fca5a5", marginRight: 6, verticalAlign: "middle" }} />Actual เกิน Budget ของหมวดนั้น</div>
          <div><span style={{ color: "#dc2626", fontWeight: 700, marginRight: 4 }}>■</span>มากกว่างบ</div>
          <div><span style={{ color: "#16a34a", fontWeight: 700, marginRight: 4 }}>■</span>น้อยกว่างบ</div>
        </div>

        {/* ฝ่ายการพยาบาล แยกหน่วยงาน x ตำแหน่ง: บนจออยู่ใต้ตารางหลัก ตอนพิมพ์ย้ายไปหน้า 2 (หลังลายเซ็น) */}
        {unitSection("print-hide")}

        {/* สัดส่วนค่าใช้จ่ายแต่ละฝ่าย (ปีงบ 2570 เป็นต้นไป): บนจออยู่ใต้ตารางหลัก ตอนพิมพ์ขึ้นหน้าใหม่ท้ายเอกสาร */}
        {divisionSection("print-hide")}
      </div>

      {/* Factors */}
      {factors.length > 0 && (
        <div className="ot-factors-card" style={{ background: "#fff", border: "1px solid #E6EBF5", borderRadius: 12, padding: "14px 18px", marginBottom: 16 }}>
          <div style={{ fontWeight: 800, color: NAVY, marginBottom: 10 }}>ปัจจัยที่มีผลต่อค่าล่วงเวลา</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px,1fr))", gap: 14 }}>
            {allMonths.filter(m => factorsByMonth.has(m)).map(m => (
              <div key={m}>
                <div style={{ fontWeight: 700, fontSize: 12.5, color: NAVY_2, marginBottom: 4 }}>{formatYearMonthLong(m)}</div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: "#334155" }}>
                  {factorsByMonth.get(m)!.sort((a, b) => a.sort_order - b.sort_order).map(f => (
                    <li key={f.id} style={{ marginBottom: 3 }}>{f.factor_text}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Signoff */}
      <div className="ot-signoff-row" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px,1fr))", gap: 20, marginTop: 28 }}>
        {([
          { key: "preparer" as const, label: "ผู้จัดทำ", name: signoff?.preparer_name, status: signoff?.preparer_status, roles: ["hr", "admin", "deputyHR"] },
          { key: "reviewer" as const, label: "ผู้ตรวจสอบ", name: signoff?.reviewer_name, status: signoff?.reviewer_status, roles: ["admin", "deputyHR"] },
          { key: "approver" as const, label: "ผู้อนุมัติ", name: signoff?.approver_name, status: signoff?.approver_status, roles: ["admin", "deputyHR"] },
        ]).map(s => {
          const canAct = hasRole(user, ...s.roles);
          const canEditName = hasRole(user, "hr", "admin", "deputyHR");
          const done = s.status === "done";
          const isEditing = editingStep === s.key;
          return (
            <div key={s.key} style={{ textAlign: "center" }}>
              <div style={{ minHeight: 46, display: "flex", alignItems: "flex-end", justifyContent: "center", marginBottom: 6 }}>
                {isEditing ? (
                  s.key === "approver" ? (
                    <select autoFocus value={editName} onChange={e => setEditName(e.target.value)}
                      className="print-hide"
                      style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid #E6EBF5", fontFamily: "inherit", fontSize: 12 }}>
                      <option value="">— เลือกผู้อนุมัติ —</option>
                      {approverOptions.map(o => <option key={o.name} value={o.name}>{o.name}</option>)}
                    </select>
                  ) : (
                    <input autoFocus value={editName} onChange={e => setEditName(e.target.value)}
                      className="print-hide" placeholder="ชื่อผู้ลงนาม"
                      style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid #E6EBF5", fontFamily: "inherit", fontSize: 12, textAlign: "center" }} />
                  )
                ) : (
                  s.name && <span style={{ fontSize: 13, color: "#334155" }}>( {s.name} )</span>
                )}
              </div>
              <div style={{ borderTop: "1px solid #94a3b8", paddingTop: 6, fontSize: 13, fontWeight: 700, color: NAVY }}>{s.label}</div>
              {done && <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>✓ ดำเนินการแล้ว</div>}

              <div className="print-hide" style={{ display: "flex", gap: 6, justifyContent: "center", marginTop: 8, flexWrap: "wrap" }}>
                {canEditName && (isEditing ? (
                  <>
                    <button disabled={busyStep === s.key} onClick={() => {
                      const title = s.key === "approver" ? approverOptions.find(o => o.name === editName)?.title ?? "" : "";
                      setSignerName(s.key, editName, title); setEditingStep(null);
                    }} style={{ padding: "5px 12px", borderRadius: 8, border: "none", fontSize: 11.5, fontWeight: 700,
                      cursor: "pointer", fontFamily: "inherit", background: NAVY, color: "#fff" }}>บันทึกชื่อ</button>
                    <button onClick={() => setEditingStep(null)} style={{ padding: "5px 12px", borderRadius: 8,
                      border: "1px solid #E6EBF5", fontSize: 11.5, cursor: "pointer", fontFamily: "inherit",
                      background: "#fff", color: "#64748b" }}>ยกเลิก</button>
                  </>
                ) : (
                  <button onClick={() => { setEditingStep(s.key); setEditName(s.name ?? ""); }}
                    style={{ padding: "5px 12px", borderRadius: 8, border: "1px solid #E6EBF5", fontSize: 11.5,
                      cursor: "pointer", fontFamily: "inherit", background: "#fff", color: "#64748b" }}>
                    ✏️ แก้ชื่อ
                  </button>
                ))}
                {canAct && !isEditing && (
                  <button disabled={busyStep === s.key}
                    onClick={() => setSignoffStep(s.key, done ? "pending" : "done")}
                    style={{ padding: "5px 14px", borderRadius: 8, border: "none", fontSize: 11.5,
                      fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
                      background: done ? "#f1f5f9" : NAVY, color: done ? "#475569" : "#fff" }}>
                    {busyStep === s.key ? "กำลังบันทึก…" : done ? "ยกเลิกการดำเนินการ" : `กด${s.label === "ผู้จัดทำ" ? "จัดทำ" : s.label === "ผู้ตรวจสอบ" ? "ตรวจสอบ" : "อนุมัติ"}`}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {divisionSection("ot-print-only")}
      {unitSection("ot-print-only")}

      {/* Print-only credit: which system produced this document, and when */}
      <div className="ot-credit">
        พิมพ์จากระบบบริหารทรัพยากรบุคคล โรงพยาบาลเชียงราย ราม (HR System v3.0) · พิมพ์เมื่อ{" "}
        {printedAt.toLocaleDateString("th-TH", { day: "numeric", month: "long", year: "numeric" })}{" "}
        {printedAt.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })} น.
      </div>
    </div>
  );
}
