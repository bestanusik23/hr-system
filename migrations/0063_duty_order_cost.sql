-- ค่าแรงออกหน่วย: เก็บเฉพาะยอดรวมต่อคำสั่ง ไม่เก็บเงินเดือนรายบุคคล (ไฟล์เงินเดือนอ่านในเบราว์เซอร์เท่านั้น)
CREATE TABLE IF NOT EXISTS duty_order_cost (
  order_id         INTEGER PRIMARY KEY,        -- duty_orders.id
  job_type         TEXT NOT NULL DEFAULT '',   -- 'ฉีดวัคซีน' | 'ตรวจสุขภาพ' | '' = เดาจากชื่อกิจกรรม
  recipients       INTEGER,                    -- จำนวนผู้รับบริการ (NULL = ไม่มีข้อมูล)
  recipient_source TEXT NOT NULL DEFAULT '',   -- 'ผู้มาตรวจจริง' | 'ตามแผน'
  quoted           REAL,                       -- มูลค่าตามใบเสนอราคา (NULL = ไม่มี เช่น ประกันสังคม)
  excluded         INTEGER NOT NULL DEFAULT 0, -- 1 = คำสั่งซ้ำ/ยกเลิก ไม่นำมานับ
  labor            REAL,                       -- ค่าแรงรวมของงาน (NULL = ยังไม่คำนวณ)
  is_estimate      INTEGER NOT NULL DEFAULT 0, -- 1 = ยังไม่มีไฟล์เงินเดือนของเดือนที่ออกหน่วย
  basis            TEXT NOT NULL DEFAULT '',   -- ลายนิ้วมือของวันที่+รายชื่อตอนคำนวณ ใช้เตือนเมื่อคำสั่งถูกแก้ภายหลัง
  updated_by       TEXT,
  updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
);
