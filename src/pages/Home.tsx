import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { formatThaiDate } from "../utils/date";

interface LicenseAlert {
  id: number; full_name: string; position: string | null;
  license_number: string; license_expiry: string;
  division_name: string | null; days_left: number;
}

interface ProbationEmployee {
  id: number; full_name: string; position: string | null; start_date: string | null;
  emp_status: string; department_name: string | null; division_name: string | null;
  eval_rounds?: number;
}
interface EvalSummary { employee_id: number; round: number; status: string; }
interface ProbationAlert {
  employeeId: number; full_name: string; position: string | null;
  division_name: string | null; round: 30 | 60 | 90; daysLeft: number;
}

function toGregorianBE(dateStr: string): Date {
  const d = new Date(dateStr);
  if (d.getFullYear() >= 2500) return new Date(d.getFullYear() - 543, d.getMonth(), d.getDate());
  return d;
}
function daysSinceStart(dateStr: string | null) {
  if (!dateStr) return null;
  return Math.floor((Date.now() - toGregorianBE(dateStr).getTime()) / 86400000);
}

/* ─── SVG Icons ─── */
const IcUsers = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>
    <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>
  </svg>
);
const IcSearch = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
    <line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/>
  </svg>
);
const IcClipboard = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 11l3 3L22 4"/>
    <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>
  </svg>
);
const IcAward = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="8" r="6"/>
    <path d="M15.5 13.5L17 22l-5-3-5 3 1.5-8.5"/>
  </svg>
);
const IcBook = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/>
    <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>
  </svg>
);
const IcArrows = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/>
    <path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>
  </svg>
);
const IcChart = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
  </svg>
);
const IcUserCog = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="9" cy="7" r="4"/><path d="M3 21v-2a4 4 0 0 1 4-4h3"/>
    <circle cx="19" cy="19" r="2"/><path d="M19 15v2M19 21v-1M16 19h2M21 19h-1M17.1 16.1l.7.7M21.2 21.2l-.7-.7M17.1 21.9l.7-.7M21.2 17l-.7.7"/>
  </svg>
);
const IcBuilding = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="9" width="18" height="13" rx="1"/><path d="M3 9l9-6 9 6"/>
    <line x1="9" y1="22" x2="9" y2="13"/><line x1="15" y1="22" x2="15" y2="13"/>
  </svg>
);
const IcFlow = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="5" cy="6" r="2"/><circle cx="19" cy="6" r="2"/><circle cx="12" cy="18" r="2"/>
    <path d="M7 6h10"/><path d="M6.5 7.5l4.5 9"/><path d="M17.5 7.5l-4.5 9"/>
  </svg>
);
const IcCoins = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18M7 6h1v4"/>
    <path d="m16.71 13.88.7.71-2.82 2.82"/>
  </svg>
);
const IcTimeline = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="3" y1="5" x2="21" y2="5"/>
    <rect x="3" y="8" width="10" height="3" rx="1"/>
    <rect x="8" y="13" width="13" height="3" rx="1"/>
    <line x1="3" y1="19" x2="21" y2="19"/>
  </svg>
);
const IcFileText = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
    <polyline points="14 2 14 8 20 8"/>
    <line x1="8" y1="13" x2="16" y2="13"/>
    <line x1="8" y1="17" x2="16" y2="17"/>
  </svg>
);
const IcDatabase = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="12" cy="5" rx="9" ry="3"/>
    <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/>
    <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>
  </svg>
);
const IcGraduationCap = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M22 10 12 5 2 10l10 5 10-5Z"/>
    <path d="M6 12v5c0 1.66 2.69 3 6 3s6-1.34 6-3v-5"/>
  </svg>
);

const IcSparkle = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"/>
    <circle cx="12" cy="12" r="3"/>
  </svg>
);

/* ─── System definitions ─── */
interface SystemCard {
  key: string; no: string; icon: React.ReactNode;
  title: string; desc: string; roles: string[];
  external?: string;
}

const SYSTEMS: SystemCard[] = [
  {
    key: "manpower", no: "01", icon: <IcUsers />,
    title: "Manpower CRR",
    desc: "ฐานข้อมูลกลางพนักงาน เพิ่มพนักงานเข้าใหม่ / ลาออก และ Dashboard อัตรากำลังแบบ Real-time",
    roles: ["hr","deputyHR","admin"],
  },
  {
    key: "recruit", no: "02", icon: <IcSearch />,
    title: "ระบบสรรหาบุคลากร",
    desc: "ตรวจสอบดูใบสมัครในแผนกที่เกี่ยวข้อง",
    roles: ["hr","head","deputy","deputyHR","admin"],
  },
  {
    key: "eval", no: "03", icon: <IcClipboard />,
    title: "ระบบประเมินผลพนักงาน",
    desc: "ประเมินพนักงานทดลองงาน รอบ 30 / 60 / 90 วัน พร้อมอนุมัติผลตามผังองค์กร",
    roles: ["hr","head","deputy","deputyHR","admin"],
  },
  {
    key: "training", no: "04", icon: <IcBook />,
    title: "ระบบฝึกอบรมภายใน",
    desc: "แผนอบรมประจำเดือน บันทึกผลการอบรม และ Dashboard เปรียบเทียบแผนกับผลจริง",
    roles: ["hr","head","deputy","deputyHR","admin"],
  },
  {
    key: "transfer", no: "05", icon: <IcArrows />,
    title: "ระบบคำขอย้ายตำแหน่ง / แผนก / ฝ่ายฯ",
    desc: "ส่งคำขอช่วยแผนก อนุมัติโดยหัวหน้าแผนกปลายทาง และรองผอ.ค่าตอบแทน",
    roles: ["hr","head","deputy","deputyHR","admin"],
  },
  {
    key: "exec", no: "06", icon: <IcChart />,
    title: "Executive Dashboard",
    desc: "ภาพรวมตัวชี้วัดทุกระบบสำหรับผู้บริหาร อัตรากำลัง การประเมิน และการอบรม",
    roles: ["hr","deputyHR","admin"],
  },
  {
    key: "admin", no: "07", icon: <IcUserCog />,
    title: "จัดการผู้ใช้งาน",
    desc: "เพิ่ม แก้ไข และกำหนดสิทธิ์ผู้ใช้งานในระบบ พร้อมกำกับดูแล Role ทุกระดับ",
    roles: ["admin","deputyHR"],
  },
  {
    key: "admin/org", no: "08", icon: <IcBuilding />,
    title: "จัดการตำแหน่ง/แผนก",
    desc: "เพิ่ม แก้ไข ลบ ฝ่าย แผนก และตำแหน่งงานในระบบตามโครงสร้างองค์กร",
    roles: ["deputyHR","admin"],
  },
  {
    key: "workflow", no: "09", icon: <IcFlow />,
    title: "Workflow & สิทธิ์การอนุมัติ",
    desc: "ดูขั้นตอนการอนุมัติและสิทธิ์ของแต่ละ Role ในทุกระบบขององค์กร",
    roles: ["deputyHR","admin"],
  },
  {
    key: "bar-management", no: "10", icon: <IcTimeline />,
    title: "Bar Management",
    desc: "บริหารกำลังคนด้วย Bar Chart — Executive Dashboard, กำหนด Approved Bar, มาตรฐานกะ 8/10/12 ชม., อนุมัติ OT และวิเคราะห์แนวโน้ม",
    roles: ["deputyHR","admin"],
  },
  {
    key: "order-out", no: "11", icon: <IcFileText />,
    title: "คำสั่งออกหน่วย",
    desc: "กรอกข้อมูลกิจกรรม สถานที่ และรายชื่อผู้รับผิดชอบ ระบบประกอบเป็นคำสั่งมอบหมายปฏิบัติงานนอกสถานที่ พร้อมพิมพ์ได้ทันที",
    roles: ["hr","deputyHR","admin"],
  },
  {
    key: "admin/backup", no: "12", icon: <IcDatabase />,
    title: "สำรองข้อมูล",
    desc: "ดาวน์โหลดข้อมูลทั้งระบบเป็นไฟล์สำรองเก็บไว้ กรณีข้อมูลสูญหายหรือต้องกู้คืน",
    roles: ["admin"],
  },
  {
    key: "interns", no: "13", icon: <IcGraduationCap />,
    title: "นักศึกษาฝึกงาน",
    desc: "บันทึกข้อมูลนักศึกษาฝึกงาน ติดตามสถานะ ดูปฏิทิน จัดการ Rotation และออกใบรับรองการฝึกงาน",
    roles: ["hr","admin"],
  },
  {
    key: "annual-eval", no: "14", icon: <IcAward />,
    title: "ประเมินผลการปฏิบัติงานประจำปี",
    desc: "สร้างรอบประเมินประจำปี ให้คะแนนตามลำดับผู้ประเมิน สรุปผลและออกเอกสาร แยกจากการประเมินทดลองงาน",
    roles: ["hr","head","deputy","deputyHR","admin"],
  },
  {
    key: "ramhr-copilot", no: "15", icon: <IcSparkle />,
    title: "RamHR Copilot (AI)",
    desc: "ผู้ช่วย AI สำหรับงาน HR ครบวงจร เขียน JD อัตโนมัติ คัดกรองเรซูเม่ วิเคราะห์ Skill Gap เขียน KPI/OKR วิเคราะห์ Feedback และอื่น ๆ — เปิดในแท็บใหม่",
    roles: ["hr","deputyHR","admin"],
    external: "https://claude.ai/code/artifact/6b244691-4c9c-4f12-8d6b-f8a3f2c28680",
  },
  {
    key: "ot-budget", no: "16", icon: <IcCoins />,
    title: "ประมาณการ OT และจ่ายจริง",
    desc: "กรอกงบประมาณและยอดจ่ายจริงค่าล่วงเวลารายเดือน แยกตามหมวดงาน พร้อมรายงานเปรียบเทียบ Budget vs Actual และลำดับตรวจสอบ/อนุมัติ",
    roles: ["hr","deputyHR","admin"],
  },
  {
    key: "hq-report", no: "17", icon: <IcFileText />,
    title: "รายงาน RAM GROUP",
    desc: "สรุป HR Dashboard รายไตรมาส/รายปี (อัตรากำลัง ผู้เริ่มงาน ผู้ลาออก แยกตามสายงาน) และ export เป็น Excel ตามแบบที่ส่งสำนักงานใหญ่",
    roles: ["admin"],
  },
  {
    key: "employee-history", no: "18", icon: <IcAward />,
    title: "ประวัติพนักงาน",
    desc: "สรุปประวัติรายบุคคล 1 หน้า: ชั่วโมงอบรม นาทีมาสายรายเดือน คณะกรรมการ การตักเตือน ผลประเมิน และแผนภูมิเรดาร์ทักษะ",
    roles: ["hr","deputyHR","admin"],
  },
];

const CSS = `
  @keyframes fadeUp {
    from { opacity: 0; transform: translateY(18px); }
    to   { opacity: 1; transform: none; }
  }
  .home-root * { box-sizing: border-box; }
  .home-hero-btn:hover { transform: translateY(-2px) !important; box-shadow: 0 8px 24px rgba(0,56,198,.38) !important; }
  .home-logout:hover { background: #f1f5f9 !important; color: #0038c6 !important; border-color: #c4cfee !important; }
  .sys-card:hover { transform: translateY(-4px); box-shadow: 0 16px 32px rgba(0,56,198,.13), 0 0 0 1px rgba(0,56,198,.1) !important; }
  .sys-card .card-link { color: #0038c6; }
`;

export default function Home() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const visible = SYSTEMS.filter(s => {
    if (!user || !s.roles.includes(user.role)) return false;
    if (s.key === "admin/backup" && user.username !== "admin") return false; // backup/restore: single account only
    return true;
  });

  const [licAlerts, setLicAlerts] = useState<LicenseAlert[]>([]);
  const canSeeAlerts = user && ["hr", "deputyHR", "admin"].includes(user.role);

  useEffect(() => {
    if (!canSeeAlerts) return;
    fetch("/api/manpower/license-alerts")
      .then(r => r.json())
      .then((d: { ok: boolean; alerts: LicenseAlert[] }) => {
        if (d.ok) setLicAlerts(d.alerts.filter(a => a.days_left <= 15));
      })
      .catch(() => {});
  }, [canSeeAlerts]);

  // Probation-evaluation due-date reminder — HR only (not admin/deputyHR/head),
  // per the user's explicit request to scope this notification to HR alone.
  const [probAlerts, setProbAlerts] = useState<ProbationAlert[]>([]);
  const canSeeProbationAlerts = user?.role === "hr";

  useEffect(() => {
    if (!canSeeProbationAlerts) return;
    Promise.all([
      fetch("/api/eval/employees?status=probation").then(r => r.json()),
      fetch("/api/eval/evaluations").then(r => r.json()),
    ]).then(([empRes, evalRes]: [{ ok: boolean; employees: ProbationEmployee[] }, { ok: boolean; evaluations: EvalSummary[] }]) => {
      const employees = empRes.employees ?? [];
      const evals = evalRes.evaluations ?? [];
      const allRounds = [30, 60, 90] as const;
      const alerts: ProbationAlert[] = [];
      for (const emp of employees) {
        const days = daysSinceStart(emp.start_date);
        if (days === null) continue;
        const numRounds = (emp.eval_rounds != null && emp.eval_rounds > 0) ? emp.eval_rounds : 3;
        for (const round of allRounds.slice(0, numRounds)) {
          const hasEval = evals.some(e => e.employee_id === emp.id && e.round === round);
          if (hasEval) continue; // already has an evaluation record (draft/pending/approved) — not a gap
          const daysLeft = round - days;
          if (daysLeft <= 10) {
            alerts.push({
              employeeId: emp.id, full_name: emp.full_name, position: emp.position,
              division_name: emp.division_name, round, daysLeft,
            });
          }
        }
      }
      alerts.sort((a, b) => a.daysLeft - b.daysLeft);
      setProbAlerts(alerts);
    }).catch(() => {});
  }, [canSeeProbationAlerts]);

  return (
    <div className="home-root" style={{ minHeight: "100vh", background: "#f4f6fb", fontFamily: "'IBM Plex Sans Thai', sans-serif" }}>
      <style>{CSS}</style>

      {/* ══════════ HEADER ══════════ */}
      <header style={{
        position: "fixed", top: 0, left: 0, right: 0, height: 64,
        background: "#fff", zIndex: 200,
        boxShadow: "0 1px 0 #e6e7e8, 0 2px 10px rgba(0,0,0,.05)",
        display: "flex", alignItems: "center", padding: "0 32px", gap: 16,
      }}>
        <div style={{ flex: 1 }} />
        {/* User info */}
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{
            width: 34, height: 34, borderRadius: "50%",
            background: user?.color ?? "#0038c6",
            display: "flex", alignItems: "center", justifyContent: "center",
            color: "#fff", fontWeight: 700, fontSize: 12, flexShrink: 0,
          }}>{user?.initial ?? "?"}</div>
          <div style={{ lineHeight: 1.3 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#0a1628", whiteSpace: "nowrap" }}>{user?.full_name}</div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>{user?.role_title ?? user?.role}</div>
          </div>
          <button
            className="home-logout"
            onClick={async () => { await logout(); navigate("/login"); }}
            style={{
              marginLeft: 6, background: "transparent", border: "1.5px solid #e2e8f0",
              borderRadius: 8, padding: "6px 14px", color: "#64748b", fontSize: 12,
              cursor: "pointer", fontFamily: "inherit", fontWeight: 600,
              transition: "all .15s", whiteSpace: "nowrap",
            }}
          >ออกจากระบบ</button>
        </div>
      </header>

      {/* ══════════ HERO ══════════ */}
      <section style={{
        paddingTop: 64, minHeight: "100vh",
        background: "linear-gradient(145deg, #f5f8ff 0%, #eef3ff 50%, #ddeefa 100%)",
        display: "flex", alignItems: "center", justifyContent: "center",
        position: "relative", overflow: "hidden",
      }}>
        {/* Decorative blobs */}
        <div style={{
          position: "absolute", top: "10%", right: "5%",
          width: 280, height: 280, borderRadius: "50%",
          background: "radial-gradient(circle, #26a9e0 0%, transparent 68%)",
          opacity: 0.12, pointerEvents: "none",
        }} />
        <div style={{
          position: "absolute", bottom: "5%", left: "3%",
          width: 180, height: 180, borderRadius: "50%",
          background: "radial-gradient(circle, #0038c6 0%, transparent 68%)",
          opacity: 0.07, pointerEvents: "none",
        }} />
        <div style={{
          position: "absolute", top: "55%", right: "22%",
          width: 90, height: 90, borderRadius: "50%",
          background: "radial-gradient(circle, #26a9e0 0%, transparent 65%)",
          opacity: 0.1, pointerEvents: "none",
        }} />

        {/* Hospital photo background */}
        <img src="/hospital.jpg" alt=""
          style={{
            position: "absolute", inset: 0, width: "100%", height: "100%",
            objectFit: "cover", objectPosition: "center 30%",
            opacity: 0.07, pointerEvents: "none", zIndex: 0,
            filter: "saturate(40%) blur(1px)",
          }}
          onError={e => { (e.target as HTMLImageElement).style.display = "none"; }}
        />

        {/* Wave SVG */}
        <svg viewBox="0 0 1440 140" preserveAspectRatio="none"
          style={{ position: "absolute", bottom: 0, left: 0, width: "100%", height: 140, pointerEvents: "none", zIndex: 1 }}>
          <path d="M0,70 C360,140 720,0 1080,70 C1260,105 1380,35 1440,70 L1440,140 L0,140 Z"
            fill="#26a9e0" fillOpacity="0.1" />
          <path d="M0,100 C240,50 480,130 720,90 C960,50 1200,110 1440,85 L1440,140 L0,140 Z"
            fill="#0038c6" fillOpacity="0.06" />
        </svg>

        {/* Hero content */}
        <div style={{
          position: "relative", zIndex: 2, textAlign: "center",
          padding: "52px 24px 68px", animation: "fadeUp .55s ease both",
        }}>
          {/* Logo พื้นใส */}
          <div style={{ display: "inline-block", marginBottom: 28, lineHeight: 0 }}>
            <img src="/logo-nobg.png" alt="Chiangrai Ram Hospital"
              onError={e => { (e.target as HTMLImageElement).src = "/logo.png"; }}
              style={{ height: 130, width: "auto", display: "block", objectFit: "contain" }} />
          </div>

          {/* Hospital English name */}
          <div style={{
            fontSize: 13, fontWeight: 600, color: "#26a9e0",
            letterSpacing: "0.18em", textTransform: "uppercase",
            marginBottom: 10,
          }}>Chiangrai Ram Hospital</div>

          <h1 style={{
            fontSize: 38, fontWeight: 800, color: "#0038c6",
            margin: "0 0 6px", letterSpacing: "-0.4px", lineHeight: 1.2,
          }}>ระบบบริหารทรัพยากรบุคคล</h1>

          <div style={{
            fontSize: 14, color: "#94a3b8", letterSpacing: "0.08em",
            marginBottom: 14,
          }}>Human Resource Management System</div>

          <p style={{
            fontSize: 15.5, color: "#475569", maxWidth: 520,
            margin: "0 auto 30px", lineHeight: 1.75,
          }}>
            พัฒนาโดย นายอนุสิกข์ ทองแผ่น<br />
            รองผู้อำนวยการฝ่ายบริหารค่าตอบแทนและพัฒนาคุณภาพ · โรงพยาบาลเชียงราย ราม
          </p>

          <button
            className="home-hero-btn"
            onClick={() => document.getElementById("systems-grid")?.scrollIntoView({ behavior: "smooth" })}
            style={{
              background: "#0038c6", color: "#fff", border: "none",
              padding: "13px 32px", borderRadius: 10, fontSize: 15, fontWeight: 700,
              cursor: "pointer", fontFamily: "inherit",
              boxShadow: "0 4px 18px rgba(0,56,198,.28)",
              transition: "transform .15s, box-shadow .15s",
              display: "inline-flex", alignItems: "center", gap: 8,
            }}
          >
            เริ่มใช้งานระบบ
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/>
            </svg>
          </button>
        </div>
      </section>

      {/* ══════════ LICENSE ALERT BANNER ══════════ */}
      {canSeeAlerts && licAlerts.length > 0 && (
        <div style={{ maxWidth: 1200, margin: "0 auto", padding: "28px 24px 0" }}>
          <div style={{
            borderRadius: 16, overflow: "hidden",
            boxShadow: "0 4px 20px rgba(220,38,38,.15)",
            border: "1.5px solid #fca5a5",
          }}>
            {/* Header bar */}
            <div style={{
              background: "#dc2626", color: "#fff",
              padding: "12px 20px", display: "flex", alignItems: "center", gap: 10,
            }}>
              <span style={{ fontSize: 18 }}>🔔</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 800, fontSize: 14 }}>
                  แจ้งเตือน — ใบประกอบวิชาชีพใกล้หมดอายุ (ภายใน 15 วัน)
                </div>
                <div style={{ fontSize: 12, opacity: 0.85, marginTop: 1 }}>
                  พบ {licAlerts.length} รายการ — กรุณาติดตามและแจ้งพนักงานต่อใบอนุญาตโดยด่วน
                </div>
              </div>
              <button
                onClick={() => navigate("/manpower")}
                style={{
                  background: "rgba(255,255,255,.2)", border: "1.5px solid rgba(255,255,255,.5)",
                  borderRadius: 8, padding: "6px 14px", color: "#fff",
                  fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
                  whiteSpace: "nowrap",
                }}
              >ไปที่ Manpower →</button>
            </div>

            {/* Alert rows */}
            <div style={{ background: "#fff5f5" }}>
              {licAlerts.map((a, i) => (
                <div key={a.id} style={{
                  display: "flex", alignItems: "center", gap: 14,
                  padding: "11px 20px",
                  borderTop: i > 0 ? "1px solid #fee2e2" : undefined,
                }}>
                  {/* Days badge */}
                  <div style={{
                    minWidth: 54, textAlign: "center",
                    padding: "4px 0", borderRadius: 8, fontWeight: 800, fontSize: 13,
                    ...(a.days_left < 0
                      ? { background: "#7f1d1d", color: "#fff" }
                      : a.days_left <= 7
                        ? { background: "#dc2626", color: "#fff" }
                        : { background: "#fef3c7", color: "#92400e" }),
                  }}>
                    {a.days_left < 0 ? `หมดแล้ว\n${Math.abs(a.days_left)}ว` : `${a.days_left} วัน`}
                  </div>

                  {/* Info */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 13, color: "#0a1628" }}>{a.full_name}</div>
                    <div style={{ fontSize: 12, color: "#64748b" }}>
                      {a.position ?? "—"}{a.division_name ? ` · ${a.division_name}` : ""}
                    </div>
                  </div>

                  {/* License info */}
                  <div style={{ textAlign: "right", fontSize: 12, color: "#475569", flexShrink: 0 }}>
                    <div style={{ fontFamily: "monospace", fontWeight: 700, color: "#dc2626" }}>{a.license_number}</div>
                    <div>หมดอายุ {formatThaiDate(a.license_expiry)}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ══════════ PROBATION EVAL DUE-DATE ALERT (HR only) ══════════ */}
      {canSeeProbationAlerts && probAlerts.length > 0 && (
        <div style={{ maxWidth: 1200, margin: "0 auto", padding: "28px 24px 0" }}>
          <div style={{
            borderRadius: 16, overflow: "hidden",
            boxShadow: "0 4px 20px rgba(217,119,6,.15)",
            border: "1.5px solid #fcd34d",
          }}>
            {/* Header bar */}
            <div style={{
              background: "#d97706", color: "#fff",
              padding: "12px 20px", display: "flex", alignItems: "center", gap: 10,
            }}>
              <span style={{ fontSize: 18 }}>🔔</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 800, fontSize: 14 }}>
                  แจ้งเตือน — พนักงานทดลองงานยังไม่ได้รับการประเมิน (ภายใน 10 วันก่อนถึงกำหนด)
                </div>
                <div style={{ fontSize: 12, opacity: 0.85, marginTop: 1 }}>
                  พบ {probAlerts.length} รายการ — กรุณาติดตามสร้างใบประเมินให้ทันกำหนด
                </div>
              </div>
              <button
                onClick={() => navigate("/eval")}
                style={{
                  background: "rgba(255,255,255,.2)", border: "1.5px solid rgba(255,255,255,.5)",
                  borderRadius: 8, padding: "6px 14px", color: "#fff",
                  fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
                  whiteSpace: "nowrap",
                }}
              >ไปที่ระบบประเมินผล →</button>
            </div>

            {/* Alert rows */}
            <div style={{ background: "#fffbeb" }}>
              {probAlerts.map((a, i) => (
                <div key={`${a.employeeId}-${a.round}`} style={{
                  display: "flex", alignItems: "center", gap: 14,
                  padding: "11px 20px",
                  borderTop: i > 0 ? "1px solid #fef3c7" : undefined,
                }}>
                  {/* Days badge */}
                  <div style={{
                    minWidth: 54, textAlign: "center",
                    padding: "4px 0", borderRadius: 8, fontWeight: 800, fontSize: 13,
                    ...(a.daysLeft < 0
                      ? { background: "#7c2d12", color: "#fff" }
                      : a.daysLeft <= 3
                        ? { background: "#d97706", color: "#fff" }
                        : { background: "#fef3c7", color: "#92400e" }),
                  }}>
                    {a.daysLeft < 0 ? `เกิน ${Math.abs(a.daysLeft)}ว` : `${a.daysLeft} วัน`}
                  </div>

                  {/* Info */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 13, color: "#0a1628" }}>{a.full_name}</div>
                    <div style={{ fontSize: 12, color: "#64748b" }}>
                      {a.position ?? "—"}{a.division_name ? ` · ${a.division_name}` : ""}
                    </div>
                  </div>

                  {/* Round info */}
                  <div style={{ textAlign: "right", fontSize: 12, color: "#475569", flexShrink: 0 }}>
                    <div style={{ fontFamily: "monospace", fontWeight: 700, color: "#d97706" }}>รอบ {a.round} วัน</div>
                    <div>ยังไม่มีใบประเมิน</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ══════════ SYSTEMS GRID ══════════ */}
      <section id="systems-grid" style={{ maxWidth: 1200, margin: "0 auto", padding: "52px 24px 64px" }}>
        {/* Section heading */}
        <div style={{ marginBottom: 32, animation: "fadeUp .55s .1s ease both" }}>
          <div style={{
            display: "inline-flex", alignItems: "center", gap: 8,
            background: "#eef3ff", borderRadius: 20, padding: "4px 14px",
            marginBottom: 10,
          }}>
            <div style={{ width: 6, height: 6, borderRadius: "50%", background: "#26a9e0" }} />
            <span style={{ fontSize: 12, color: "#0038c6", fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase" }}>
              ระบบงาน HR
            </span>
          </div>
          <div style={{ fontSize: 22, fontWeight: 800, color: "#0a1628" }}>
            เลือกระบบที่ต้องการใช้งาน
          </div>
          <div style={{ fontSize: 13.5, color: "#94a3b8", marginTop: 6 }}>
            คุณมีสิทธิ์เข้าถึง {visible.length} ระบบ
          </div>
        </div>

        {/* Cards */}
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, 1fr)",
          gap: 20,
          animation: "fadeUp .55s .2s ease both",
        }}>
          {visible.map((c) => (
            <div
              key={c.key}
              className="sys-card"
              onClick={() => c.external ? window.open(c.external, "_blank", "noopener,noreferrer") : navigate(`/${c.key}`)}
              style={{
                background: "#fff", borderRadius: 18, padding: "24px 22px 20px",
                boxShadow: "0 2px 8px rgba(0,0,0,.06), 0 0 0 1px rgba(0,0,0,.04)",
                cursor: "pointer", position: "relative",
                transition: "transform .18s, box-shadow .18s",
                display: "flex", flexDirection: "column",
              }}
            >
              {/* Number badge */}
              <span style={{
                position: "absolute", top: 15, right: 17,
                fontSize: 11, color: "#cbd5e1", fontWeight: 700, letterSpacing: "0.06em",
              }}>{c.no}</span>

              {/* Icon */}
              <div style={{
                width: 46, height: 46, borderRadius: "50%", background: "#0038c6",
                display: "flex", alignItems: "center", justifyContent: "center",
                flexShrink: 0,
              }}>
                {c.icon}
              </div>

              {/* Title */}
              <div style={{
                fontSize: 15, fontWeight: 700, color: "#0a1628",
                marginTop: 16, marginBottom: 8, lineHeight: 1.3,
              }}>{c.title}</div>

              {/* Description */}
              <div style={{
                fontSize: 12.5, color: "#64748b", lineHeight: 1.7, flex: 1,
              }}>{c.desc}</div>

              {/* Link row */}
              <div style={{
                marginTop: 18, paddingTop: 14,
                borderTop: "1px solid #f0f4f8",
                display: "flex", alignItems: "center", gap: 5,
                color: "#0038c6", fontSize: 12.5, fontWeight: 600,
              }}>
                {c.external ? "เปิดเครื่องมือ" : "เข้าสู่ระบบ"}
                {c.external ? (
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#0038c6" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
                    <path d="M15 3h6v6"/><path d="M10 14 21 3"/>
                  </svg>
                ) : (
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#0038c6" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12h14M12 5l7 7-7 7"/>
                  </svg>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ══════════ FOOTER ══════════ */}
      <footer style={{
        background: "#0038c6", padding: "18px 32px", textAlign: "center",
      }}>
        <span style={{ color: "rgba(255,255,255,.55)", fontSize: 12 }}>
          © {new Date().getFullYear()} โรงพยาบาลเชียงราย ราม — Chiangrai Ram Hospital. All rights reserved.
        </span>
      </footer>
    </div>
  );
}
