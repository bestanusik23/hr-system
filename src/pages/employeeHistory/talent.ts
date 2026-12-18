import { yearBE, type History, type RadarSource } from "./historyApi";

// การจัดกลุ่มศักยภาพบุคลากร (Talent Classification) จากผลประเมินประจำปีรายด้าน
// ผลงาน = KPI + งานคุณภาพ ; ทักษะ = การเรียนรู้ มนุษยสัมพันธ์ ภาวะผู้นำ ; วินัย = กฎระเบียบและการมีส่วนร่วม
// ร้อยละคิดจากคะแนนถ่วงน้ำหนักของด้านที่อยู่ในกลุ่มนั้น เทียบคะแนนเต็มถ่วงน้ำหนัก
const PERF = ["ผลงานตาม KPI", "งานคุณภาพ", "บริหารฝ่ายด้านงานคุณภาพ"];
const COMP = ["การเรียนรู้และพัฒนา", "มนุษยสัมพันธ์และสื่อสาร", "ภาวะผู้นำและบริหาร"];
const DISC = ["วินัยและการมีส่วนร่วม"];
export const LOW = 60, HIGH = 80;

export type TalentKey = "hp" | "po" | "co" | "ni";
export const TALENT: Record<TalentKey, { name: string; trait: string; action: string; bg: string; fg: string }> = {
  hp: { name: "High Performer", trait: "ผลงานสูง ทักษะสูง", action: "พิจารณาพัฒนาสู่หัวหน้างาน", bg: "#dcfce7", fg: "#166534" },
  po: { name: "High Potential", trait: "ผลงานดี มีศักยภาพ", action: "วางแผนพัฒนาความเป็นผู้นำ", bg: "#e0e7ff", fg: "#3730a3" },
  co: { name: "Core Employee", trait: "ผลงานและทักษะอยู่ในเกณฑ์", action: "รักษามาตรฐานและพัฒนาต่อ", bg: "#f1f5f9", fg: "#334155" },
  ni: { name: "Need Improvement", trait: "ผลงานหรือทักษะต่ำกว่าเกณฑ์", action: "จัดทำแผนพัฒนารายบุคคล", bg: "#fee2e2", fg: "#991b1b" },
};

export interface Talent {
  key: TalentKey; source: RadarSource; year: number; levelGroup: string; grade: string;
  perf: number; comp: number; disc: number | null; committee: boolean | null; why: string[]; note: string | null;
}

function pct(src: RadarSource, labels: string[]) {
  const axes = src.axes.filter(a => a.detail && labels.includes(a.label));
  const max = axes.reduce((s, a) => s + a.detail!.max, 0);
  return max > 0 ? Math.floor(axes.reduce((s, a) => s + a.detail!.score, 0) / max * 100) : null;
}

/** ใช้แหล่งคะแนนที่เลือกอยู่ถ้ามีคะแนนรายด้าน ไม่เช่นนั้นใช้ผลประเมินประจำปีล่าสุดที่มีคะแนนรายด้าน */
export function classifyTalent(data: History, selected: RadarSource | null): Talent | null {
  const ok = (r: RadarSource | null): r is RadarSource =>
    !!r && !!r.year_be && !!r.total?.level_group && r.axes.length > 0 && r.axes.every(a => a.detail);
  const src = ok(selected) ? selected : data.radar.filter(ok).sort((a, b) => b.year_be! - a.year_be!)[0];
  if (!src) return null;
  const perf = pct(src, PERF), comp = pct(src, COMP), disc = pct(src, DISC);
  if (perf === null || comp === null) return null;
  const year = src.year_be!, levelGroup = src.total!.level_group!;
  const committee = levelGroup === "1-2" ? data.committees.some(c => c.year_be === year) : null;
  const written = data.warnings.some(w => yearBE(w.warn_date) === year && w.level.includes("ลายลักษณ์"));

  // อิงเกรดของใบประเมิน: D = ไม่ผ่าน, C = ผ่านพอดี, B ขึ้นไป (≥ 80%) จึงเข้ากลุ่มศักยภาพสูงได้
  const grade = src.total!.grade;
  const failed = grade === "D" || grade === "F";
  const gradeHigh = ["A", "B+", "B"].includes(grade);

  const why: string[] = [];
  let key: TalentKey;
  if (failed || perf < LOW || comp < LOW) {
    key = "ni";
    if (failed) why.push(`เกรด ${grade} ไม่ผ่านเกณฑ์`);
  } else {
    const top: TalentKey | null = comp >= HIGH ? (perf >= HIGH ? "hp" : "po") : null;
    if (top) {
      if (!gradeHigh) why.push(`เกรด ${grade} (ต้อง B ขึ้นไป)`);
      if (disc !== null && disc < HIGH) why.push(`วินัย ${disc}% (ต้อง ≥ ${HIGH}%)`);
      if (written) why.push("มีใบเตือนลายลักษณ์อักษรในปีนี้");
      if (committee === false) why.push("ยังไม่ได้เป็นกรรมการ (ระดับ 1–2 ต้อง ≥ 1 ชุด)");
    }
    key = top && why.length === 0 ? top : "co";
  }
  // วินัยต่ำไม่ทำให้ตกกลุ่มเอง (เกรดรวมสะท้อนแล้ว) แต่แจ้งเป็นจุดที่ควรพัฒนา
  const note = disc !== null && disc < LOW ? `วินัย ${disc}% ต่ำกว่า ${LOW}% ควรพัฒนา` : null;
  return { key, source: src, year, levelGroup, grade, perf, comp, disc, committee, why, note };
}
