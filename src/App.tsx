import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import Login from "./pages/Login";
import Home from "./pages/Home";
import EvalPage from "./pages/eval/EvalPage";
import TransferPage from "./pages/transfer/TransferPage";
import TrainingPage from "./pages/training/TrainingPage";
import ExecPage from "./pages/exec/ExecPage";
import RecruitPage from "./pages/recruit/RecruitPage";
import AdminPage from "./pages/admin/AdminPage";
import OrgPage from "./pages/admin/OrgPage";
import BackupPage from "./pages/admin/BackupPage";
import CheckinPage from "./pages/CheckinPage";
import CertVerifyPage from "./pages/CertVerifyPage";
import SurveyPage from "./pages/SurveyPage";
import WorkflowPage from "./pages/WorkflowPage";
import ManpowerPage from "./pages/manpower/ManpowerPage";
import BarManagementPage from "./pages/manpower/bar/BarManagementPage";
import OrderOutPage from "./pages/order/OrderOutPage";
import DutyCostPage from "./pages/dutyCost/DutyCostPage";
import InternsPage from "./pages/interns/InternsPage";
import InternCertVerifyPage from "./pages/interns/InternCertVerifyPage";
import OtBudgetPage from "./pages/otbudget/OtBudgetPage";
import HqReportPage from "./pages/hqReport/HqReportPage";
import EmployeeHistoryPage from "./pages/employeeHistory/EmployeeHistoryPage";

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#001D66" }}>
      <div style={{ color: "#fff", fontSize: 15, opacity: 0.7 }}>กำลังโหลด…</div>
    </div>
  );
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          {/* Public routes — no auth required */}
          <Route path="/checkin"     element={<CheckinPage />} />
          <Route path="/survey"      element={<SurveyPage />} />
          <Route path="/cert/verify" element={<CertVerifyPage />} />
          <Route path="/intern/cert/verify" element={<InternCertVerifyPage />} />
          {/* Protected routes */}
          <Route path="/" element={<RequireAuth><Home /></RequireAuth>} />
          <Route path="/eval" element={<RequireAuth><EvalPage /></RequireAuth>} />
          {/* ปิดการประเมินประจำปีในระบบชั่วคราว: ประเมินนอกระบบแล้ว HR กรอกคะแนนในเมนูประวัติพนักงาน (โค้ดเดิมอยู่ที่ pages/annualEval) */}
          <Route path="/annual-eval" element={<Navigate to="/" replace />} />
          <Route path="/recruit" element={<RequireAuth><RecruitPage /></RequireAuth>} />
          <Route path="/training" element={<RequireAuth><TrainingPage /></RequireAuth>} />
          <Route path="/transfer" element={<RequireAuth><TransferPage /></RequireAuth>} />
          <Route path="/exec" element={<RequireAuth><ExecPage /></RequireAuth>} />
          <Route path="/admin" element={<RequireAuth><AdminPage /></RequireAuth>} />
          <Route path="/admin/org" element={<RequireAuth><OrgPage /></RequireAuth>} />
          <Route path="/admin/backup" element={<RequireAuth><BackupPage /></RequireAuth>} />
          <Route path="/workflow" element={<RequireAuth><WorkflowPage /></RequireAuth>} />
          <Route path="/manpower" element={<RequireAuth><ManpowerPage /></RequireAuth>} />
          <Route path="/bar-management" element={<RequireAuth><BarManagementPage /></RequireAuth>} />
          <Route path="/ot-budget" element={<RequireAuth><OtBudgetPage /></RequireAuth>} />
          <Route path="/hq-report" element={<RequireAuth><HqReportPage /></RequireAuth>} />
          <Route path="/employee-history" element={<RequireAuth><EmployeeHistoryPage /></RequireAuth>} />
          {/* ลิงก์เดิมของ Workforce Timeline — ส่งต่อไปเมนูใหม่ เพื่อไม่ให้ลิงก์ที่บันทึกไว้เสีย */}
          <Route path="/workforce-timeline" element={<Navigate to="/bar-management" replace />} />
          <Route path="/duty-cost" element={<RequireAuth><DutyCostPage /></RequireAuth>} />
          <Route path="/order-out" element={<RequireAuth><OrderOutPage /></RequireAuth>} />
          <Route path="/interns" element={<RequireAuth><InternsPage /></RequireAuth>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
