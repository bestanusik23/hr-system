-- หมวด OT มีปีงบสุดท้ายที่ใช้ (end_year, พ.ศ.): ปีหลังจากนั้นไม่แสดงในรายงาน/ฟอร์มกรอก แต่ปีเก่ายังเห็นข้อมูลครบ
-- NULL = ใช้ต่อไปไม่มีกำหนด
ALTER TABLE ot_categories ADD COLUMN end_year INTEGER;

-- id 14 = ผ่าตัดกระเพาะ (กลุ่มอื่นๆ): ยกเลิกตั้งแต่ปีงบ 2570
UPDATE ot_categories SET end_year = 2569 WHERE id = 14;
