import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import PageLayout from "../../components/PageLayout";
import { useAuth } from "../../context/AuthContext";
import IsoQualitySection from "./IsoQualitySection";
import ExecYearlyOverview from "./ExecYearlyOverview";

interface Summary {
  employees: { total: number; probation: number; passed: number; resigned: number; due_eval: number };
  evaluations: {
    total: number; pending: number; approved: number; rejected: number;
    grades: { grade: string; n: number }[];
    by_division: { division: string; avg_score: number; count: number }[];
  };
  transfers: { total: number; pending: number; completed: number; rejected: number };
  training: {
    total: number; done: number; target: number; actual: number;
    cert_count: number; satisfaction_avg: number | null; total_responses: number;
  };
  users: { total: number; active: number; inactive: number; admin_count: number; new_this_month: number };
  recruit: {
    total: number; pending: number; interview: number; passed: number;
    hired: number; rejected: number; hiring_rate: number; no_data: boolean;
  };
  recent_activity: { actor_name: string; module: string; action: string; created_at: string }[];
}

interface KpiSummary {
  ok: boolean;
  period_label: string;
  period_type: "month" | "year";
  period_value: string;
  overrides: Partial<Record<KpiKey, { pct: number; detail: string; numerator?: number; denominator?: number }>>;
  turnover:       { pct: number; resigned: number; headcount: number; months?: number; annual_pct?: number | null };
  eval_coverage:  { pct: number | null; received: number; total: number };
  eval_on_time:   { pct: number | null; onTime: number; due: number; rounds: { round: number; month: number; due: number; onTime: number; pct: number | null }[] };
  eval_on_time_list: { id: number; full_name: string; position: string | null; start_date: string;
    rounds: { round: number; month: number; state: "ontime" | "late" | "missing" | "waiting" | "na" }[] }[];
  orientation:    { pct: number | null; passed: number; total: number };
  satisfaction:   { pct: number | null; responses: number };
  probation_pass: { pct: number | null; passed: number; total: number };
  training_plan:  { pct: number | null; actual: number; cancelled: number; total: number };
  new_hire_list: { full_name: string; position: string | null; start_date: string }[];
  resign_list: { full_name: string; position: string | null; resign_date: string; resign_reason: string | null }[];
  eval_coverage_list: { id: number; full_name: string; position: string | null; start_date: string; has_eval: boolean }[];
  orientation_list: { id: number; full_name: string; position: string | null; start_date: string; oriented: boolean; excluded: boolean; deferred?: boolean }[];
  satisfaction_list: { course_id: number; course: string; course_date: string | null; avg_pct: number; n: number }[];
  probation_pass_list: { eval_id: number; employee_id: number; full_name: string; position: string | null; decision: string | null; updated_at: string }[];
  training_plan_list: { id: number; course: string; course_date: string | null; status: string; is_cancelled: boolean }[];
  license: { pct: number | null; valid: number; total: number };
  license_list: { id: number; full_name: string; position: string | null; license_number: string | null; license_expiry: string | null; valid: boolean; excluded: boolean }[];
}

type KpiKey = "turnover" | "eval_coverage" | "orientation" | "satisfaction" | "probation_pass" | "training_plan" | "license";

// These 4 also appear on the ISO KPI grid (FM-ISO-01 to 03) and share its override
// storage when viewed by month — see functions/lib/hrKpiFormulas.ts.
const SHARED_ISO_KPI_KEYS: KpiKey[] = ["license", "orientation", "probation_pass", "training_plan"];

const REPORT_DOC_APPROVER = { name: "นายแพทย์วัชระ  เตชะธีราวัฒน์", title: "ผู้อำนวยการโรงพยาบาล" };
const DEFAULT_ACK = { name: "อนุสิกข์  ทองแผ่น", title: "รองผู้อำนวยการฝ่ายบริหารค่าตอบแทนและพัฒนาคุณภาพ" };

// แผนทั้งหมด = จัดจริง + ยกเลิก + รอจัด (หลักสูตรที่ยังไม่ถึงวัน/ยังไม่ปิดเป็น "จัดแล้ว") — แสดงให้ครบเพื่อให้ตัวเลขรวมกันได้
function trainingPlanDetail(t: { actual: number; cancelled: number; total: number }): string {
  const pending = t.total - t.actual - t.cancelled;
  return `จัดจริง ${t.actual} / ยกเลิก ${t.cancelled}${pending > 0 ? ` / รอจัด ${pending}` : ""} / แผนทั้งหมด ${t.total} หลักสูตร`;
}

function fmtShortDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  const MT = ["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."];
  return `${d} ${MT[m - 1]} ${y + 543}`;
}

type AlertLevel = "green" | "yellow" | "red";

const ALERT_COLORS: Record<AlertLevel, { bg: string; border: string; text: string; icon: string }> = {
  green:  { bg: "#f0fdf4", border: "#bbf7d0", text: "#16a34a", icon: "🟢" },
  yellow: { bg: "#fffbeb", border: "#fde68a", text: "#b45309", icon: "🟡" },
  red:    { bg: "#fef2f2", border: "#fecaca", text: "#dc2626", icon: "🔴" },
};

const GRADE_COLORS: Record<string, string> = {
  A: "#16a34a", B: "#0891b2", C: "#d97706", D: "#ea580c", E: "#dc2626", F: "#991b1b",
};

const MODULE_LABEL: Record<string, string> = {
  eval: "ประเมินผล", transfer: "ย้ายแผนก", training: "ฝึกอบรม", auth: "ระบบ", admin: "Admin",
};
const ACTION_LABEL: Record<string, string> = {
  login: "เข้าสู่ระบบ", logout: "ออกจากระบบ",
  submit_eval: "ส่งใบประเมิน", approve_eval: "อนุมัติใบประเมิน", reject_eval: "ไม่อนุมัติ",
  submit_transfer: "ส่งคำขอย้าย", head_approve: "หัวหน้าอนุมัติ", hr_approve: "HR อนุมัติ",
};

function satInfo(pct: number | null): { label: string; color: string } {
  if (pct === null) return { label: "ยังไม่มีข้อมูล", color: "#94a3b8" };
  if (pct >= 90) return { label: "ดีเยี่ยม", color: "#16a34a" };
  if (pct >= 80) return { label: "ดีมาก", color: "#0891b2" };
  if (pct >= 70) return { label: "ดี", color: "#0038C6" };
  if (pct >= 60) return { label: "พอใช้", color: "#d97706" };
  return { label: "ควรปรับปรุง", color: "#dc2626" };
}

function calcAlerts(d: Summary) {
  const trainPct = d.training.target > 0 ? (d.training.actual / d.training.target) * 100 : 100;
  const emp: AlertLevel =
    d.employees.due_eval > 5 ? "red" :
    d.employees.due_eval > 0 ? "yellow" : "green";
  const ev: AlertLevel =
    d.evaluations.pending > 10 ? "red" :
    d.evaluations.pending > 3  ? "yellow" : "green";
  const tr: AlertLevel =
    (d.training.satisfaction_avg !== null && d.training.satisfaction_avg < 60) ? "red" :
    (d.training.satisfaction_avg !== null && d.training.satisfaction_avg < 80) ? "yellow" :
    trainPct < 60 ? "yellow" : "green";
  const tx: AlertLevel =
    d.transfers.pending > 10 ? "red" :
    d.transfers.pending > 3  ? "yellow" : "green";
  const us: AlertLevel =
    (d.users.total > 0 && d.users.inactive / d.users.total > 0.5) ? "yellow" : "green";
  const rc: AlertLevel =
    d.recruit.no_data ? "yellow" :
    d.recruit.pending > 20 ? "red" :
    d.recruit.pending > 5  ? "yellow" : "green";
  return { emp, ev, tr, tx, us, rc };
}

function buildAISummary(d: Summary): string[] {
  const trainPct = d.training.target > 0 ? Math.round(d.training.actual / d.training.target * 100) : 0;
  const sat = d.training.satisfaction_avg;
  const satText = sat !== null ? ` ความพึงพอใจ ${sat}% (${satInfo(sat).label})` : "";
  const lines: string[] = [
    `📊 Workforce: พนักงานทั้งหมด ${d.employees.total} ราย — ทดลองงาน ${d.employees.probation} / ผ่านทดลองงาน ${d.employees.passed}${d.employees.due_eval > 0 ? ` — ⚠ ค้างประเมิน ${d.employees.due_eval} ราย` : ""}`,
    `📄 สรรหา: ใบสมัครทั้งหมด ${d.recruit.total} ราย — รอพิจารณา ${d.recruit.pending} / บรรจุ ${d.recruit.hired} (Hiring Rate ${d.recruit.hiring_rate}%)`,
    `📝 ประเมินผล: ใบประเมินทั้งหมด ${d.evaluations.total} ราย — อนุมัติแล้ว ${d.evaluations.approved} / รออนุมัติ ${d.evaluations.pending}${d.evaluations.rejected > 0 ? ` / ไม่ผ่าน ${d.evaluations.rejected}` : ""}`,
    `🎓 ฝึกอบรม: จัดแล้ว ${d.training.done}/${d.training.total} หลักสูตร — ผู้เข้าร่วม ${d.training.actual} ราย (${trainPct}% ของเป้า ${d.training.target} คน)${satText}`,
    `🔄 โอนย้าย: ทั้งหมด ${d.transfers.total} รายการ — รออนุมัติ ${d.transfers.pending} / เสร็จสิ้น ${d.transfers.completed}`,
  ];
  const issues: string[] = [];
  if (d.employees.due_eval > 0) issues.push(`เร่งประเมินพนักงานทดลองงาน ${d.employees.due_eval} ราย`);
  if (!d.recruit.no_data && d.recruit.pending > 5) issues.push(`ตรวจสอบใบสมัครค้างพิจารณา ${d.recruit.pending} ราย`);
  if (d.evaluations.pending > 3) issues.push(`ตรวจสอบใบประเมินค้างอนุมัติ ${d.evaluations.pending} ราย`);
  if (d.training.target > 0 && trainPct < 80) issues.push("ส่งเสริมการเข้าอบรมให้ถึงเป้าหมาย");
  if (sat !== null && sat < 80) issues.push("ทบทวนคุณภาพหลักสูตร (ความพึงพอใจต่ำกว่าเกณฑ์)");
  if (d.transfers.pending > 3) issues.push(`เร่งอนุมัติคำขอย้ายแผนก ${d.transfers.pending} รายการ`);
  lines.push(issues.length > 0
    ? `⚡ Pending Actions: ${issues.join(" · ")}`
    : "✅ ไม่มีรายการที่ต้องดำเนินการเร่งด่วน");
  return lines;
}

function pctColorHigh(pct: number | null): string {
  if (pct === null) return "#94a3b8";
  if (pct >= 90) return "#16a34a";
  if (pct >= 75) return "#0891b2";
  if (pct >= 60) return "#d97706";
  return "#dc2626";
}
function pctColorLow(pct: number): string {
  if (pct <= 2)  return "#16a34a";
  if (pct <= 5)  return "#0891b2";
  if (pct <= 10) return "#d97706";
  return "#dc2626";
}

function KpiCard({ label, icon, pct, sub, color, onClick, extra }: { label: string; icon: string; pct: number | null; sub: string; color: string; onClick?: () => void; extra?: React.ReactNode }) {
  return (
    <div onClick={onClick} style={{ background: "#fff", borderRadius: 12, padding: "18px 20px",
      border: "1px solid #dce4f5", borderTop: `4px solid ${color}`,
      cursor: onClick ? "pointer" : "default", transition: "box-shadow .15s, transform .15s" }}
      onMouseEnter={e => { if (onClick) { e.currentTarget.style.boxShadow = "0 4px 14px rgba(0,56,198,.12)"; e.currentTarget.style.transform = "translateY(-1px)"; } }}
      onMouseLeave={e => { e.currentTarget.style.boxShadow = "none"; e.currentTarget.style.transform = "none"; }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: "#475569" }}>{label}</span>
        <span style={{ fontSize: 16 }}>{icon}</span>
      </div>
      <div style={{ fontSize: 30, fontWeight: 900, color }}>{pct === null ? "—" : `${pct}%`}</div>
      <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 4 }}>{sub}</div>
      {pct !== null && (
        <div style={{ marginTop: 10, height: 6, background: "#e8eeff", borderRadius: 3 }}>
          <div style={{ height: 6, background: color, borderRadius: 3,
            width: `${Math.min(100, pct)}%`, transition: "width .4s" }} />
        </div>
      )}
      {extra}
      {onClick && (
        <div style={{ marginTop: 8, fontSize: 10.5, color: "#0038C6", fontWeight: 700 }}>ดูรายละเอียด →</div>
      )}
    </div>
  );
}

function KPI({ label, value, sub, color }: { label: string; value: string | number; sub?: string; color: string }) {
  return (
    <div style={{ background: "#fff", borderRadius: 8, padding: "16px 20px",
      border: "1px solid #dce4f5", borderLeft: `4px solid ${color}` }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: "#475569",
        letterSpacing: "0.08em", textTransform: "uppercase" as const }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 800, color, marginTop: 6, lineHeight: 1 }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 3 }}>{sub}</div>}
    </div>
  );
}

interface OtMonthlyEntryLite { year_month: string; budget_amount: number; actual_amount: number }

function OtBudgetExecSection() {
  const navigate = useNavigate();
  const [entries, setEntries] = useState<OtMonthlyEntryLite[] | null>(null);
  const year = String(new Date().getFullYear() + 543);

  useEffect(() => {
    fetch(`/api/ot-budget/monthly?year=${year}`).then(r => r.json())
      .then((d: { ok: boolean; entries: OtMonthlyEntryLite[] }) => { if (d.ok) setEntries(d.entries); })
      .catch(() => {});
  }, [year]);

  if (!entries) return null;

  const byMonth = new Map<string, { budget: number; actual: number }>();
  for (const e of entries) {
    const t = byMonth.get(e.year_month) ?? { budget: 0, actual: 0 };
    t.budget += e.budget_amount; t.actual += e.actual_amount;
    byMonth.set(e.year_month, t);
  }
  let budget = 0, actual = 0, overMonths = 0;
  for (const t of byMonth.values()) { budget += t.budget; actual += t.actual; if (t.actual > t.budget) overMonths++; }
  const pctUsed = budget > 0 ? (actual / budget) * 100 : 0;

  return (
    <>
      <SectionTitle icon="🕒">ประมาณการ OT และจ่ายจริง ปี {year}</SectionTitle>
      <div onClick={() => navigate("/ot-budget")} style={{ cursor: "pointer", marginBottom: 28 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 14 }}>
          <KPI label="งบ OT ปีนี้" value={budget.toLocaleString("en-US")} color="#2F5597" />
          <KPI label="จ่ายจริงสะสม" value={actual.toLocaleString("en-US")} color="#0038C6" />
          <KPI label="% ใช้งบ" value={`${pctUsed.toFixed(1)}%`} color={pctUsed > 100 ? "#dc2626" : "#16a34a"} />
          <KPI label="เดือนที่เกินงบ" value={overMonths} color={overMonths > 0 ? "#dc2626" : "#16a34a"} />
        </div>
        <div style={{ marginTop: 8, fontSize: 11.5, color: "#0038C6", fontWeight: 700 }}>ไปที่รายงาน OT →</div>
      </div>
    </>
  );
}

function SectionTitle({ children, icon }: { children: React.ReactNode; icon?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, marginTop: 6 }}>
      <div style={{ width: 4, height: 16, borderRadius: 2, background: "#0038C6" }} />
      {icon && <span style={{ fontSize: 14 }}>{icon}</span>}
      <span style={{ fontSize: 12, fontWeight: 700, color: "#0038C6",
        letterSpacing: "0.07em", textTransform: "uppercase" as const }}>{children}</span>
    </div>
  );
}

function AlertChip({ level, label, detail }: { level: AlertLevel; label: string; detail: string }) {
  const c = ALERT_COLORS[level];
  return (
    <div style={{ background: c.bg, border: `1.5px solid ${c.border}`, borderRadius: 10,
      padding: "11px 15px", flex: 1, minWidth: 140 }}>
      <div style={{ fontSize: 11, fontWeight: 800, color: c.text, marginBottom: 3 }}>
        {c.icon} {label}
      </div>
      <div style={{ fontSize: 12, color: "#475569" }}>{detail}</div>
    </div>
  );
}

function RowStat({ label, value, color }: { label: string; value: string | number; color: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
      <span style={{ fontSize: 13, color: "#64748b" }}>{label}</span>
      <span style={{ fontSize: 19, fontWeight: 800, color }}>{value}</span>
    </div>
  );
}

function currentYM(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

// Year view: turnover is the monthly average (the ≤5% target is per month); show the year's total too.
function turnoverSub(t: KpiSummary["turnover"]): string {
  const base = `ลาออก ${t.resigned} / พนักงาน ${t.headcount} คน`;
  return t.months && t.months > 1 ? `${base} · เฉลี่ยต่อเดือน (${t.months} เดือน) · สะสม ${t.annual_pct ?? 0}%` : base;
}

export default function ExecPage() {
  const { user } = useAuth();
  const [data, setData]           = useState<Summary | null>(null);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState("");
  const [lastFetch, setLastFetch] = useState<Date | null>(null);

  // HR KPI section (5 core metrics, selectable period)
  // "overview" (12-month trend per KPI) is the landing view; "month"/"year" show the
  // existing single-period card grid + drill-down + print report.
  const [kpiViewMode, setKpiViewMode]     = useState<"overview" | "month" | "year" | "onepage">("overview");
  const [kpiPeriodType, setKpiPeriodType] = useState<"month" | "year">("month");
  const [kpiMonth, setKpiMonth]           = useState(currentYM);
  const [kpiYear, setKpiYear]             = useState(() => String(new Date().getFullYear()));
  const [kpiData, setKpiData]             = useState<KpiSummary | null>(null);
  const [kpiDetail, setKpiDetail]         = useState<KpiKey | null>(null);
  const [kpiLoading, setKpiLoading]       = useState(true);
  const kpiValue = kpiPeriodType === "month" ? kpiMonth : kpiYear;

  // Monthly report print dialog
  const [showPrintDialog, setShowPrintDialog] = useState(false);
  const [preparerName, setPreparerName] = useState("");
  const [preparerTitle, setPreparerTitle] = useState("");
  const [ackName, setAckName]   = useState(DEFAULT_ACK.name);
  const [ackTitle, setAckTitle] = useState(DEFAULT_ACK.title);

  function openPrintDialog() {
    setPreparerName(user?.full_name ?? "");
    setPreparerTitle(user?.role_title ?? "");
    setShowPrintDialog(true);
  }

  function load() {
    setLoading(true);
    fetch("/api/exec/summary").then(r => r.json())
      .then((d: { ok: boolean; error?: string } & Summary) => {
        if (!d.ok) { setError(d.error ?? "ไม่สามารถโหลดข้อมูลได้"); return; }
        setData(d); setLastFetch(new Date());
      }).catch(() => setError("เกิดข้อผิดพลาดในการโหลดข้อมูล"))
      .finally(() => setLoading(false));
  }

  useEffect(() => { load(); }, []);

  function loadKpiData() {
    setKpiLoading(true);
    return fetch(`/api/exec/kpi?period=${kpiPeriodType}&value=${kpiValue}`).then(r => r.json())
      .then((d: { ok: boolean } & KpiSummary) => { if (d.ok) setKpiData(d); })
      .finally(() => setKpiLoading(false));
  }

  useEffect(() => {
    loadKpiData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kpiPeriodType, kpiValue]);

  const [licenseExclToggling, setLicenseExclToggling] = useState<number | null>(null);
  async function toggleLicenseExclusion(employeeId: number, currentlyExcluded: boolean) {
    setLicenseExclToggling(employeeId);
    await fetch(`/api/exec/license-exclusions${currentlyExcluded ? `?employee_id=${employeeId}` : ""}`, {
      method: currentlyExcluded ? "DELETE" : "POST",
      headers: currentlyExcluded ? undefined : { "Content-Type": "application/json" },
      body: currentlyExcluded ? undefined : JSON.stringify({ employee_id: employeeId }),
    });
    await loadKpiData();
    setLicenseExclToggling(null);
  }

  const [orientationExclToggling, setOrientationExclToggling] = useState<number | null>(null);
  async function toggleOrientationExclusion(employeeId: number, currentlyExcluded: boolean) {
    setOrientationExclToggling(employeeId);
    await fetch(`/api/exec/orientation-exclusions${currentlyExcluded ? `?employee_id=${employeeId}` : ""}`, {
      method: currentlyExcluded ? "DELETE" : "POST",
      headers: currentlyExcluded ? undefined : { "Content-Type": "application/json" },
      body: currentlyExcluded ? undefined : JSON.stringify({ employee_id: employeeId }),
    });
    await loadKpiData();
    setOrientationExclToggling(null);
  }

  const [overridePct, setOverridePct] = useState("");
  const [overrideDetail, setOverrideDetail] = useState("");
  const [overrideNum, setOverrideNum] = useState("");
  const [overrideDen, setOverrideDen] = useState("");
  const [overrideSaving, setOverrideSaving] = useState(false);
  // license/orientation/probation_pass/training_plan, viewed by month, share their
  // backfill storage with the ISO KPI grid — which stores numerator/denominator, not a
  // flat percentage — so the edit form for those asks for numerator/denominator instead.
  const isSharedMonthOverride = !!kpiDetail && kpiData?.period_type === "month" && SHARED_ISO_KPI_KEYS.includes(kpiDetail);
  useEffect(() => {
    if (!kpiDetail || !kpiData) return;
    const ov = kpiData.overrides[kpiDetail];
    setOverridePct(ov ? String(ov.pct) : "");
    setOverrideDetail(ov && ov.numerator === undefined ? ov.detail : "");
    setOverrideNum(ov?.numerator !== undefined ? String(ov.numerator) : "");
    setOverrideDen(ov?.denominator !== undefined ? String(ov.denominator) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kpiDetail]);

  async function saveKpiOverride() {
    if (!kpiDetail || !kpiData) return;
    setOverrideSaving(true);
    if (isSharedMonthOverride) {
      const numerator = Number(overrideNum), denominator = Number(overrideDen);
      if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || numerator < 0 || denominator < 0) {
        alert("ตัวเลขต้องเป็นจำนวนบวก"); setOverrideSaving(false); return;
      }
      await fetch("/api/exec/kpi-override", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kpi_key: kpiDetail, period_type: kpiData.period_type, period_value: kpiData.period_value, numerator, denominator }),
      });
    } else {
      const pct = Number(overridePct);
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) { alert("ร้อยละต้องอยู่ระหว่าง 0-100"); setOverrideSaving(false); return; }
      await fetch("/api/exec/kpi-override", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kpi_key: kpiDetail, period_type: kpiData.period_type, period_value: kpiData.period_value, pct, detail: overrideDetail }),
      });
    }
    await loadKpiData();
    setOverrideSaving(false);
  }

  async function clearKpiOverride() {
    if (!kpiDetail || !kpiData) return;
    setOverrideSaving(true);
    await fetch(`/api/exec/kpi-override?kpi_key=${kpiDetail}&period_type=${kpiData.period_type}&period_value=${encodeURIComponent(kpiData.period_value)}`, { method: "DELETE" });
    await loadKpiData();
    setOverridePct(""); setOverrideDetail(""); setOverrideNum(""); setOverrideDen("");
    setOverrideSaving(false);
  }

  const yearOptions = Array.from({ length: 6 }, (_, i) => String(new Date().getFullYear() - i));

  function printMonthlyExecReport() {
    if (!kpiData) return;
    setShowPrintDialog(false);

    const hires   = kpiData.new_hire_list;
    const resigns = kpiData.resign_list;
    const withOverride = (key: KpiKey, pct: number | null, detail: string) => {
      const ov = kpiData.overrides[key];
      return ov ? { pct: ov.pct, detail: ov.detail || "ข้อมูลบันทึกด้วยตนเอง" } : { pct, detail };
    };
    const kpiRows: { label: string; pct: number | null; detail: string }[] = [
      { label: "ร้อยละพนักงานลาออก",
        ...withOverride("turnover", kpiData.turnover.pct, turnoverSub(kpiData.turnover)) },
      { label: "ร้อยละพนักงานใหม่ที่ได้รับการประเมินตามกำหนด",
        ...withOverride("eval_coverage", kpiData.eval_on_time.pct, kpiData.eval_on_time.due > 0 ? `เดือนที่ 1/2/3 ตามกำหนด ${kpiData.eval_on_time.rounds.map(r => `${r.onTime}/${r.due}`).join(" · ")}` : "ยังไม่มีรอบประเมินที่ครบกำหนดในช่วงนี้") },
      { label: "ร้อยละพนักงานใหม่ที่ผ่านการอบรมปฐมนิเทศ",
        ...withOverride("orientation", kpiData.orientation.pct, kpiData.orientation.total > 0 ? `ผ่าน ${kpiData.orientation.passed} / พนักงานใหม่ ${kpiData.orientation.total} คน` : "ไม่มีพนักงานใหม่ในช่วงนี้") },
      { label: "ร้อยละความพึงพอใจของผู้ได้รับการอบรม",
        ...withOverride("satisfaction", kpiData.satisfaction.pct, kpiData.satisfaction.responses > 0 ? `จาก ${kpiData.satisfaction.responses} คำตอบ` : "ยังไม่มีการตอบแบบสอบถาม") },
      { label: "ร้อยละพนักงานใหม่ที่ผ่านการประเมินผลปฏิบัติงาน",
        ...withOverride("probation_pass", kpiData.probation_pass.pct, kpiData.probation_pass.total > 0 ? `ผ่าน ${kpiData.probation_pass.passed} / ประเมินแล้ว ${kpiData.probation_pass.total} คน` : "ยังไม่มีการประเมินครบกำหนดในช่วงนี้") },
      { label: "ร้อยละที่อบรมตามแผน",
        ...withOverride("training_plan", kpiData.training_plan.pct, kpiData.training_plan.total > 0
          ? trainingPlanDetail(kpiData.training_plan)
          : "ยังไม่มีแผนอบรมในช่วงนี้") },
      { label: "ร้อยละของบุคลากรที่มีใบประกอบวิชาชีพถูกต้อง",
        ...withOverride("license", kpiData.license.pct, kpiData.license.total > 0
          ? `ใบฯ ไม่หมดอายุ ${kpiData.license.valid} / ตำแหน่งที่ต้องมีใบฯ ${kpiData.license.total} คน`
          : "ไม่มีข้อมูลใบประกอบวิชาชีพในช่วงนี้") },
    ];

    // Shrink type density as content grows, so the report reliably fits one landscape A4 page.
    const totalRows = hires.length + resigns.length;
    const density = totalRows > 16 ? "density-ultra" : totalRows > 8 ? "density-compact" : "";

    const win = window.open("", "_blank", "width=1200,height=800");
    if (!win) return;
    win.document.write(`<!DOCTYPE html><html lang="th"><head><meta charset="UTF-8">
<title>สรุปผลการทำงานประจำเดือน ${kpiData.period_label}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
  @page{size:A4 landscape;margin:12mm 14mm}
  *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact;color-adjust:exact}
  body{font-family:'Sarabun',Arial,sans-serif;font-size:10.5pt;color:#222;margin:0}
  .paper{height:186mm;overflow:hidden}
  .hdr{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;
    border-bottom:3px solid #0038C6;padding-bottom:10px;margin-bottom:14px}
  .hdr-left{display:flex;align-items:center;gap:14px}
  .logo{width:44px;height:44px;background:#0038C6;border-radius:10px;color:#fff;
    font-weight:900;font-size:9.5pt;display:flex;align-items:center;justify-content:center;text-align:center;
    line-height:1.2;flex-shrink:0}
  h1{font-size:15pt;color:#0038C6;margin:0 0 2px;font-weight:800}
  .sub{font-size:8.5pt;color:#64748b}
  .doccode{border:1.5px solid #c4cfee;background:#F4F7FB;border-radius:8px;padding:7px 12px;
    text-align:center;font-size:8pt;color:#0038C6;font-weight:700;white-space:nowrap}
  .sect{font-size:11pt;font-weight:800;color:#0038C6;margin:14px 0 6px}
  .cols{display:grid;grid-template-columns:1fr 1fr;gap:16px}
  table{width:100%;border-collapse:collapse;font-size:9pt}
  th{background:#0038C6;color:#fff;padding:6px 7px;text-align:left;font-weight:700}
  td{border-bottom:1px solid #eef2fb;padding:5px 7px;vertical-align:middle}
  tr:nth-child(even) td{background:#F4F7FB}
  .kpi-table td.pct{font-weight:800;color:#0038C6;text-align:center;width:70px}
  .sigrow{display:grid;grid-template-columns:1fr 1fr 1fr;gap:30px;margin-top:26px}
  .sigbox{text-align:center;font-size:9pt}
  .sigline{border-top:1px solid #94a3b8;margin:32px 10px 8px}
  .signame{font-weight:700;color:#111}
  .sigtitle{color:#64748b;font-size:8pt;margin-top:1px}
  .foot{margin-top:12px;font-size:7.5pt;color:#94a3b8;text-align:right}
  @media print{.noprint{display:none}}

  body.density-compact .sect{font-size:10pt;margin:9px 0 5px}
  body.density-compact table{font-size:8pt}
  body.density-compact th,body.density-compact td{padding:4px 6px}
  body.density-compact .sigrow{margin-top:14px}
  body.density-compact .sigline{margin:18px 10px 6px}

  body.density-ultra .hdr{padding-bottom:6px;margin-bottom:8px}
  body.density-ultra h1{font-size:13pt}
  body.density-ultra .sub{font-size:7.5pt}
  body.density-ultra .sect{font-size:9pt;margin:6px 0 4px}
  body.density-ultra table{font-size:7.5pt}
  body.density-ultra th,body.density-ultra td{padding:3px 5px}
  body.density-ultra .sigrow{margin-top:8px}
  body.density-ultra .sigline{margin:10px 10px 4px}
  body.density-ultra .sigbox{font-size:8pt}
  body.density-ultra .sigtitle{font-size:7pt}
  body.density-ultra .foot{margin-top:5px}
</style></head><body class="${density}">
<div class="paper">
<div class="hdr">
  <div class="hdr-left">
    <div class="logo">RAM+</div>
    <div>
      <div class="sub">โรงพยาบาลเชียงราย ราม · Human Resource Development</div>
      <h1>สรุปผลการทำงานประจำเดือน ${kpiData.period_label}</h1>
    </div>
  </div>
  <div class="doccode">รหัสเอกสาร<br>FM-HRD-02-08 REV 01</div>
</div>

<div class="cols">
  <div>
    <div class="sect">พนักงานเริ่มงานใหม่ประจำเดือน ${kpiData.period_label}</div>
    <table>
      <thead><tr><th style="width:34px">ลำดับที่</th><th>ชื่อ-นามสกุล</th><th>ตำแหน่งงาน</th><th style="width:110px">วันที่เริ่มงาน</th></tr></thead>
      <tbody>
        ${hires.length === 0
          ? `<tr><td colspan="4" style="text-align:center;color:#94a3b8;padding:14px">ไม่มีพนักงานเริ่มงานใหม่ในช่วงนี้</td></tr>`
          : hires.map((h, i) => `<tr><td style="text-align:center">${i + 1}</td><td>${h.full_name}</td><td>${h.position ?? "—"}</td><td>${fmtShortDate(h.start_date)}</td></tr>`).join("")}
      </tbody>
    </table>
  </div>
  <div>
    <div class="sect">พนักงานลาออกประจำเดือน ${kpiData.period_label}</div>
    <table>
      <thead><tr><th style="width:34px">ลำดับที่</th><th>ชื่อ-นามสกุล</th><th>ตำแหน่งงาน</th><th style="width:110px">วันที่ทำงานวันสุดท้าย</th><th>หมายเหตุ</th></tr></thead>
      <tbody>
        ${resigns.length === 0
          ? `<tr><td colspan="5" style="text-align:center;color:#94a3b8;padding:14px">ไม่มีพนักงานลาออกในช่วงนี้</td></tr>`
          : resigns.map((r, i) => `<tr><td style="text-align:center">${i + 1}</td><td>${r.full_name}</td><td>${r.position ?? "—"}</td><td>${fmtShortDate(r.resign_date)}</td><td>${r.resign_reason ?? ""}</td></tr>`).join("")}
      </tbody>
    </table>
  </div>
</div>

<div class="sect">รายงาน KPI ของ HR ประจำเดือน ${kpiData.period_label}</div>
<table class="kpi-table">
  <thead><tr><th>ตัวชี้วัด</th><th style="width:70px">ร้อยละ</th><th>รายละเอียด</th></tr></thead>
  <tbody>
    ${kpiRows.map(k => `<tr><td>${k.label}</td><td class="pct">${k.pct === null ? "—" : k.pct + "%"}</td><td>${k.detail}</td></tr>`).join("")}
  </tbody>
</table>

<div class="sigrow">
  <div class="sigbox"><div class="sigline"></div><div class="signame">${preparerName || "……………………………"}</div><div class="sigtitle">${preparerTitle ? preparerTitle + " " : ""}(ผู้จัดทำ)</div></div>
  <div class="sigbox"><div class="sigline"></div><div class="signame">${ackName || "……………………………"}</div><div class="sigtitle">${ackTitle} (ผู้รับทราบ)</div></div>
  <div class="sigbox"><div class="sigline"></div><div class="signame">${REPORT_DOC_APPROVER.name}</div><div class="sigtitle">${REPORT_DOC_APPROVER.title} (ผู้อนุมัติ)</div></div>
</div>
<div class="foot">พิมพ์เมื่อ ${new Date().toLocaleString("th-TH")}</div>
</div>
<div class="noprint" style="margin-top:14px;text-align:center">
  <button onclick="window.print()" style="padding:9px 24px;background:#0038C6;color:#fff;border:none;border-radius:7px;cursor:pointer;font-size:12pt">🖨️ พิมพ์รายงาน</button>
</div>
</body></html>`);
    win.document.close();
    setTimeout(() => win.print(), 400);
  }

  if (loading) return (
    <PageLayout title="Executive Dashboard">
      <div style={{ textAlign: "center", padding: 80, color: "#94a3b8" }}>กำลังโหลดข้อมูล…</div>
    </PageLayout>
  );
  if (error || !data) return (
    <PageLayout title="Executive Dashboard">
      <div style={{ textAlign: "center", padding: 80, color: "#dc2626" }}>{error || "ไม่มีข้อมูล"}</div>
    </PageLayout>
  );

  const { employees, evaluations, transfers, training, users, recruit, recent_activity } = data;
  const trainPct   = training.target > 0 ? Math.round(training.actual / training.target * 100) : 0;
  const alerts     = calcAlerts(data);
  const summary    = buildAISummary(data);
  const sat        = satInfo(training.satisfaction_avg);
  const activeRate = users.total > 0 ? Math.round(users.active / users.total * 100) : 0;

  const cardBox: React.CSSProperties = {
    background: "#fff", borderRadius: 8, padding: "18px 22px", border: "1px solid #dce4f5",
  };

  return (
    <PageLayout title="Executive Dashboard">

      {/* AI Executive Summary */}
      <div style={{ background: "linear-gradient(135deg,#0038C6 0%,#1d4ed8 100%)",
        borderRadius: 12, padding: "22px 26px", marginBottom: 28, color: "#fff" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 14 }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 900, letterSpacing: "0.08em",
              textTransform: "uppercase" as const, opacity: 0.8 }}>AI Executive Summary</div>
            <div style={{ fontSize: 11, opacity: 0.6, marginTop: 2 }}>
              สรุปภาพรวมระบบ HR อัตโนมัติ
              {lastFetch && ` · อัปเดต ${lastFetch.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}`}
            </div>
          </div>
          <button onClick={load} style={{
            background: "rgba(255,255,255,0.15)", border: "1px solid rgba(255,255,255,0.3)",
            color: "#fff", borderRadius: 7, padding: "6px 14px", fontSize: 12,
            cursor: "pointer", fontFamily: "inherit", fontWeight: 700,
          }}>↻ รีเฟรช</button>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {summary.map((line, i) => (
            <div key={i} style={{ fontSize: 13, lineHeight: 1.6, opacity: 0.95,
              background: "rgba(255,255,255,0.08)", borderRadius: 7, padding: "8px 12px" }}>
              {line}
            </div>
          ))}
        </div>
      </div>

      {/* 7 ตัวชี้วัด HR KPI */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center",
        flexWrap: "wrap", gap: 10, marginBottom: 12, marginTop: 6 }}>
        <SectionTitle icon="🎯">7 ตัวชี้วัด HR KPI{(kpiViewMode === "month" || kpiViewMode === "year") && kpiData ? ` — ${kpiData.period_label}` : ""}</SectionTitle>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ display: "flex", background: "#f1f5f9", borderRadius: 8, padding: 3 }}>
            {([["overview", "ภาพรวมรายปี"], ["month", "รายเดือน"], ["year", "รายปี"], ["onepage", "สรุป 1 หน้า (A4)"]] as const).map(([t, label]) => (
              <button key={t} onClick={() => { setKpiViewMode(t); if (t === "month" || t === "year") setKpiPeriodType(t); }}
                style={{ padding: "6px 14px", borderRadius: 6, border: "none", fontFamily: "inherit",
                  fontSize: 12, fontWeight: kpiViewMode === t ? 700 : 400, cursor: "pointer",
                  background: kpiViewMode === t ? "#0038C6" : "transparent",
                  color: kpiViewMode === t ? "#fff" : "#64748b" }}>
                {label}
              </button>
            ))}
          </div>
          {(kpiViewMode === "month" || kpiViewMode === "year") && (kpiPeriodType === "month" ? (
            <input type="month" value={kpiMonth} onChange={e => setKpiMonth(e.target.value)}
              style={{ padding: "7px 12px", borderRadius: 7, border: "1.5px solid #c4cfee",
                fontSize: 13, fontFamily: "inherit", outline: "none", background: "#fff" }} />
          ) : (
            <select value={kpiYear} onChange={e => setKpiYear(e.target.value)}
              style={{ padding: "7px 12px", borderRadius: 7, border: "1.5px solid #c4cfee",
                fontSize: 13, fontFamily: "inherit", outline: "none", background: "#fff", cursor: "pointer" }}>
              {yearOptions.map(y => <option key={y} value={y}>{Number(y) + 543}</option>)}
            </select>
          ))}
          {(kpiViewMode === "month" || kpiViewMode === "year") && (
            <button onClick={openPrintDialog} disabled={!kpiData}
              style={{ padding: "7px 16px", borderRadius: 7, border: "none",
                background: kpiData ? "#0038C6" : "#c4cfee", color: "#fff", fontWeight: 700, fontSize: 12,
                cursor: kpiData ? "pointer" : "not-allowed", fontFamily: "inherit" }}>
              🖨️ พิมพ์รายงานประจำเดือน
            </button>
          )}
        </div>
      </div>
      {kpiViewMode === "overview" ? (
        <ExecYearlyOverview />
      ) : kpiViewMode === "onepage" ? (
        // One-page A4 executive summary (public/executive.html, gated + logged by functions/executive.ts).
        // It shows counts only (no names); the iframe sizes itself to its content.
        <iframe src="/executive" title="สรุปผู้บริหาร HR 1 หน้า (A4)" allowFullScreen
          style={{ display: "block", width: "100%", height: 900, border: 0, borderRadius: 12, background: "transparent" }} />
      ) : kpiLoading || !kpiData ? (
        <div style={{ textAlign: "center", padding: 40, color: "#94a3b8" }}>กำลังโหลด KPI…</div>
      ) : (() => {
        // A saved exec_kpi_overrides row for this exact period replaces the
        // live-computed pct/sub for that one card — used to backfill periods
        // where the live figure doesn't reflect what HR knows actually happened.
        const disp = (key: KpiKey, pct: number | null, sub: string): { pct: number | null; sub: string; overridden: boolean } => {
          const ov = kpiData.overrides[key];
          return ov ? { pct: ov.pct, sub: ov.detail || "ข้อมูลบันทึกด้วยตนเอง", overridden: true } : { pct, sub, overridden: false };
        };
        const turnoverD = disp("turnover", kpiData.turnover.pct, turnoverSub(kpiData.turnover));
        const evalCoverageD = disp("eval_coverage", kpiData.eval_on_time.pct, kpiData.eval_on_time.due > 0
          ? `ตามกำหนด ${kpiData.eval_on_time.onTime} / ครบกำหนด ${kpiData.eval_on_time.due} รอบ`
          : "ยังไม่มีรอบประเมินที่ครบกำหนดในช่วงนี้");
        const evalRoundRows = evalCoverageD.overridden ? null : (
          <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 4 }}>
            {kpiData.eval_on_time.rounds.map(r => (
              <div key={r.round} style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: "#475569" }}>
                <span>เดือนที่ {r.month} ({r.round} วัน)</span>
                <span style={{ fontWeight: 700, color: r.pct === null ? "#94a3b8" : pctColorHigh(r.pct) }}>
                  {r.pct === null ? "—" : `${r.pct}%`} <span style={{ fontWeight: 400, color: "#94a3b8" }}>({r.onTime}/{r.due})</span>
                </span>
              </div>
            ))}
          </div>
        );
        const orientationD = disp("orientation", kpiData.orientation.pct, kpiData.orientation.total > 0
          ? `ผ่าน ${kpiData.orientation.passed} / พนักงานใหม่ ${kpiData.orientation.total} คน`
          : "ไม่มีพนักงานใหม่ในช่วงนี้");
        const satisfactionD = disp("satisfaction", kpiData.satisfaction.pct, kpiData.satisfaction.responses > 0
          ? `จาก ${kpiData.satisfaction.responses} คำตอบ`
          : "ยังไม่มีการตอบแบบสอบถาม");
        const probationPassD = disp("probation_pass", kpiData.probation_pass.pct, kpiData.probation_pass.total > 0
          ? `ผ่าน ${kpiData.probation_pass.passed} / ประเมินแล้ว ${kpiData.probation_pass.total} คน`
          : "ยังไม่มีการประเมินครบกำหนดในช่วงนี้");
        const trainingPlanD = disp("training_plan", kpiData.training_plan.pct, kpiData.training_plan.total > 0
          ? trainingPlanDetail(kpiData.training_plan)
          : "ยังไม่มีแผนอบรมในช่วงนี้");
        const licenseD = disp("license", kpiData.license.pct, kpiData.license.total > 0
          ? `ใบฯ ไม่หมดอายุ ${kpiData.license.valid} / ตำแหน่งที่ต้องมีใบฯ ${kpiData.license.total} คน`
          : "ไม่มีตำแหน่งที่ต้องมีใบประกอบวิชาชีพ");
        const overrideNote = (o: boolean) => o ? " (กรอกเอง)" : "";

        return (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
          gap: 14, marginBottom: 28 }}>
          <KpiCard label={`ร้อยละพนักงานลาออก${overrideNote(turnoverD.overridden)}`} icon="📉"
            pct={turnoverD.pct} color={pctColorLow(turnoverD.pct ?? 0)}
            sub={turnoverD.sub}
            onClick={() => setKpiDetail("turnover")} />
          <KpiCard label={`ร้อยละพนักงานใหม่ที่ได้รับการประเมินตามกำหนด${overrideNote(evalCoverageD.overridden)}`} icon="📋"
            pct={evalCoverageD.pct} color={pctColorHigh(evalCoverageD.pct)}
            sub={evalCoverageD.sub} extra={evalRoundRows}
            onClick={() => setKpiDetail("eval_coverage")} />
          <KpiCard label={`ร้อยละพนักงานใหม่ที่ผ่านการอบรมปฐมนิเทศ${overrideNote(orientationD.overridden)}`} icon="🧑‍🏫"
            pct={orientationD.pct} color={pctColorHigh(orientationD.pct)}
            sub={orientationD.sub}
            onClick={() => setKpiDetail("orientation")} />
          <KpiCard label={`ร้อยละความพึงพอใจของผู้ได้รับการอบรม${overrideNote(satisfactionD.overridden)}`} icon="⭐"
            pct={satisfactionD.pct} color={pctColorHigh(satisfactionD.pct)}
            sub={satisfactionD.sub}
            onClick={() => setKpiDetail("satisfaction")} />
          <KpiCard label={`ร้อยละพนักงานใหม่ที่ผ่านการประเมินผลปฏิบัติงาน${overrideNote(probationPassD.overridden)}`} icon="📝"
            pct={probationPassD.pct} color={pctColorHigh(probationPassD.pct)}
            sub={probationPassD.sub}
            onClick={() => setKpiDetail("probation_pass")} />
          <KpiCard label={`ร้อยละที่อบรมตามแผน${overrideNote(trainingPlanD.overridden)}`} icon="📚"
            pct={trainingPlanD.pct} color={pctColorHigh(trainingPlanD.pct)}
            sub={trainingPlanD.sub}
            onClick={() => setKpiDetail("training_plan")} />
          <KpiCard label={`ร้อยละของบุคลากรที่มีใบประกอบวิชาชีพถูกต้อง${overrideNote(licenseD.overridden)}`} icon="🪪"
            pct={licenseD.pct} color={pctColorHigh(licenseD.pct)}
            sub={licenseD.sub}
            onClick={() => setKpiDetail("license")} />
        </div>
        );
      })()}
      <OtBudgetExecSection />
      {/* ISO 9001 HR quality-objective KPIs (FM-ISO-01-01 to 03) */}
      <SectionTitle icon="🛡️">วัตถุประสงค์คุณภาพ HR (ISO)</SectionTitle>
      <IsoQualitySection />

      {/* KPI Alert Bar */}
      <SectionTitle icon="⚡">KPI Alert — สถานะระบบ</SectionTitle>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 28 }}>
        <AlertChip level={alerts.emp} label="บุคลากร"
          detail={alerts.emp === "green" ? "ปกติ" : `ค้างประเมิน ${employees.due_eval} ราย`} />
        <AlertChip level={alerts.ev} label="ประเมินผล"
          detail={alerts.ev === "green" ? "ปกติ" : `รออนุมัติ ${evaluations.pending} ราย`} />
        <AlertChip level={alerts.tr} label="ฝึกอบรม"
          detail={training.satisfaction_avg !== null
            ? `ความพึงพอใจ ${training.satisfaction_avg}%`
            : `เข้าอบรม ${trainPct}%`} />
        <AlertChip level={alerts.tx} label="โอนย้าย"
          detail={alerts.tx === "green" ? "ปกติ" : `รออนุมัติ ${transfers.pending} รายการ`} />
        <AlertChip level={alerts.us} label="ผู้ใช้งาน"
          detail={`Active ${activeRate}% (${users.active}/${users.total})`} />
        <AlertChip level={alerts.rc} label="สรรหา"
          detail={recruit.no_data ? "ไม่สามารถโหลดข้อมูล" : `รอพิจารณา ${recruit.pending} / บรรจุ ${recruit.hired}`} />
      </div>

      {/* บุคลากร */}
      <SectionTitle icon="👥">บุคลากร</SectionTitle>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))", gap: 12, marginBottom: 28 }}>
        <KPI label="พนักงานทั้งหมด"       value={employees.total}    color="#0038C6" />
        <KPI label="ทดลองงาน"             value={employees.probation} color="#d97706" />
        <KPI label="ผ่านทดลองงาน"         value={employees.passed}    color="#16a34a" />
        <KPI label="ลาออก"               value={employees.resigned}  color="#94a3b8" />
        {employees.due_eval > 0 && (
          <KPI label="ค้างประเมิน 90 วัน" value={employees.due_eval}
            color="#dc2626" sub="⚠ รอดำเนินการ" />
        )}
      </div>

      {/* ประเมินผล */}
      <SectionTitle icon="📋">ผลการประเมินพนักงาน</SectionTitle>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))", gap: 12, marginBottom: 16 }}>
        <KPI label="ใบประเมินทั้งหมด" value={evaluations.total}   color="#0038C6" />
        <KPI label="รออนุมัติ"        value={evaluations.pending}  color="#d97706"
          sub={evaluations.pending > 3 ? "⚠ เกิน SLA" : undefined} />
        <KPI label="อนุมัติแล้ว"      value={evaluations.approved} color="#16a34a" />
        <KPI label="ไม่ผ่าน"          value={evaluations.rejected} color="#dc2626" />
      </div>
      {evaluations.total > 0 && (
        <div style={{ ...cardBox, marginBottom: 16, display: "flex", gap: 20, alignItems: "center" }}>
          <div style={{ fontSize: 12, color: "#64748b", whiteSpace: "nowrap" }}>อัตราผ่านเกณฑ์</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: "#16a34a", whiteSpace: "nowrap" }}>
            {Math.round(evaluations.approved / evaluations.total * 100)}%
          </div>
          <div style={{ flex: 1, height: 8, background: "#e8eeff", borderRadius: 4 }}>
            <div style={{
              height: 8, background: "#16a34a", borderRadius: 4, transition: "width .4s",
              width: `${Math.round(evaluations.approved / evaluations.total * 100)}%`,
            }} />
          </div>
          <div style={{ fontSize: 12, color: "#94a3b8", whiteSpace: "nowrap" }}>
            {evaluations.approved}/{evaluations.total} ราย
          </div>
        </div>
      )}

      {/* Grade distribution */}
      {evaluations.grades.length > 0 && (
        <div style={{ ...cardBox, marginBottom: 16 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#475569",
            letterSpacing: "0.08em", textTransform: "uppercase" as const, marginBottom: 14 }}>
            การกระจายเกรด
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {evaluations.grades.map(g => (
              <div key={g.grade} style={{
                textAlign: "center",
                background: (GRADE_COLORS[g.grade] ?? "#94a3b8") + "12",
                border: `1px solid ${(GRADE_COLORS[g.grade] ?? "#94a3b8")}30`,
                borderRadius: 8, padding: "10px 20px",
              }}>
                <div style={{ fontSize: 22, fontWeight: 800, color: GRADE_COLORS[g.grade] ?? "#94a3b8" }}>{g.grade}</div>
                <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>{g.n} คน</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Score by division */}
      {evaluations.by_division.length > 0 && (
        <div style={{ ...cardBox, marginBottom: 28 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#475569",
            letterSpacing: "0.08em", textTransform: "uppercase" as const, marginBottom: 14 }}>
            คะแนนเฉลี่ยรายฝ่าย
          </div>
          {evaluations.by_division.map(d => (
            <div key={d.division} style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10 }}>
              <div style={{ width: 150, fontSize: 13, color: "#475569", flexShrink: 0 }}>{d.division ?? "—"}</div>
              <div style={{ flex: 1, height: 8, background: "#e8eeff", borderRadius: 4 }}>
                <div style={{
                  height: 8, background: "#0038C6", borderRadius: 4,
                  width: `${Math.min(100, d.avg_score)}%`, transition: "width .4s",
                }} />
              </div>
              <div style={{ width: 44, textAlign: "right", fontSize: 13, fontWeight: 700, color: "#0038C6" }}>{d.avg_score}</div>
              <div style={{ width: 40, textAlign: "right", fontSize: 11, color: "#94a3b8" }}>{d.count} คน</div>
            </div>
          ))}
        </div>
      )}

      {/* Training + Transfer */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 28 }}>

        {/* Training */}
        <div style={{ ...cardBox, borderLeft: "4px solid #16a34a" }}>
          <SectionTitle icon="🎓">การฝึกอบรม</SectionTitle>
          <RowStat label="หลักสูตรทั้งหมด"           value={training.total}      color="#0038C6" />
          <RowStat label="เสร็จแล้ว"                  value={training.done}       color="#16a34a" />
          <RowStat label="ใบรับรองที่ออกแล้ว"         value={training.cert_count} color="#0891b2" />
          <RowStat
            label={`ผู้เข้าอบรม (เป้า ${training.target} คน)`}
            value={`${training.actual} (${trainPct}%)`}
            color={trainPct >= 80 ? "#16a34a" : trainPct >= 60 ? "#d97706" : "#dc2626"}
          />
          {/* Satisfaction */}
          <div style={{ marginTop: 12, padding: "12px 14px",
            background: sat.color + "10", borderRadius: 8, border: `1px solid ${sat.color}30` }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#475569",
                  textTransform: "uppercase" as const, letterSpacing: "0.07em" }}>ความพึงพอใจ</div>
                <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 1 }}>
                  {training.total_responses > 0
                    ? `จาก ${training.total_responses} คำตอบ`
                    : "ยังไม่มีการตอบแบบสอบถาม"}
                </div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: 24, fontWeight: 900, color: sat.color }}>
                  {training.satisfaction_avg !== null ? `${training.satisfaction_avg}%` : "—"}
                </div>
                <div style={{ fontSize: 11, fontWeight: 700, color: sat.color }}>{sat.label}</div>
              </div>
            </div>
            {training.satisfaction_avg !== null && (
              <div style={{ marginTop: 8, height: 6, background: "#e8eeff", borderRadius: 3 }}>
                <div style={{
                  height: 6, background: sat.color, borderRadius: 3,
                  width: `${training.satisfaction_avg}%`, transition: "width .4s",
                }} />
              </div>
            )}
          </div>
        </div>

        {/* Transfer */}
        <div style={{ ...cardBox, borderLeft: "4px solid #0038C6" }}>
          <SectionTitle icon="🔄">คำขอย้ายแผนก</SectionTitle>
          <RowStat label="ทั้งหมด"      value={transfers.total}     color="#0038C6" />
          <RowStat label="รออนุมัติ"    value={transfers.pending}   color="#d97706" />
          <RowStat label="เสร็จสมบูรณ์" value={transfers.completed} color="#16a34a" />
          <RowStat label="ปฏิเสธ"      value={transfers.rejected}  color="#dc2626" />
          {transfers.total > 0 && (
            <div style={{ marginTop: 12 }}>
              <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>
                อัตราอนุมัติ {Math.round(transfers.completed / transfers.total * 100)}%
              </div>
              <div style={{ height: 6, background: "#e8eeff", borderRadius: 3 }}>
                <div style={{
                  height: 6, background: "#16a34a", borderRadius: 3, transition: "width .4s",
                  width: `${Math.round(transfers.completed / transfers.total * 100)}%`,
                }} />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* User Management */}
      <SectionTitle icon="👤">ผู้ใช้งานระบบ</SectionTitle>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))", gap: 12, marginBottom: 28 }}>
        <KPI label="ผู้ใช้งานทั้งหมด" value={users.total}         color="#0038C6" />
        <KPI label="Active User"       value={users.active}         color="#16a34a"
          sub={`${activeRate}% ของผู้ใช้ทั้งหมด`} />
        <KPI label="Inactive User"     value={users.inactive}       color="#94a3b8" />
        <KPI label="Administrator"     value={users.admin_count}    color="#7c3aed" />
        <KPI label="ใหม่เดือนนี้"     value={users.new_this_month} color="#0891b2" />
      </div>

      {/* Recruitment */}
      <SectionTitle icon="📄">ระบบสรรหาบุคลากร</SectionTitle>
      {recruit.no_data ? (
        <div style={{ ...cardBox, marginBottom: 28, borderLeft: "4px solid #d97706",
          display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ fontSize: 28 }}>⚠️</div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "#475569" }}>ไม่สามารถโหลดข้อมูลจาก Google Sheets ได้</div>
            <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>
              ดูข้อมูลโดยตรงได้ที่{" "}
              <a href="/recruit" style={{ color: "#0038C6", fontWeight: 700 }}>ระบบสรรหาบุคลากร</a>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))", gap: 12, marginBottom: 16 }}>
            <KPI label="ใบสมัครทั้งหมด"    value={recruit.total}      color="#0038C6" />
            <KPI label="รอพิจารณา"          value={recruit.pending}    color="#d97706"
              sub={recruit.pending > 10 ? "⚠ มากผิดปกติ" : undefined} />
            <KPI label="รอนัดสัมภาษณ์"     value={recruit.interview}  color="#0891b2" />
            <KPI label="ผ่านการสัมภาษณ์"   value={recruit.passed}     color="#7c3aed" />
            <KPI label="รับเข้างาน"         value={recruit.hired}      color="#16a34a" />
            <KPI label="ไม่ผ่าน"            value={recruit.rejected}   color="#dc2626" />
          </div>
          {recruit.total > 0 && (
            <div style={{ ...cardBox, marginBottom: 28, display: "flex", gap: 20, alignItems: "center" }}>
              <div style={{ fontSize: 12, color: "#64748b", whiteSpace: "nowrap" }}>Hiring Rate</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: "#16a34a", whiteSpace: "nowrap" }}>
                {recruit.hiring_rate}%
              </div>
              <div style={{ flex: 1, height: 8, background: "#e8eeff", borderRadius: 4 }}>
                <div style={{
                  height: 8, background: "#16a34a", borderRadius: 4, transition: "width .4s",
                  width: `${recruit.hiring_rate}%`,
                }} />
              </div>
              <div style={{ fontSize: 12, color: "#94a3b8", whiteSpace: "nowrap" }}>
                {recruit.hired}/{recruit.total} คน ·{" "}
                <a href="/recruit" style={{ color: "#0038C6", fontWeight: 700 }}>ดูรายละเอียด</a>
              </div>
            </div>
          )}
        </>
      )}

      {/* Activity log */}
      <SectionTitle icon="📌">กิจกรรมล่าสุด</SectionTitle>
      <div style={{ ...cardBox, overflow: "hidden" }}>
        {recent_activity.length === 0 ? (
          <div style={{ color: "#94a3b8", fontSize: 13, textAlign: "center", padding: 24 }}>ยังไม่มีกิจกรรม</div>
        ) : recent_activity.map((a, i) => (
          <div key={i} style={{
            display: "flex", alignItems: "center", gap: 14, padding: "12px 20px",
            borderBottom: i < recent_activity.length - 1 ? "1px solid #f0f5ff" : "none",
          }}>
            <div style={{ width: 8, height: 8, borderRadius: "50%", background: "#0038C6", flexShrink: 0 }} />
            <div style={{ flex: 1 }}>
              <span style={{ fontWeight: 700, fontSize: 13, color: "#0a1628" }}>{a.actor_name}</span>
              <span style={{ fontSize: 13, color: "#64748b" }}>
                {" "}— {ACTION_LABEL[a.action] ?? a.action}
                <span style={{ fontSize: 11, color: "#94a3b8", marginLeft: 6 }}>
                  ({MODULE_LABEL[a.module] ?? a.module})
                </span>
              </span>
            </div>
            <div style={{ fontSize: 11, color: "#94a3b8", whiteSpace: "nowrap", fontFamily: "monospace" }}>
              {new Date(a.created_at).toLocaleString("th-TH", {
                day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit",
              })}
            </div>
          </div>
        ))}
      </div>

      {showPrintDialog && (() => {
        const rowStyle: React.CSSProperties = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 14 };
        const inp: React.CSSProperties = { width: "100%", padding: "8px 11px", borderRadius: 7,
          border: "1.5px solid #c4cfee", fontSize: 13, fontFamily: "inherit", outline: "none", boxSizing: "border-box" };
        const lbl: React.CSSProperties = { display: "block", fontSize: 11, fontWeight: 700, color: "#475569",
          textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6, marginTop: 12 };
        return (
          <div onClick={e => { if (e.target === e.currentTarget) setShowPrintDialog(false); }}
            style={{ position: "fixed", inset: 0, background: "rgba(10,22,56,.55)",
              display: "flex", alignItems: "center", justifyContent: "center", zIndex: 200, padding: 20 }}>
            <div style={{ background: "#fff", borderRadius: 12, padding: 28, maxWidth: 480, width: "100%",
              maxHeight: "88vh", overflowY: "auto", border: "1px solid #c4cfee", borderTop: "4px solid #0038C6" }}>
              <div style={{ fontSize: 16, fontWeight: 800, color: "#0a1628", marginBottom: 4 }}>
                🖨️ พิมพ์รายงานประจำเดือน — {kpiData?.period_label}
              </div>
              <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 6 }}>
                แก้ไขชื่อหรือตำแหน่งผู้จัดทำ/ผู้รับทราบได้ก่อนพิมพ์ · ผู้อนุมัติกำหนดตายตัว
              </div>

              <label style={lbl}>ผู้จัดทำ</label>
              <div style={rowStyle}>
                <input style={inp} placeholder="ชื่อ-นามสกุล" value={preparerName} onChange={e => setPreparerName(e.target.value)} />
                <input style={inp} placeholder="ตำแหน่ง" value={preparerTitle} onChange={e => setPreparerTitle(e.target.value)} />
              </div>

              <label style={lbl}>ผู้รับทราบ</label>
              <div style={rowStyle}>
                <input style={inp} placeholder="ชื่อ-นามสกุล" value={ackName} onChange={e => setAckName(e.target.value)} />
                <input style={inp} placeholder="ตำแหน่ง" value={ackTitle} onChange={e => setAckTitle(e.target.value)} />
              </div>

              <label style={lbl}>ผู้อนุมัติ (ตายตัว)</label>
              <div style={{ background: "#f0f5ff", border: "1px solid #dce4f5", borderRadius: 8,
                padding: "10px 14px", fontSize: 13, color: "#475569" }}>
                <b>{REPORT_DOC_APPROVER.name}</b> — {REPORT_DOC_APPROVER.title}
              </div>

              <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
                <button onClick={() => setShowPrintDialog(false)}
                  style={{ flex: 1, padding: "10px 0", borderRadius: 7, border: "1.5px solid #c4cfee",
                    background: "#fff", cursor: "pointer", fontFamily: "inherit" }}>ยกเลิก</button>
                <button onClick={printMonthlyExecReport}
                  style={{ flex: 2, padding: "10px 0", borderRadius: 7, border: "none",
                    background: "#0038C6", color: "#fff", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
                  🖨️ พิมพ์รายงาน
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {kpiDetail && kpiData && (() => {
        const CONFIG: Record<KpiKey, { title: string; icon: string; modulePath: string; moduleLabel: string }> = {
          turnover:        { title: "รายชื่อพนักงานลาออก", icon: "📉", modulePath: "/manpower", moduleLabel: "ไปที่ระบบอัตรากำลัง →" },
          eval_coverage:   { title: "พนักงานใหม่ที่ได้รับการประเมินตามกำหนด (เดือนที่ 1 / 2 / 3)", icon: "📋", modulePath: "/eval", moduleLabel: "ไปที่ระบบประเมินผล →" },
          orientation:     { title: "พนักงานใหม่ที่ผ่าน/ยังไม่ผ่านการอบรมปฐมนิเทศ", icon: "🧑‍🏫", modulePath: "/training", moduleLabel: "ไปที่ระบบฝึกอบรม →" },
          satisfaction:    { title: "ความพึงพอใจของผู้เข้าอบรม แยกตามหลักสูตร", icon: "⭐", modulePath: "/training", moduleLabel: "ไปที่ระบบฝึกอบรม →" },
          probation_pass:  { title: "ผลการประเมินทดลองงาน (รอบสุดท้าย) ที่อนุมัติในช่วงนี้", icon: "📝", modulePath: "/eval", moduleLabel: "ไปที่ระบบประเมินผล →" },
          training_plan:   { title: "หลักสูตรอบรมตามแผนในช่วงนี้", icon: "📚", modulePath: "/training", moduleLabel: "ไปที่ระบบฝึกอบรม →" },
          license:         { title: "ใบประกอบวิชาชีพ ตำแหน่งที่ต้องมี", icon: "🪪", modulePath: "/manpower", moduleLabel: "ไปที่ระบบอัตรากำลัง →" },
        };
        const cfg = CONFIG[kpiDetail];
        const thStyle: React.CSSProperties = { padding: "8px 12px", textAlign: "left", fontWeight: 700,
          color: "#475569", borderBottom: "2px solid #dce4f5", fontSize: 11, letterSpacing: "0.06em",
          textTransform: "uppercase" as const, background: "#f4f7ff" };
        const tdStyle: React.CSSProperties = { padding: "9px 12px", fontSize: 13, borderBottom: "1px solid #f0f5ff" };
        const badge = (ok: boolean, yes: string, no: string) => (
          <span style={{ padding: "2px 9px", borderRadius: 999, fontSize: 11, fontWeight: 700,
            background: ok ? "#f0fdf4" : "#fef2f2", color: ok ? "#16a34a" : "#dc2626" }}>{ok ? yes : no}</span>
        );

        let rows: React.ReactNode;
        if (kpiDetail === "turnover") {
          rows = kpiData.resign_list.length === 0
            ? <tr><td colSpan={3} style={{ ...tdStyle, textAlign: "center", color: "#94a3b8" }}>ไม่มีพนักงานลาออกในช่วงนี้</td></tr>
            : kpiData.resign_list.map((r, i) => (
              <tr key={i}><td style={tdStyle}>{r.full_name}<div style={{ fontSize: 11, color: "#94a3b8" }}>{r.position ?? "—"}</div></td>
                <td style={tdStyle}>{fmtShortDate(r.resign_date)}</td><td style={tdStyle}>{r.resign_reason ?? "—"}</td></tr>
            ));
        } else if (kpiDetail === "eval_coverage") {
          const STATE_STYLE: Record<string, { bg: string; color: string; label: string }> = {
            ontime:  { bg: "#f0fdf4", color: "#16a34a", label: "สร้างทันกำหนด" },
            late:    { bg: "#fff7ed", color: "#c2410c", label: "สร้างเกินกำหนด" },
            missing: { bg: "#fef2f2", color: "#dc2626", label: "ยังไม่สร้างแบบประเมิน" },
            waiting: { bg: "#f1f5f9", color: "#94a3b8", label: "รอถึงรอบ" },
            na:      { bg: "#f1f5f9", color: "#cbd5e1", label: "ไม่มีรอบนี้" },
          };
          rows = kpiData.eval_on_time_list.length === 0
            ? <tr><td colSpan={3} style={{ ...tdStyle, textAlign: "center", color: "#94a3b8" }}>ไม่มีพนักงานใหม่ในช่วงนี้</td></tr>
            : kpiData.eval_on_time_list.map(r => (
              <tr key={r.id}><td style={tdStyle}>{r.full_name}<div style={{ fontSize: 11, color: "#94a3b8" }}>{r.position ?? "—"}</div></td>
                <td style={tdStyle}>{fmtShortDate(r.start_date)}</td>
                <td style={tdStyle}>
                  {r.rounds.map(x => { const st = STATE_STYLE[x.state]; return (
                    <div key={x.round} style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 2 }}>
                      <span style={{ fontSize: 10.5, color: "#94a3b8", width: 44 }}>เดือน {x.month}</span>
                      <span style={{ padding: "1px 8px", borderRadius: 999, fontSize: 10.5, fontWeight: 700, background: st.bg, color: st.color }}>{st.label}</span>
                    </div>); })}
                </td></tr>
            ));
        } else if (kpiDetail === "orientation") {
          rows = kpiData.orientation_list.length === 0
            ? <tr><td colSpan={3} style={{ ...tdStyle, textAlign: "center", color: "#94a3b8" }}>ไม่มีพนักงานใหม่ในช่วงนี้</td></tr>
            : kpiData.orientation_list.map(r => (
              <tr key={r.id} style={r.excluded ? { opacity: 0.5 } : undefined}>
                <td style={tdStyle}>{r.full_name}<div style={{ fontSize: 11, color: "#94a3b8" }}>{r.position ?? "—"}</div></td>
                <td style={tdStyle}>{fmtShortDate(r.start_date)}
                  {r.deferred && <div style={{ fontSize: 10.5, color: "#b45309" }}>เริ่มงานหลังปฐมนิเทศเดือนก่อน → นับเดือนนี้</div>}
                </td>
                <td style={tdStyle}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    {r.excluded
                      ? <span style={{ padding: "2px 9px", borderRadius: 999, fontSize: 11, fontWeight: 700, background: "#f1f5f9", color: "#64748b" }}>ไม่นับใน KPI นี้</span>
                      : badge(r.oriented, "ผ่านแล้ว", "ยังไม่ผ่าน")}
                    <button onClick={() => toggleOrientationExclusion(r.id, r.excluded)} disabled={orientationExclToggling === r.id}
                      style={{ border: "1px solid #c4cfee", background: "#fff", borderRadius: 5, padding: "2px 8px",
                        fontSize: 10.5, color: "#475569", cursor: orientationExclToggling === r.id ? "not-allowed" : "pointer", fontFamily: "inherit" }}>
                      {orientationExclToggling === r.id ? "…" : r.excluded ? "นับกลับเข้า KPI" : "ไม่ใช่พนักงานใหม่ (ย้าย/เปลี่ยนตำแหน่ง)"}
                    </button>
                  </div>
                </td>
              </tr>
            ));
        } else if (kpiDetail === "satisfaction") {
          rows = kpiData.satisfaction_list.length === 0
            ? <tr><td colSpan={3} style={{ ...tdStyle, textAlign: "center", color: "#94a3b8" }}>ยังไม่มีการตอบแบบสอบถามในช่วงนี้</td></tr>
            : kpiData.satisfaction_list.map(r => (
              <tr key={r.course_id}><td style={tdStyle}>{r.course}</td>
                <td style={tdStyle}>{r.course_date ? fmtShortDate(r.course_date) : "—"}</td>
                <td style={tdStyle}><b style={{ color: "#0038C6" }}>{r.avg_pct}%</b> ({r.n} คำตอบ)</td></tr>
            ));
        } else if (kpiDetail === "probation_pass") {
          rows = kpiData.probation_pass_list.length === 0
            ? <tr><td colSpan={3} style={{ ...tdStyle, textAlign: "center", color: "#94a3b8" }}>ยังไม่มีการประเมินครบกำหนดในช่วงนี้</td></tr>
            : kpiData.probation_pass_list.map(r => (
              <tr key={r.eval_id}><td style={tdStyle}>{r.full_name}<div style={{ fontSize: 11, color: "#94a3b8" }}>{r.position ?? "—"}</div></td>
                <td style={tdStyle}>{fmtShortDate(r.updated_at.slice(0, 10))}</td>
                <td style={tdStyle}>{badge(r.decision === "บรรจุเป็นพนักงานประจำ" || (r.decision?.startsWith("ถือว่าผ่าน") ?? false), r.decision ?? "—", r.decision ?? "—")}</td></tr>
            ));
        } else if (kpiDetail === "training_plan") {
          rows = kpiData.training_plan_list.length === 0
            ? <tr><td colSpan={3} style={{ ...tdStyle, textAlign: "center", color: "#94a3b8" }}>ยังไม่มีแผนอบรมในช่วงนี้</td></tr>
            : kpiData.training_plan_list.map(r => (
              <tr key={r.id}><td style={tdStyle}>{r.course}</td>
                <td style={tdStyle}>{r.course_date ? fmtShortDate(r.course_date) : "—"}</td>
                <td style={tdStyle}>{r.is_cancelled ? badge(false, "", "ยกเลิก") : badge(r.status === "done", "จัดแล้ว", r.status)}</td></tr>
            ));
        } else {
          rows = kpiData.license_list.length === 0
            ? <tr><td colSpan={3} style={{ ...tdStyle, textAlign: "center", color: "#94a3b8" }}>ไม่มีตำแหน่งที่ต้องมีใบประกอบวิชาชีพ</td></tr>
            : kpiData.license_list.map(r => (
              <tr key={r.id} style={r.excluded ? { opacity: 0.5 } : undefined}>
                <td style={tdStyle}>{r.full_name}<div style={{ fontSize: 11, color: "#94a3b8" }}>{r.position ?? "—"}</div></td>
                <td style={tdStyle}>{r.license_expiry ? fmtShortDate(r.license_expiry) : "ไม่มีข้อมูล"}</td>
                <td style={tdStyle}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    {r.excluded
                      ? <span style={{ padding: "2px 9px", borderRadius: 999, fontSize: 11, fontWeight: 700, background: "#f1f5f9", color: "#64748b" }}>ไม่นับใน KPI นี้</span>
                      : badge(r.valid, "ยังไม่หมดอายุ", "หมดอายุ/ไม่มีข้อมูล")}
                    <button onClick={() => toggleLicenseExclusion(r.id, r.excluded)} disabled={licenseExclToggling === r.id}
                      style={{ border: "1px solid #c4cfee", background: "#fff", borderRadius: 5, padding: "2px 8px",
                        fontSize: 10.5, color: "#475569", cursor: licenseExclToggling === r.id ? "not-allowed" : "pointer", fontFamily: "inherit" }}>
                      {licenseExclToggling === r.id ? "…" : r.excluded ? "นับกลับเข้า KPI" : "ไม่ต้องนับ"}
                    </button>
                  </div>
                </td>
              </tr>
            ));
        }

        const headCols: [string, string, string] =
          kpiDetail === "turnover"       ? ["ชื่อ-นามสกุล", "วันที่ลาออก", "เหตุผล"] :
          kpiDetail === "satisfaction"    ? ["หลักสูตร", "วันที่อบรม", "คะแนนเฉลี่ย"] :
          kpiDetail === "training_plan"   ? ["หลักสูตร", "วันที่อบรม", "สถานะ"] :
          kpiDetail === "eval_coverage"   ? ["ชื่อ-นามสกุล", "วันที่เริ่มงาน", "ประเมินตามกำหนด"] :
          kpiDetail === "orientation"     ? ["ชื่อ-นามสกุล", "วันที่เริ่มงาน", "สถานะปฐมนิเทศ"] :
          kpiDetail === "license"         ? ["ชื่อ-นามสกุล", "วันหมดอายุใบฯ", "สถานะ"] :
                                             ["ชื่อ-นามสกุล", "วันที่อนุมัติ", "ผลการประเมิน"];

        return (
          <div onClick={e => { if (e.target === e.currentTarget) setKpiDetail(null); }}
            style={{ position: "fixed", inset: 0, background: "rgba(10,22,56,.55)",
              display: "flex", alignItems: "center", justifyContent: "center", zIndex: 200, padding: 20 }}>
            <div style={{ background: "#fff", borderRadius: 12, padding: 24, maxWidth: 620, width: "100%",
              maxHeight: "84vh", display: "flex", flexDirection: "column",
              border: "1px solid #c4cfee", borderTop: "4px solid #0038C6" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 4 }}>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: "#0a1628" }}>{cfg.icon} {cfg.title}</div>
                  <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>{kpiData.period_label}</div>
                </div>
                <button onClick={() => setKpiDetail(null)}
                  style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "#94a3b8", lineHeight: 1 }}>✕</button>
              </div>
              <div style={{ overflowY: "auto", marginTop: 12, marginBottom: 4, border: "1px solid #f0f5ff", borderRadius: 8 }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead><tr>{headCols.map(h => <th key={h} style={thStyle}>{h}</th>)}</tr></thead>
                  <tbody>{rows}</tbody>
                </table>
              </div>

              <div style={{ marginTop: 14, padding: 12, background: "#f8fafc", borderRadius: 8, border: "1px solid #e2e8f0" }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#475569", marginBottom: 8 }}>
                  กรอกข้อมูลย้อนหลัง (แทนค่าที่คำนวณสด สำหรับช่วง {kpiData.period_label})
                  {isSharedMonthOverride && <span style={{ color: "#0038C6" }}> — ใช้ร่วมกับตาราง ISO ด้านล่าง</span>}
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  {isSharedMonthOverride ? (
                    <>
                      <input type="number" min={0} value={overrideNum}
                        onChange={e => setOverrideNum(e.target.value)} placeholder="จำนวนที่ผ่าน/นับได้"
                        style={{ width: 130, padding: "7px 9px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13, fontFamily: "inherit" }} />
                      <span style={{ color: "#94a3b8" }}>/</span>
                      <input type="number" min={0} value={overrideDen}
                        onChange={e => setOverrideDen(e.target.value)} placeholder="จำนวนทั้งหมด"
                        style={{ width: 130, padding: "7px 9px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13, fontFamily: "inherit" }} />
                    </>
                  ) : (
                    <>
                      <input type="number" min={0} max={100} step="0.1" value={overridePct}
                        onChange={e => setOverridePct(e.target.value)} placeholder="ร้อยละ"
                        style={{ width: 90, padding: "7px 9px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13, fontFamily: "inherit" }} />
                      <input type="text" value={overrideDetail} onChange={e => setOverrideDetail(e.target.value)}
                        placeholder="รายละเอียด (ไม่บังคับ)"
                        style={{ flex: 1, minWidth: 140, padding: "7px 9px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 13, fontFamily: "inherit" }} />
                    </>
                  )}
                  <button onClick={saveKpiOverride}
                    disabled={overrideSaving || (isSharedMonthOverride ? (overrideNum === "" || overrideDen === "") : overridePct === "")}
                    style={{ padding: "7px 14px", borderRadius: 6, background: "#0038C6", color: "#fff",
                      border: "none", fontWeight: 700, fontSize: 12.5, cursor: overrideSaving ? "not-allowed" : "pointer", fontFamily: "inherit" }}>
                    {overrideSaving ? "…" : "บันทึก"}
                  </button>
                  {kpiData.overrides[kpiDetail] && (
                    <button onClick={clearKpiOverride} disabled={overrideSaving}
                      style={{ padding: "7px 14px", borderRadius: 6, background: "#fff", color: "#dc2626",
                        border: "1px solid #fecaca", fontWeight: 700, fontSize: 12.5, cursor: overrideSaving ? "not-allowed" : "pointer", fontFamily: "inherit" }}>
                      ล้างค่า (ใช้ค่าคำนวณสด)
                    </button>
                  )}
                </div>
              </div>

              <div style={{ marginTop: 14, display: "flex", justifyContent: "flex-end" }}>
                <a href={cfg.modulePath} style={{ padding: "9px 18px", borderRadius: 7, background: "#0038C6",
                  color: "#fff", fontWeight: 700, fontSize: 13, textDecoration: "none" }}>
                  {cfg.moduleLabel}
                </a>
              </div>
            </div>
          </div>
        );
      })()}
    </PageLayout>
  );
}
