import { useState } from "react";

interface Category { id: number; name: string; weight_points: number; rater_roles_json: string; self_score: number; sort_order: number; }
interface Item { id: number; category_id: number; text: string; max_score: number; stat_metric: string | null; sort_order: number; }
interface ScoreRow { item_id: number; rater_role: string; score: number | null; reason: string | null; created_by: string | null; }
interface Stats {
  period_start: string | null; period_end: string | null; sick_leave_days: number; personal_leave_days: number;
  vacation_leave_days: number; late_minutes: number; training_count: number;
  hospital_activity_count: number; committee_count: number; warning_count: number;
}
interface Comment { source: string; item_order: number; text: string; }
interface CategoryBreakdown { category_id: number; raw_by_rater: Record<string, number>; category_raw: number; category_raw_max: number; category_weighted: number; }
interface ScoreResult { total_raw_score: number; total_raw_max: number; total_weighted_score: number; total_percent: number; grade: string; category_breakdown: CategoryBreakdown[]; }
interface PrintData {
  ok: boolean; error?: string;
  document_no: string; print_count: number; is_copy: boolean; printed_by_name: string;
  evaluation: Record<string, unknown>;
  template: { level_group: string; label: string };
  categories: Category[]; items: Item[]; scores: ScoreRow[]; stats: Stats | null;
  comments: Comment[]; score_result: ScoreResult;
}
interface Props { evalId: number; onClose: () => void; }

// ผู้ลงนามฝั่งฝ่ายบุคคลตามแบบฟอร์ม FM-HR-01-28
const HR_SIGNER = "รอง ผอ.ฝ่ายบริหารค่าตอบแทนและพัฒนาคุณภาพ";
const RATER_LABEL: Record<string, string> = {
  self: "ตนเอง",
  head: "หัวหน้าแผนก", deputy: "รองผู้อำนวยการฝ่าย", quality_head: "หัวหน้าส่วนงานคุณภาพ",
  hr: "ฝ่ายบุคคล", director: "ผู้อำนวยการ/ผู้ได้รับมอบหมาย",
};
const fmt = (n: number) => String(Math.round(n * 100) / 100);
const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const COMMENT_LABEL: Record<string, string> = {
  self_strength: "จุดแข็ง (ผู้รับการประเมิน)", self_development: "สิ่งที่ต้องพัฒนา (ผู้รับการประเมิน)",
  head_strength: "จุดแข็ง (หัวหน้าแผนก)", head_development: "สิ่งที่ต้องพัฒนา (หัวหน้าแผนก)",
  deputy_strength: "จุดแข็ง (รองผู้อำนวยการฝ่าย)", deputy_development: "สิ่งที่ต้องพัฒนา (รองผู้อำนวยการฝ่าย)",
  director_comment: "ความคิดเห็นผู้อำนวยการ", hr_comment: "ความเห็นเพิ่มเติมจาก HR",
  next_year_kpi: "ตัวชี้วัดการปฏิบัติงานหลัก/ผลงานที่คาดหวังปีถัดไป", dev_plan: "แผนพัฒนารายบุคคล",
  training_recommend: "หลักสูตรที่ควรเข้ารับการอบรม",
};

function thaiDate(d: string | null | undefined): string {
  if (!d) return "—";
  try {
    return new Date(d).toLocaleDateString("th-TH", { day: "numeric", month: "long", year: "numeric" });
  } catch { return String(d); }
}

function generatePrintHTML(data: PrintData): string {
  const ev = data.evaluation;
  const cats = [...data.categories].sort((a, b) => a.sort_order - b.sort_order);
  const items = data.items;
  const scoreByItemRater = new Map<string, ScoreRow>();
  for (const s of data.scores) scoreByItemRater.set(`${s.item_id}:${s.rater_role}`, s);
  const breakdownByCategory = new Map(data.score_result.category_breakdown.map(b => [b.category_id, b]));

  const raterNames = new Map<string, string>();
  for (const s of data.scores) if (s.created_by && !raterNames.has(s.rater_role)) raterNames.set(s.rater_role, s.created_by);

  const categoryTables = cats.map(cat => {
    const raters = JSON.parse(cat.rater_roles_json) as string[];
    const columns = cat.self_score ? ["self", ...raters] : raters;
    const catItems = items.filter(i => i.category_id === cat.id).sort((a, b) => a.sort_order - b.sort_order);
    const breakdown = breakdownByCategory.get(cat.id);
    const itemRows = catItems.map(item => `
      <tr>
        <td style="text-align:left">${esc(item.text)}</td>
        <td class="center">${item.max_score}</td>
        ${columns.map(r => {
          const s = scoreByItemRater.get(`${item.id}:${r}`);
          return `<td class="center">${s?.score != null ? fmt(s.score) : "—"}</td>`;
        }).join("")}
      </tr>`).join("");
    const selfSum = catItems.reduce((s, i) => s + (scoreByItemRater.get(`${i.id}:self`)?.score ?? 0), 0);
    const subtotalCells = columns.map(r =>
      `<td class="center bold">${r === "self" ? fmt(selfSum) : breakdown ? fmt(breakdown.raw_by_rater[r] ?? 0) : "—"}</td>`).join("");
    return `
      <div class="keep">
      <table style="margin-bottom:6px">
        <thead>
          <tr><th colspan="${columns.length + 2}" class="sec-title">${esc(cat.name)} (เต็ม ${cat.weight_points} คะแนน)</th></tr>
          <tr class="bg2">
            <th style="text-align:left">หัวข้อการประเมิน</th>
            <th class="center" style="width:9%">เต็ม</th>
            ${columns.map(r => `<th class="center" style="width:13%">${RATER_LABEL[r] ?? r}</th>`).join("")}
          </tr>
        </thead>
        <tbody>
          ${itemRows}
          <tr style="background:#ebebeb">
            <td class="right bold">รวมคะแนนดิบ</td>
            <td class="center">${breakdown?.category_raw_max ?? "—"}</td>
            ${subtotalCells}
          </tr>
        </tbody>
      </table>
      <div style="text-align:right;font-size:9.5pt;margin-bottom:10px">
        คะแนนที่ได้: <strong>${breakdown ? fmt(breakdown.category_weighted) : "—"}</strong> / ${cat.weight_points}
      </div>
      </div>`;
  }).join("");

  // 2 รายการต่อแถว เพื่อให้แบบประเมินจบใน 2 หน้า
  const st = data.stats;
  const statList: [string, string][] = st ? [
    ["ลาป่วย", `${st.sick_leave_days} วัน`], ["ลากิจ", `${st.personal_leave_days} วัน`],
    ["ลาพักผ่อน", `${st.vacation_leave_days} วัน`], ["มาสาย", `${st.late_minutes} นาที`],
    ["จำนวนหลักสูตรอบรม", `${st.training_count} หลักสูตร`], ["กิจกรรมโรงพยาบาล", `${st.hospital_activity_count} กิจกรรม`],
    ["คณะกรรมการ", `${st.committee_count} คณะ`], ["ใบเตือน", `${st.warning_count} ใบ`],
  ] : [];
  const statsRows = st
    ? [0, 2, 4, 6].map(i => `<tr>${statList.slice(i, i + 2).map(([k, v]) =>
        `<td style="width:30%">${k}</td><td class="center" style="width:20%">${v}</td>`).join("")}</tr>`).join("")
    : `<tr><td colspan="4" class="center" style="color:#888">ไม่มีข้อมูล</td></tr>`;

  const commentBlocks = Object.entries(COMMENT_LABEL).map(([source, label]) => {
    const list = data.comments.filter(c => c.source === source).sort((a, b) => a.item_order - b.item_order);
    if (list.length === 0) return "";
    return `
      <div style="margin-bottom:8px">
        <div class="bold" style="font-size:9.5pt">${label}</div>
        <ul style="padding-left:18px;margin:2px 0">
          ${list.map(c => `<li>${esc(c.text)}</li>`).join("")}
        </ul>
      </div>`;
  }).join("");

  const signerRoles = [...new Set(cats.flatMap(c => JSON.parse(c.rater_roles_json) as string[]))];
  const signatureBoxes = [
    { label: "ผู้รับการประเมิน", name: "" },
    ...signerRoles.filter(r => r !== "hr").map(r => ({
      label: RATER_LABEL[r] ?? r,
      name: raterNames.get(r) ?? (r === "head" ? String(ev.snap_department_head ?? "") : r === "deputy" ? String(ev.snap_deputy_director ?? "") : ""),
    })),
    { label: HR_SIGNER, name: "" },
  ];
  const sigBoxesHTML = signatureBoxes.map(b => `
    <td class="center" style="width:${Math.floor(100 / signatureBoxes.length)}%;vertical-align:top;padding:38px 4px 6px">
      <div style="border-top:1px solid #000;margin:0 6px;padding-top:4px;min-height:22px">${esc(b.name)}</div>
      <div style="font-size:9pt;margin-top:2px">${b.label}</div>
      <div style="font-size:8.5pt;color:#555">วันที่ ……/……/………</div>
    </td>`).join("");

  const todayTH = new Date().toLocaleDateString("th-TH", { day: "numeric", month: "long", year: "numeric" });

  return `<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="UTF-8">
<title>แบบประเมินผลการปฏิบัติงานประจำปี — ${ev.snap_full_name}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@300;400;600;700&display=swap" rel="stylesheet">
<style>
  @page { size: A4 portrait; margin: 10mm 10mm 10mm 14mm; }
  *  { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Sarabun', Arial, sans-serif; font-size: 10pt; color: #000; background: #fff; line-height: 1.4; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #333; padding: 3px 6px; vertical-align: middle; }
  .no-border td, .no-border th { border: none; }
  .bg2 { background: #efefef; }
  .bold { font-weight: 700; }
  .center { text-align: center; }
  .right { text-align: right; }
  .keep { break-inside: avoid; page-break-inside: avoid; }
  .doc-no { font-family: Arial, sans-serif; font-size: 8pt; text-align: right; white-space: nowrap; }
  .sec-title { background: #c0c8d8; font-weight: 700; text-align: center; padding: 4px; font-size: 10pt; }
  .watermark { position: fixed; top: 45%; left: 50%; transform: translate(-50%,-50%) rotate(-42deg);
    font-size: 88pt; font-weight: 900; color: rgba(180,0,0,0.07); pointer-events: none; z-index: 9999;
    letter-spacing: 0.25em; font-family: Arial, sans-serif; }
  @media screen {
    body { background: #d0d5dc; }
    .print-bar { background: #0038C6; padding: 10px 20px; display: flex; gap: 8px; align-items: center;
      position: sticky; top: 0; z-index: 100; box-shadow: 0 2px 8px rgba(0,0,0,.25); }
    .print-bar span { color: rgba(255,255,255,.8); font-size: 11pt; flex: 1; }
    .btn-print { background: #fff; color: #0038C6; border: none; border-radius: 6px;
      padding: 8px 20px; font-size: 11pt; font-family: 'Sarabun', sans-serif; font-weight: 700; cursor: pointer; }
    .btn-close { background: rgba(255,255,255,.15); color: #fff; border: 1.5px solid rgba(255,255,255,.4);
      border-radius: 6px; padding: 8px 16px; font-size: 11pt; font-family: 'Sarabun', sans-serif; cursor: pointer; }
    .page-wrap { max-width: 230mm; margin: 20px auto; padding: 0 16px; }
    .paper { background: #fff; width: 210mm; margin: 0 auto 20px; padding: 10mm 10mm 10mm 14mm;
      box-shadow: 0 4px 20px rgba(0,0,0,.18); }
  }
  @media print {
    .print-bar { display: none !important; }
    .paper { padding: 0; box-shadow: none; }
    body { background: #fff; }
  }
</style>
</head>
<body>
${data.is_copy ? '<div class="watermark">COPY</div>' : ""}

<div class="print-bar">
  <span>แบบประเมินผลการปฏิบัติงานประจำปี — ${ev.snap_full_name} &nbsp;|&nbsp; ${data.document_no}</span>
  <button class="btn-print" onclick="window.print()">🖨️ พิมพ์</button>
  <button class="btn-close" onclick="window.close()">✕ ปิด</button>
</div>

<div class="page-wrap">
<div class="paper">

  <table class="no-border" style="margin-bottom:5px">
    <tr>
      <td style="width:28%;vertical-align:middle">
        <img src="/logo.png" style="height:52px;object-fit:contain;display:block" alt="CRR Logo">
      </td>
      <td style="width:44%;text-align:center;vertical-align:middle">
        <div style="font-size:13.5pt;font-weight:700">แบบประเมินผลการปฏิบัติงานประจำปี</div>
        <div style="font-size:9.5pt;color:#333;margin-top:2px">${ev.round_name} (พ.ศ. ${ev.year_be})</div>
      </td>
      <td style="width:28%" class="doc-no">
        <strong>${data.document_no}</strong>
      </td>
    </tr>
  </table>
  <div style="border-top:2.5px solid #0038C6;border-bottom:1px solid #aab;margin-bottom:8px"></div>

  <table class="no-border" style="margin-bottom:6px">
    <tr>
      <td style="width:13%;font-weight:700">ชื่อ-นามสกุล</td>
      <td style="width:37%;border-bottom:1px solid #000">${ev.snap_full_name}</td>
      <td style="width:13%;font-weight:700;padding-left:14px">รหัสพนักงาน</td>
      <td style="width:37%;border-bottom:1px solid #000">${ev.snap_emp_code ?? "—"}</td>
    </tr>
    <tr style="height:7px"></tr>
    <tr>
      <td style="font-weight:700">ตำแหน่ง</td>
      <td style="border-bottom:1px solid #000">${ev.snap_position ?? "—"}</td>
      <td style="font-weight:700;padding-left:14px">แผนก / ฝ่าย</td>
      <td style="border-bottom:1px solid #000">${ev.snap_department ?? "—"} / ${ev.snap_division ?? "—"}</td>
    </tr>
    <tr style="height:7px"></tr>
    <tr>
      <td style="font-weight:700">ระดับพนักงาน</td>
      <td style="border-bottom:1px solid #000">ระดับ ${ev.snap_job_level}</td>
      <td style="font-weight:700;padding-left:14px">วันที่สรุปผล</td>
      <td style="border-bottom:1px solid #000">${thaiDate(ev.completed_at as string)}</td>
    </tr>
  </table>

  ${categoryTables}

  <table style="margin-bottom:10px">
    <tr class="bg2">
      <th class="center">คะแนนรวม (เต็ม 100)</th>
      <th class="center">เกรด</th>
    </tr>
    <tr>
      <td class="center bold" style="font-size:15pt">${data.score_result.total_weighted_score.toFixed(2)}</td>
      <td class="center bold" style="font-size:15pt">${data.score_result.grade}</td>
    </tr>
    <tr>
      <td colspan="2" class="center" style="font-size:8.5pt;color:#333">
        A = 90 ขึ้นไป &nbsp;|&nbsp; B+ 85–89.99 &nbsp;|&nbsp; B 80–84.99 &nbsp;|&nbsp; C+ 70–79.99 &nbsp;|&nbsp; C 60–69.99 &nbsp;|&nbsp; F ต่ำกว่า 60
        <br>ตัดทศนิยม 2 ตำแหน่ง ไม่ปัดขึ้น
      </td>
    </tr>
  </table>

  <table style="margin-bottom:10px">
    <tr><th colspan="4" class="sec-title">สถิติการปฏิบัติงาน${data.template.level_group === "4" ? " (วันลา มาสาย อบรม ไม่นำมาคิดคะแนน)" : ""}</th></tr>
    ${statsRows}
  </table>

  ${commentBlocks ? `<div style="margin-bottom:10px">${commentBlocks}</div>` : ""}

  <table class="keep">
    <tr><td colspan="${signatureBoxes.length}" class="sec-title">ลายมือชื่อผู้เกี่ยวข้อง</td></tr>
    <tr>${sigBoxesHTML}</tr>
  </table>

  <div style="border-top:1.5px solid #000;padding-top:6px;margin-top:10px;display:flex;justify-content:space-between;font-size:8.5pt;color:#444">
    <span>พิมพ์โดย: ${data.printed_by_name} &nbsp;|&nbsp; วันที่พิมพ์: ${todayTH}</span>
    <span>${data.document_no}</span>
  </div>

</div>
</div>
</body>
</html>`;
}

export default function AnnualEvalPrintModal({ evalId, onClose }: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handlePrint() {
    setLoading(true); setError("");
    try {
      const r = await fetch(`/api/annual-eval/evaluations/${evalId}/print`, { method: "POST" });
      const d = await r.json() as PrintData;
      if (!d.ok) { setError(d.error ?? "เกิดข้อผิดพลาด"); return; }

      const html = generatePrintHTML(d);
      const win = window.open("", "_blank", "width=900,height=1100,scrollbars=yes");
      if (!win) { setError("ไม่สามารถเปิดหน้าต่างพิมพ์ได้ กรุณาอนุญาต popup"); return; }
      win.document.open();
      win.document.write(html);
      win.document.close();
      onClose();
    } catch {
      setError("เกิดข้อผิดพลาดในการเชื่อมต่อ");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: "fixed", inset: 0, background: "rgba(10,22,56,.55)",
        display: "flex", alignItems: "center", justifyContent: "center", zIndex: 200, padding: 24 }}>
      <div style={{ background: "#fff", borderRadius: 12, width: "100%", maxWidth: 440,
        boxShadow: "0 24px 60px rgba(0,56,198,.25)", border: "1px solid #c4cfee",
        borderTop: "4px solid #0038C6", padding: "28px 28px 24px" }}>

        <div style={{ fontSize: 17, fontWeight: 800, color: "#0a1628", marginBottom: 6 }}>
          🖨️ พิมพ์แบบประเมินประจำปี
        </div>
        <div style={{ fontSize: 12, color: "#64748b", marginBottom: 20, lineHeight: 1.6 }}>
          ระบบจะสร้างเลขที่เอกสาร <strong>FM-HR-01-28</strong> พร้อม Running Number
          โดยอัตโนมัติ (แยกจากเลขที่ของแบบประเมินทดลองงาน)<br />
          หากพิมพ์ซ้ำจะใช้เลขที่เดิมและแสดงตราประทับ <strong>COPY</strong>
        </div>

        {error && (
          <div style={{ background: "#fee2e2", border: "1px solid #fecaca", borderRadius: 7,
            padding: "10px 14px", fontSize: 12, color: "#dc2626", marginBottom: 16 }}>
            {error}
          </div>
        )}

        <div style={{ display: "flex", gap: 10 }}>
          <button onClick={onClose} disabled={loading}
            style={{ flex: 1, padding: "12px 0", borderRadius: 7, border: "1.5px solid #c4cfee",
              background: "#fff", cursor: "pointer", fontFamily: "inherit", fontSize: 13, color: "#475569" }}>
            ยกเลิก
          </button>
          <button onClick={handlePrint} disabled={loading}
            style={{ flex: 2, padding: "12px 0", borderRadius: 7, border: "none",
              background: loading ? "#94a3b8" : "#0038C6", color: "#fff", fontWeight: 700,
              cursor: loading ? "not-allowed" : "pointer", fontFamily: "inherit", fontSize: 13 }}>
            {loading ? "กำลังเตรียมเอกสาร…" : "🖨️ เปิดหน้าต่างพิมพ์"}
          </button>
        </div>
      </div>
    </div>
  );
}
