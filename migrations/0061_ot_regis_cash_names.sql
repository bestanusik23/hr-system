-- ชื่อย่อตามที่ HR ใช้ (2026-12-21): ต้อนรับและลงทะเบียน → REGIS, การเงินส่วนหน้า → CASH
UPDATE ot_categories SET name = 'REGIS', group_name = 'ฝ่ายพัฒนาองค์กร › REGIS', header_path = 'ฝ่ายพัฒนาองค์กร|REGIS' WHERE id = 35;
UPDATE ot_categories SET name = 'CASH',  group_name = 'ฝ่ายการเงิน › CASH',      header_path = 'ฝ่ายการเงิน|CASH'      WHERE id = 36;
