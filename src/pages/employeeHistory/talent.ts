// การจัดกลุ่มศักยภาพบุคลากร (Talent Classification) จากผลประเมินประจำปีรายด้าน — ใช้ในรายงานสรุปรายแผนกสำหรับผู้บริหาร
// ผลงาน = KPI + งานคุณภาพ ; ทักษะ = การเรียนรู้ มนุษยสัมพันธ์ ภาวะผู้นำ ; วินัย = กฎระเบียบและการมีส่วนร่วม
// ร้อยละคิดจากคะแนนถ่วงน้ำหนักของด้านที่อยู่ในกลุ่มนั้น เทียบคะแนนเต็มถ่วงน้ำหนัก (ตัดทศนิยม ไม่ปัด)
const PERF = ["ผลงานตาม KPI", "งานคุณภาพ", "บริหารฝ่ายด้านงานคุณภาพ"];
const COMP = ["การเรียนรู้และพัฒนา", "มนุษยสัมพันธ์และสื่อสาร", "ภาวะผู้นำและบริหาร"];
const DISC = ["วินัยและการมีส่วนร่วม"];
export const LOW = 60, HIGH = 80;

export type TalentKey = "hp" | "po" | "co" | "ni";
export const TALENT_ORDER: TalentKey[] = ["hp", "po", "co", "ni"];
export const TALENT: Record<TalentKey, { name: string; trait: string; action: string; bg: string; fg: string }> = {
  hp: { name: "High Performer", trait: "ผลงานสูง ทักษะสูง", action: "พิจารณาพัฒนาสู่หัวหน้างาน", bg: "#dcfce7", fg: "#166534" },
  po: { name: "High Potential", trait: "ผลงานดี มีศักยภาพ", action: "วางแผนพัฒนาความเป็นผู้นำ", bg: "#e0e7ff", fg: "#3730a3" },
  co: { name: "Core Employee", trait: "ผลงานและทักษะอยู่ในเกณฑ์", action: "รักษามาตรฐานและพัฒนาต่อ", bg: "#f1f5f9", fg: "#334155" },
  ni: { name: "Need Improvement", trait: "ผลงานหรือทักษะต่ำกว่าเกณฑ์", action: "จัดทำแผนพัฒนารายบุคคล", bg: "#fee2e2", fg: "#991b1b" },
};

export interface TalentInput {
  level_group: string; grade: string; scores: { label: string; score: number; max: number }[];
  committees: number; written: number;
}
export interface Talent {
  key: TalentKey; perf: number; comp: number; disc: number | null; committee: boolean | null; why: string[]; note: string | null;
}

function pct(scores: TalentInput["scores"], labels: string[]) {
  const xs = scores.filter(s => labels.includes(s.label));
  const max = xs.reduce((a, s) => a + s.max, 0);
  return max > 0 ? Math.floor(xs.reduce((a, s) => a + s.score, 0) / max * 100) : null;
}

export function classifyTalent(r: TalentInput): Talent | null {
  const perf = pct(r.scores, PERF), comp = pct(r.scores, COMP), disc = pct(r.scores, DISC);
  if (perf === null || comp === null) return null;
  const committee = r.level_group === "1-2" ? r.committees > 0 : null;

  // อิงเกรดของใบประเมิน: D = ไม่ผ่าน, C = ผ่านพอดี, B ขึ้นไป (≥ 80%) จึงเข้ากลุ่มศักยภาพสูงได้
  const failed = r.grade === "D" || r.grade === "F";
  const gradeHigh = ["A", "B+", "B"].includes(r.grade);

  const why: string[] = [];
  let key: TalentKey;
  if (failed || perf < LOW || comp < LOW) {
    key = "ni";
    if (failed) why.push(`เกรด ${r.grade} ไม่ผ่านเกณฑ์`);
  } else {
    const top: TalentKey | null = comp >= HIGH ? (perf >= HIGH ? "hp" : "po") : null;
    if (top) {
      if (!gradeHigh) why.push(`เกรด ${r.grade} (ต้อง B ขึ้นไป)`);
      if (disc !== null && disc < HIGH) why.push(`วินัย ${disc}% (ต้อง ≥ ${HIGH}%)`);
      if (r.written > 0) why.push("มีใบเตือนลายลักษณ์อักษรในปีนี้");
      if (committee === false) why.push("ยังไม่ได้เป็นกรรมการ (ระดับ 1–2 ต้อง ≥ 1 ชุด)");
    }
    key = top && why.length === 0 ? top : "co";
  }
  // วินัยต่ำไม่ทำให้ตกกลุ่มเอง (เกรดรวมสะท้อนแล้ว) แต่แจ้งเป็นจุดที่ควรพัฒนา
  const note = disc !== null && disc < LOW ? `วินัย ${disc}% ต่ำกว่า ${LOW}% ควรพัฒนา` : null;
  return { key, perf, comp, disc, committee, why, note };
}
