-- ประวัติพนักงาน: ข้อมูลที่ระบบอื่นยังไม่มีที่เก็บ
-- (ชั่วโมงอบรมและคะแนนประเมินอ่านจากระบบอบรม/ระบบประเมินโดยตรง ไม่เก็บซ้ำที่นี่)

-- นาทีที่มาสายต่อเดือน: ไม่มีแถว = ยังไม่บันทึก, minutes = 0 คือบันทึกแล้วว่าไม่สาย
CREATE TABLE IF NOT EXISTS employee_late_monthly (
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  year_be     INTEGER NOT NULL,
  month       INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
  minutes     INTEGER NOT NULL CHECK (minutes >= 0),
  updated_by  TEXT,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (employee_id, year_be, month)
);
CREATE INDEX IF NOT EXISTS idx_emp_late_period ON employee_late_monthly(year_be, month);

CREATE TABLE IF NOT EXISTS employee_committees (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  year_be     INTEGER NOT NULL,
  committee   TEXT NOT NULL,
  role        TEXT,
  created_by  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_emp_committee ON employee_committees(employee_id, year_be);

CREATE TABLE IF NOT EXISTS employee_warnings (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  warn_date   TEXT NOT NULL,
  level       TEXT NOT NULL,
  reason      TEXT NOT NULL,
  created_by  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_emp_warning ON employee_warnings(employee_id, warn_date);

-- คะแนนทักษะรายปีที่ HR กรอกเอง (เต็ม 5) ใช้วาดเรดาร์เมื่อยังไม่มีผลประเมินประจำปีในระบบ
CREATE TABLE IF NOT EXISTS employee_skill_scores (
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  year_be     INTEGER NOT NULL,
  skill       TEXT NOT NULL,
  score       REAL NOT NULL CHECK (score BETWEEN 0 AND 5),
  sort_order  INTEGER NOT NULL DEFAULT 0,
  updated_by  TEXT,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (employee_id, year_be, skill)
);
