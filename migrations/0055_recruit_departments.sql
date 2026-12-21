-- ผู้สมัครงานที่ HR ส่งต่อให้แผนก: หัวหน้าแผนกเห็นเฉพาะผู้สมัครที่ส่งมาให้แผนกตัวเอง
-- row_idx = แถวใน Google Sheet ใบสมัคร (เหมือน recruit_appointments) ผู้สมัคร 1 คนส่งได้หลายแผนก
CREATE TABLE IF NOT EXISTS recruit_departments (
  row_idx       INTEGER NOT NULL,
  department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  assigned_by   TEXT    NOT NULL DEFAULT '',
  assigned_at   TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
  PRIMARY KEY (row_idx, department_id)
);
CREATE INDEX IF NOT EXISTS idx_recruit_departments_dept ON recruit_departments(department_id);
