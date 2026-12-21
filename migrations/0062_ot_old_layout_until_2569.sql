-- ปี 2569 และก่อนหน้า กลับไปใช้หัวตาราง/รายงานแบบเดิม (HR 2026-12-21: "ปี 2569 ให้ใช้ report เดิมไปก่อน")
-- หัวใหม่ (แยกหน่วยงาน/ตำแหน่ง) ใช้ตั้งแต่ปี 2570 — ยอด 2570 ที่กรอกแล้วอยู่ในหมวดใหม่ ไม่ย้าย
-- ย้อน 0059 เฉพาะยอดก่อนปี 2570 (หมวดเดิม 5–11 ไม่มียอดค้าง จึงไม่ชนกัน)
UPDATE ot_monthly SET category_id = 5  WHERE category_id = 33 AND year_month < '2570';
UPDATE ot_monthly SET category_id = 6  WHERE category_id = 32 AND year_month < '2570';
UPDATE ot_monthly SET category_id = 7  WHERE category_id = 36 AND year_month < '2570';
UPDATE ot_monthly SET category_id = 8  WHERE category_id = 35 AND year_month < '2570';
UPDATE ot_monthly SET category_id = 9  WHERE category_id = 29 AND year_month < '2570';
UPDATE ot_monthly SET category_id = 10 WHERE category_id = 26 AND year_month < '2570';
UPDATE ot_monthly SET category_id = 11 WHERE category_id = 34 AND year_month < '2570';
UPDATE ot_categories SET is_active = 1 WHERE id IN (5, 6, 7, 8, 9, 10, 11);

-- หมวดใหม่ใช้ตั้งแต่ปี 2570
UPDATE ot_categories SET start_year = 2570 WHERE id BETWEEN 17 AND 36;

-- RN / Na กลับเป็นชื่อและหัวเดิม (ใช้ถึง 2569)
UPDATE ot_categories SET name = 'RN', group_name = 'RN + Na', header_path = NULL, sort_order = 1 WHERE id = 1;
UPDATE ot_categories SET name = 'Na', group_name = 'RN + Na', header_path = NULL, sort_order = 2 WHERE id = 2;
