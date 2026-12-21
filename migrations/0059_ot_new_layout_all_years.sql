-- หัวตาราง OT แบบใหม่ใช้กับทุกปี (HR 2026-12-21: "แทนตารางเดิมไปเลย ... เก็บยอดเดิม")
-- 1) หมวดใหม่ (0058) ใช้ทุกปี และเว้นลำดับเป็นช่วงละ 10 เพื่อแทรกช่องยอดรวมเดิมได้
UPDATE ot_categories SET start_year = NULL, sort_order = (sort_order + 40) * 10 - 500 WHERE id BETWEEN 17 AND 36;

-- 2) ย้ายยอดเดิมเข้าหมวดใหม่ที่ตรงกัน (หมวดใหม่ยังไม่มียอดของตัวเอง จึงไม่ชนกัน)
UPDATE ot_monthly SET category_id = 33 WHERE category_id = 5;
UPDATE ot_monthly SET category_id = 32 WHERE category_id = 6;
UPDATE ot_monthly SET category_id = 36 WHERE category_id = 7;
UPDATE ot_monthly SET category_id = 35 WHERE category_id = 8;
UPDATE ot_monthly SET category_id = 29 WHERE category_id = 9;
UPDATE ot_monthly SET category_id = 26 WHERE category_id = 10;
UPDATE ot_monthly SET category_id = 34 WHERE category_id = 11;
UPDATE ot_categories SET is_active = 0 WHERE id IN (5, 6, 7, 8, 9, 10, 11);

-- 3) RN / Na เดิมแยกหน่วยงานย้อนหลังไม่ได้: คงเป็นช่องยอดรวมใต้ฝ่ายบริการ แสดงเฉพาะปีที่มียอด (ถึง 2569)
UPDATE ot_categories SET name = 'พยาบาล (รวม)', group_name = 'ฝ่ายบริการ › ยอดรวมก่อนแยกหน่วยงาน',
  header_path = 'ฝ่ายบริการ|ยอดรวมก่อนแยกหน่วยงาน', sort_order = -415, unit_split = 0 WHERE id = 1;
UPDATE ot_categories SET name = 'PN/NA (รวม)', group_name = 'ฝ่ายบริการ › ยอดรวมก่อนแยกหน่วยงาน',
  header_path = 'ฝ่ายบริการ|ยอดรวมก่อนแยกหน่วยงาน', sort_order = -414, unit_split = 0 WHERE id = 2;

-- 4) SUPERVISOR อยู่ใต้หัว "อื่นๆ" (แทนที่ของ ภก. (PT) เดิม)
UPDATE ot_categories SET group_name = 'อื่นๆ', sort_order = 11 WHERE id = 4;
