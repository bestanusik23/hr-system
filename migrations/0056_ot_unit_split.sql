-- OT ฝ่ายการพยาบาล: แยกงบ/จ่ายจริงของหมวด RN และ Na (PN/NA) ตามหน่วยงาน IPD / OPD / ER / CHECK UP
-- ยอดของหมวดหลัก (ot_monthly) ยังเป็นยอดรวม: ถ้าเดือนไหนกรอกแยกหน่วยงาน ระบบตั้งยอดรวม = ผลรวมของหน่วยงาน
-- เดือนเก่าที่ไม่มียอดแยก ยังใช้ยอดรวมเดิม
ALTER TABLE ot_categories ADD COLUMN unit_split INTEGER NOT NULL DEFAULT 0;

-- id 1 = RN, id 2 = Na (กลุ่ม RN + Na) ตามข้อมูลจริงใน D1
UPDATE ot_categories SET unit_split = 1 WHERE id IN (1, 2);

CREATE TABLE IF NOT EXISTS ot_monthly_unit (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  year_month    TEXT    NOT NULL,
  category_id   INTEGER NOT NULL REFERENCES ot_categories(id),
  unit          TEXT    NOT NULL CHECK (unit IN ('IPD','OPD','ER','CHECKUP')),
  budget_amount INTEGER NOT NULL DEFAULT 0,
  actual_amount INTEGER NOT NULL DEFAULT 0,
  updated_by    TEXT,
  updated_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (year_month, category_id, unit)
);
