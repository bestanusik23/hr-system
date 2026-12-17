-- คะแนนประเมินประจำปีที่ HR กรอกจากใบประเมิน FM-HR-01-28 (ประเมินนอกระบบ)
-- scores_json เก็บชื่อด้านและคะแนนเต็ม ณ วันที่กรอก เพื่อให้ประวัติไม่เปลี่ยนตามแบบฟอร์มรุ่นใหม่
CREATE TABLE IF NOT EXISTS employee_eval_scores (
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  year_be     INTEGER NOT NULL,
  level_group TEXT NOT NULL CHECK (level_group IN ('1-2','3','4')),
  scores_json TEXT NOT NULL,
  total       REAL NOT NULL CHECK (total BETWEEN 0 AND 100),
  grade       TEXT NOT NULL,
  updated_by  TEXT,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (employee_id, year_be)
);
CREATE INDEX IF NOT EXISTS idx_emp_eval_year ON employee_eval_scores(year_be);
