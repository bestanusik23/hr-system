import * as XLSX from "xlsx";
import type { EmployeeOption } from "./historyApi";

export interface LateImport { minutes: Map<number, number>; unmatched: string[]; unreadable: string[]; column: string; }

const norm = (v: unknown) => String(v ?? "").replace(/\s+/g, "");
const stripZeros = (s: string) => s.replace(/^0+/, "");

/** อ่านไฟล์ Excel ที่มีคอลัมน์ "รหัส…" และ "สาย/นาที" ; คนเดียวกันหลายแถว (รายวัน) จะรวมนาทีให้ */
export async function readLateFile(file: File, employees: EmployeeOption[]): Promise<LateImport> {
  const wb = XLSX.read(await file.arrayBuffer());
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, blankrows: false });
    for (let h = 0; h < Math.min(rows.length, 20); h++) {
      const head = Array.from(rows[h], norm);
      const codeCol = head.findIndex(c => c.includes("รหัส"));
      const usable = (c: string) => !c.includes("สายงาน") && !c.includes("ครั้ง");
      let minCol = head.findIndex(c => usable(c) && c.includes("สาย") && c.includes("นาที"));
      if (minCol < 0) minCol = head.findIndex(c => usable(c) && c.includes("สาย"));
      if (minCol < 0) minCol = head.findIndex(c => usable(c) && c.includes("นาที"));
      if (codeCol < 0 || minCol < 0) continue;

      const exact = new Map(employees.filter(e => e.emp_code).map(e => [e.emp_code!, e.id]));
      const loose = new Map<string, number | null>();   // Excel มักตัดศูนย์นำหน้ารหัส ; null = ซ้ำกัน ไม่เดา
      for (const [code, id] of exact) loose.set(stripZeros(code), loose.has(stripZeros(code)) ? null : id);

      const out: LateImport = { minutes: new Map(), unmatched: [], unreadable: [], column: head[minCol] };
      for (const r of rows.slice(h + 1)) {
        const code = norm(r[codeCol]);
        if (!/\d/.test(code)) continue;
        const id = exact.get(code) ?? loose.get(stripZeros(code));
        if (!id) { if (!out.unmatched.includes(code)) out.unmatched.push(code); continue; }
        const raw = norm(r[minCol]).replace(/,/g, "");
        if (raw === "" || raw === "-") continue;
        const n = Number(raw);
        // ค่าระหว่าง 0–1 คือเซลล์ชนิด "เวลา" ของ Excel ไม่ใช่จำนวนนาที จึงไม่เดาหน่วย
        if (!Number.isFinite(n) || n < 0 || (n > 0 && n < 1)) { out.unreadable.push(`${code} (${raw})`); continue; }
        out.minutes.set(id, (out.minutes.get(id) ?? 0) + n);
      }
      for (const [id, n] of out.minutes) out.minutes.set(id, Math.round(n));
      return out;
    }
  }
  throw new Error('ไม่พบหัวคอลัมน์ "รหัสพนักงาน" และ "นาทีมาสาย" ในไฟล์นี้');
}
