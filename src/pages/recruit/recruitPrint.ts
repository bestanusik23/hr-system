// หน้าพิมพ์ / บันทึก PDF ประวัติผู้สมัครงาน (A4)
export interface ApplicantPrintData {
  name: string;
  summary: [label: string, value: string][];   // แผนก, วันที่สมัคร, อายุ ฯลฯ
  fields: [label: string, value: string][];    // คำตอบจากใบสมัคร
  status: [label: string, value: string][];    // สถานะการพิจารณา
  printedBy: string;
}

// ข้อมูลมาจากฟอร์มที่บุคคลภายนอกกรอก ต้อง escape ทุกค่าก่อนเขียนลงหน้าต่างใหม่
function esc(s: string): string {
  return s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}

function rows(list: [string, string][]): string {
  return list.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v.trim()) || "—"}</td></tr>`).join("");
}

export function applicantPrintHTML(d: ApplicantPrintData, origin: string): string {
  const today = new Date().toLocaleDateString("th-TH", { day: "numeric", month: "long", year: "numeric" });
  return `<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="UTF-8">
<title>ประวัติผู้สมัครงาน — ${esc(d.name)}</title>
<link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700&display=swap" rel="stylesheet">
<style>
  @page { size: A4 portrait; margin: 12mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Sarabun', Arial, sans-serif; font-size: 10.5pt; color: #000; line-height: 1.45; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  th, td { border: 1px solid #555; padding: 5px 8px; vertical-align: top; text-align: left;
    overflow-wrap: anywhere; white-space: pre-wrap; }
  th { width: 38%; background: #f1f4fa; font-weight: 600; }
  tr { break-inside: avoid; }
  h2 { font-size: 11.5pt; margin: 14px 0 6px; border-left: 4px solid #0038C6; padding-left: 8px; break-after: avoid; }
  .head { display: flex; align-items: center; gap: 14px; border-bottom: 2.5px solid #0038C6; padding-bottom: 8px; }
  .head img { height: 52px; }
  .head .title { font-size: 15pt; font-weight: 700; }
  .head .sub { font-size: 9.5pt; color: #333; }
  .name { font-size: 14pt; font-weight: 700; margin: 12px 0 2px; }
  .summary { display: flex; flex-wrap: wrap; gap: 4px 20px; }
  .foot { margin-top: 16px; border-top: 1px solid #000; padding-top: 6px; font-size: 8.5pt; color: #444;
    display: flex; justify-content: space-between; gap: 12px; }
  @media screen {
    body { background: #d0d5dc; }
    .bar { position: sticky; top: 0; display: flex; gap: 8px; justify-content: center; background: #0038C6; padding: 10px; }
    .bar button { font-family: inherit; font-size: 11pt; font-weight: 700; border: none; border-radius: 6px;
      padding: 8px 20px; cursor: pointer; background: #fff; color: #0038C6; }
    .paper { background: #fff; max-width: 210mm; margin: 20px auto; padding: 12mm; box-shadow: 0 4px 20px rgba(0,0,0,.18); }
  }
  @media print { .bar { display: none; } }
</style>
</head>
<body>
<div class="bar">
  <button onclick="window.print()">🖨️ พิมพ์ / บันทึก PDF</button>
  <button onclick="window.close()">✕ ปิด</button>
</div>
<div class="paper">
  <div class="head">
    <img src="${origin}/logo.png" alt="">
    <div>
      <div class="title">ประวัติผู้สมัครงาน</div>
      <div class="sub">โรงพยาบาลเชียงรายราม</div>
    </div>
  </div>
  <div class="name">${esc(d.name)}</div>
  <div class="summary">${d.summary.map(([k, v]) => `<span>${esc(k)}: <b>${esc(v)}</b></span>`).join("")}</div>
  <h2>ข้อมูลจากใบสมัคร</h2>
  <table>${rows(d.fields)}</table>
  ${d.status.length ? `<h2>การพิจารณา</h2><table>${rows(d.status)}</table>` : ""}
  <div class="foot">
    <span>พิมพ์โดย: ${esc(d.printedBy)} | วันที่พิมพ์: ${today}</span>
    <span>เอกสารมีข้อมูลส่วนบุคคล ใช้ภายในเพื่อการสรรหาเท่านั้น</span>
  </div>
</div>
</body>
</html>`;
}

// เปิดหน้าต่างพิมพ์ คืน false ถ้า popup ถูกบล็อก
export function openApplicantPrint(d: ApplicantPrintData): boolean {
  const win = window.open("", "_blank", "width=900,height=1100,scrollbars=yes");
  if (!win) return false;
  win.document.open();
  win.document.write(applicantPrintHTML(d, window.location.origin));
  win.document.close();
  return true;
}
