-- เบี้ยเลี้ยงต่างอำเภอ: NULL = ดูจากสถานที่ในหนังสือคำสั่ง, 1 = ต่างอำเภอ, 0 = ใน อ.เมืองเชียงราย (HR กำหนดเอง)
ALTER TABLE duty_order_cost ADD COLUMN out_district INTEGER;
