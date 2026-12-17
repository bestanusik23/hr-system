import { MONTHS, yearBE, type History } from "./historyApi";

// เกณฑ์ด้าน "การปฏิบัติงานภายใต้กฎระเบียบ และการมีส่วนร่วม" ตามไฟล์ FM-HR-01-28 รุ่นที่ใช้ปี 2569
// เฉพาะข้อที่ตรวจได้จากข้อมูลในระบบ (มาสาย อบรม ใบเตือน กรรมการ) ; การลาและกิจกรรม รพ. ไม่มีในระบบ
export const lateScore = (min: number) => min <= 30 ? 5 : min <= 40 ? 4 : min <= 50 ? 3 : min <= 60 ? 2 : min <= 70 ? 1 : 0;
// ระดับ 1: มากกว่า 8 = 5, 8 = 4, 7 = 3, 6 = 2, น้อยกว่า 6 = 1
// ระดับ 2-4: มากกว่า 12 = 5, 12 = 4, 11 = 3, 10 = 2, น้อยกว่า 9 = 1 (ไฟล์ไม่ระบุ 9 หลักสูตร จึงนับเป็น 1)
export function trainScore(n: number, levelGroup: string) {
  const top = levelGroup === "1-2" ? 8 : 12;
  return n > top ? 5 : n === top ? 4 : n === top - 1 ? 3 : n === top - 2 ? 2 : 1;
}

export interface DetailRow { label: string; fact: string; score: number; tip: string | null; }

export function disciplineRows(data: History, year: number, levelGroup: string): DetailRow[] {
  const rows: DetailRow[] = [];
  const late = data.late.filter(l => l.year_be === year && l.minutes > 0);
  const lateSum = late.reduce((a, l) => a + l.minutes, 0);
  const ls = lateScore(lateSum);
  const worst = [...late].sort((a, b) => b.minutes - a.minutes).slice(0, 3).map(l => `${MONTHS[l.month - 1]} ${l.minutes}`).join(", ");
  rows.push({
    label: "ความตรงต่อเวลา", score: ls,
    fact: lateSum ? `มาสายรวม ${lateSum.toLocaleString("th-TH")} นาที` : "ไม่มีประวัติการมาทำงานสาย",
    tip: ls < 5 ? `ลดการมาสายลงอีก ${lateSum - 30} นาที (ทั้งปีไม่เกิน 30 นาที)${worst ? ` · เดือนที่สายมาก: ${worst} นาที` : ""}` : null,
  });

  const n = data.training.filter(t => yearBE(t.course_date) === year).length;
  const top = levelGroup === "1-2" ? 8 : 12;
  const ts = trainScore(n, levelGroup);
  rows.push({
    label: "การเข้ารับการอบรมประจำปี", score: ts, fact: `อบรม ${n} หลักสูตร`,
    tip: ts < 5 ? `อบรมเพิ่มอีก ${top + 1 - n} หลักสูตร (ต้องมากกว่า ${top} หลักสูตร/ปี)` : null,
  });

  const written = data.warnings.filter(w => yearBE(w.warn_date) === year && w.level.includes("ลายลักษณ์")).length;
  if (written > 0) rows.push({ label: "การรักษากฎระเบียบและวินัย", score: 0, fact: `ใบเตือนลายลักษณ์อักษร ${written} ใบ`, tip: "ไม่มีใบเตือนลายลักษณ์อักษรในปีถัดไป" });

  if (levelGroup === "1-2" && !data.committees.some(c => c.year_be === year))
    rows.push({ label: "การเป็นกรรมการ (นอกเหนือหน้าที่หลัก)", score: 0, fact: "ไม่ได้เป็นกรรมการชุดใด", tip: "เข้าร่วมคณะกรรมการของโรงพยาบาล 1 ชุด" });

  // แสดงเฉพาะข้อที่คะแนนตก (ไม่เต็ม 5)
  return rows.filter(r => r.score < 5).sort((a, b) => a.score - b.score);
}
