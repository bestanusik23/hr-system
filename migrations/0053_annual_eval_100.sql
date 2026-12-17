-- ============================================================
--  แบบประเมินประจำปี FM-HR-01-28 เวอร์ชัน 100 คะแนน
--
--  ข้อความข้อประเมิน/เกณฑ์/คะแนนเต็ม ดึงจากไฟล์ต้นฉบับโดยตรง:
--  แบบประเมินผลการปฏิบัติงานประจำปี_FM-HR-01-28_100คะแนน.xlsx
--
--  * level_group เปลี่ยนจาก '1' / '2-3' / '4' เป็น '1-2' / '3' / '4'
--  * แบบประเมินเดิม (version 1) ไม่ถูกลบ แค่ปิดใช้งาน ใบประเมินที่อ้างถึงอยู่ใช้ต่อได้
--  * ต้องรันทั้งไฟล์ในครั้งเดียว (wrangler d1 execute --file)
-- ============================================================
PRAGMA defer_foreign_keys = ON;

-- 1) พักข้อมูลเดิม
CREATE TABLE annual_eval_bak_templates  AS SELECT * FROM annual_eval_templates;
CREATE TABLE annual_eval_bak_categories AS SELECT * FROM annual_eval_categories;
CREATE TABLE annual_eval_bak_items      AS SELECT * FROM annual_eval_items;
CREATE TABLE annual_eval_bak_scores     AS SELECT * FROM annual_eval_item_scores;

-- 2) ลบตารางจากลูกไปแม่ (SQLite แก้ CHECK ในตารางเดิมไม่ได้)
DROP TABLE annual_eval_item_scores;
DROP TABLE annual_eval_items;
DROP TABLE annual_eval_categories;
DROP TABLE annual_eval_templates;
DROP TABLE annual_eval_score_bands;

-- 3) สร้างตารางโครงใหม่
CREATE TABLE annual_eval_templates (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  level_group         TEXT NOT NULL CHECK (level_group IN ('1-2','3','4')),
  version             INTEGER NOT NULL DEFAULT 1,
  label               TEXT NOT NULL,
  workflow_steps_json TEXT NOT NULL,
  is_active           INTEGER NOT NULL DEFAULT 1,
  created_by          TEXT,
  created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX idx_annual_tmpl_active ON annual_eval_templates(level_group) WHERE is_active = 1;

CREATE TABLE annual_eval_categories (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  template_id      INTEGER NOT NULL REFERENCES annual_eval_templates(id) ON DELETE CASCADE,
  name             TEXT NOT NULL,
  weight_points    REAL NOT NULL,              -- คะแนนเต็มของหมวด (ทุกหมวดรวมกัน = 100)
  rater_roles_json TEXT NOT NULL,
  self_score       INTEGER NOT NULL DEFAULT 0, -- 1 = มีช่องคะแนน "ตนเอง" (ไม่นำมารวมคะแนน)
  sort_order       INTEGER NOT NULL
);
CREATE INDEX idx_annual_cat_tmpl ON annual_eval_categories(template_id);

CREATE TABLE annual_eval_items (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id   INTEGER NOT NULL REFERENCES annual_eval_categories(id) ON DELETE CASCADE,
  text          TEXT NOT NULL,
  min_score     INTEGER NOT NULL DEFAULT 1,
  max_score     INTEGER NOT NULL DEFAULT 5 CHECK (max_score > 0),
  allow_decimal INTEGER NOT NULL DEFAULT 0,
  -- ข้อที่คิดคะแนนจากสถิติอัตโนมัติ (leave = เฉลี่ยลาป่วย ลากิจ ลาพักผ่อน), NULL = ผู้ประเมินกรอกเอง
  stat_metric   TEXT CHECK (stat_metric IN ('warning','leave','late_minutes','training_count','hospital_activity','committee')),
  criteria_text TEXT,
  sort_order    INTEGER NOT NULL,
  CHECK (min_score BETWEEN 0 AND max_score),
  UNIQUE (id, max_score)
);
CREATE INDEX idx_annual_item_cat ON annual_eval_items(category_id);

-- max_score ต้องตรงกับของข้อนั้นเสมอ (บังคับด้วย FK คู่) จึงใช้ CHECK คะแนนตามคะแนนเต็มของแต่ละข้อได้
CREATE TABLE annual_eval_item_scores (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  annual_evaluation_id INTEGER NOT NULL REFERENCES annual_evaluations(id) ON DELETE CASCADE,
  item_id              INTEGER NOT NULL,
  rater_role           TEXT NOT NULL CHECK (rater_role IN ('self','head','deputy','quality_head','hr','director')),
  score                REAL,
  max_score            INTEGER NOT NULL DEFAULT 5,
  reason               TEXT,
  submitted_at         TEXT,
  created_by           TEXT,
  updated_by           TEXT,
  created_at           TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at           TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (score BETWEEN 0 AND max_score),
  UNIQUE (annual_evaluation_id, item_id, rater_role),
  FOREIGN KEY (item_id, max_score) REFERENCES annual_eval_items(id, max_score)
);
CREATE INDEX idx_annual_score_eval ON annual_eval_item_scores(annual_evaluation_id);

CREATE TABLE annual_eval_score_bands (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  metric      TEXT NOT NULL CHECK (metric IN (
                'sick_leave','personal_leave','vacation_leave','late_minutes',
                'training_count','hospital_activity','committee','warning'
              )),
  level_group TEXT CHECK (level_group IN ('1-2','3','4') OR level_group IS NULL), -- NULL = ทุกระดับ
  min_value   REAL,     -- NULL = ไม่จำกัดขั้นต่ำ
  max_value   REAL,     -- NULL = ไม่จำกัดขั้นสูง
  score       INTEGER NOT NULL CHECK (score BETWEEN 0 AND 5),
  sort_order  INTEGER NOT NULL
);
CREATE INDEX idx_annual_bands_metric ON annual_eval_score_bands(metric, level_group);

-- 4) คืนข้อมูลเดิม (id เดิมทุกแถว) และปิดใช้งานแบบประเมินเดิม
INSERT INTO annual_eval_templates (id, level_group, version, label, workflow_steps_json, is_active, created_by, created_at)
  SELECT id, CASE level_group WHEN '1' THEN '1-2' WHEN '2-3' THEN '3' ELSE level_group END,
         version, label, workflow_steps_json, 0, created_by, created_at
  FROM annual_eval_bak_templates;
INSERT INTO annual_eval_categories (id, template_id, name, weight_points, rater_roles_json, sort_order)
  SELECT id, template_id, name, weight_points, rater_roles_json, sort_order FROM annual_eval_bak_categories;
INSERT INTO annual_eval_items (id, category_id, text, min_score, sort_order)
  SELECT id, category_id, text, 0, sort_order FROM annual_eval_bak_items;
INSERT INTO annual_eval_item_scores (id, annual_evaluation_id, item_id, rater_role, score, reason, submitted_at,
                                     created_by, updated_by, created_at, updated_at)
  SELECT id, annual_evaluation_id, item_id, rater_role, score, reason, submitted_at,
         created_by, updated_by, created_at, updated_at FROM annual_eval_bak_scores;

DROP TABLE annual_eval_bak_scores;
DROP TABLE annual_eval_bak_items;
DROP TABLE annual_eval_bak_categories;
DROP TABLE annual_eval_bak_templates;

-- 5) แบบประเมินเวอร์ชัน 100 คะแนน
INSERT INTO annual_eval_templates (id, level_group, version, label, workflow_steps_json, is_active, created_by) VALUES
  (11, '1-2', 2, 'ระดับ 1 พนักงานปฏิบัติงาน / ระดับ 2 พนักงานวิชาชีพที่มีใบประกอบ', '["self", "head", "deputy", "quality", "hr", "summary"]', 1, 'FM-HR-01-28 (100 คะแนน)'),
  (12, '3', 2, 'ระดับ 3 หัวหน้าแผนก', '["self", "deputy", "quality", "hr", "summary"]', 1, 'FM-HR-01-28 (100 คะแนน)'),
  (13, '4', 2, 'ระดับ 4 รองผู้อำนวยการฝ่าย', '["self", "director", "hr", "summary"]', 1, 'FM-HR-01-28 (100 คะแนน)');

INSERT INTO annual_eval_categories (id, template_id, name, weight_points, rater_roles_json, self_score, sort_order) VALUES
  (1101, 11, 'ผลงานตามเป้าหมาย (KPI)', 40, '["head", "deputy"]', 1, 1),
  (1102, 11, 'การเรียนรู้งานและการพัฒนาตนเอง', 10, '["head", "deputy"]', 1, 2),
  (1103, 11, 'มนุษยสัมพันธ์และการสื่อสาร', 10, '["head", "deputy"]', 1, 3),
  (1104, 11, 'งานคุณภาพ', 20, '["quality_head"]', 0, 4),
  (1105, 11, 'กฎระเบียบและการมีส่วนร่วม', 20, '["hr"]', 0, 5),
  (1201, 12, 'ผลงานตามเป้าหมาย (KPI)', 40, '["deputy"]', 1, 1),
  (1202, 12, 'การบังคับบัญชาและการบริหารงาน', 30, '["deputy"]', 1, 2),
  (1203, 12, 'งานคุณภาพ', 20, '["quality_head"]', 0, 3),
  (1204, 12, 'กฎระเบียบและการมีส่วนร่วม', 10, '["hr"]', 0, 4),
  (1301, 13, 'ผลงานตามเป้าหมาย (KPI)', 50, '["director"]', 0, 1),
  (1302, 13, 'การบริหารงานฝ่ายด้านงานคุณภาพ', 40, '["director"]', 0, 2),
  (1303, 13, 'กฎระเบียบและการมีส่วนร่วม', 10, '["hr"]', 0, 3);

INSERT INTO annual_eval_items (category_id, text, min_score, max_score, allow_decimal, stat_metric, criteria_text, sort_order) VALUES
  (1101, 'การปฏิบัติงานเป็นไปตามขั้นตอนที่วางไว้', 1, 5, 0, NULL, NULL, 1),
  (1101, 'การปฏิบัติงานมีความถูกต้องและรวดเร็ว', 1, 5, 0, NULL, NULL, 2),
  (1101, 'การปฏิบัติตามคำสั่งของผู้บังคับบัญชา', 1, 5, 0, NULL, NULL, 3),
  (1101, 'ประสิทธิภาพการปฏิบัติงานภายใต้ตัวชี้วัดของพนักงาน', 1, 5, 0, NULL, NULL, 4),
  (1102, 'มีความสามารถในการปฏิบัติงานในหน้าที่และความเข้าใจในงานที่ทำ', 1, 5, 0, NULL, NULL, 1),
  (1102, 'มีความสนใจการเรียนรู้งานและการปฏิบัติงาน', 1, 5, 0, NULL, NULL, 2),
  (1102, 'มีความสามารถในการแก้ไขปัญหางานเฉพาะได้ดี', 1, 5, 0, NULL, NULL, 3),
  (1102, 'การปรับตัวยอมรับวิธีการปฏิบัติงานใหม่ๆ หรือเสนอความคิดใหม่เพื่อพัฒนาระบบของบริษัทฯ', 1, 5, 0, NULL, NULL, 4),
  (1103, 'การให้ความร่วมมือช่วยเหลือผู้ร่วมงาน ผู้บังคับบัญชา และบริษัท', 1, 5, 0, NULL, NULL, 1),
  (1103, 'มีภาพพจน์และทัศนคติที่ดีต่อที่ทำงาน ผู้บังคับบัญชา และผู้ร่วมงาน', 1, 5, 0, NULL, NULL, 2),
  (1103, 'มีความเคารพ นับถือและให้เกียรติผู้บังคับบัญชา และผู้ร่วมงาน', 1, 5, 0, NULL, NULL, 3),
  (1103, 'มีจิตใจเอื้อเฟื้อและห่วงใยผู้ร่วมงาน ผู้บังคับบัญชาและบริษัท', 1, 5, 0, NULL, NULL, 4),
  (1104, 'ข้อสอบงานคุณภาพ 30 ข้อ (เต็ม 15)', 0, 15, 1, NULL, NULL, 1),
  (1104, '5ส (เต็ม 5)', 0, 5, 1, NULL, NULL, 2),
  (1105, 'กฎระเบียบและวินัย (ใบเตือน 1 ใบ = 0)', 0, 5, 1, 'warning', 'มีใบเตือนตั้งแต่ 1 ใบ = 0 | ไม่มี = 5', 1),
  (1105, 'การลางาน (เฉลี่ยลาป่วย ลากิจ ลาพักผ่อน)', 0, 5, 1, 'leave', 'ลาป่วย: น้อยกว่า 6 วัน = 5 | 6 วัน = 4 | 7-12 วัน = 3 | 13-18 วัน = 2 | 19-24 วัน = 1 | มากกว่า 24 วัน = 0
ลากิจ: ไม่ลา = 5 | 1 วัน = 3 | 2 วัน = 2 | 3 วันขึ้นไป = 0
ลาพักผ่อน: ไม่ลา = 5 | 1 วัน = 4 | 2 วัน = 3 | 3 วัน = 2 | 4-5 วัน = 1 | 6 วันขึ้นไป = 0', 2),
  (1105, 'ความตรงต่อเวลา', 0, 5, 1, 'late_minutes', 'ไม่เกิน 30 นาที = 5 | 31-40 = 4 | 41-50 = 3 | 51-60 = 2 | 61-70 = 1 | มากกว่า 70 นาที = 0', 3),
  (1105, 'การอบรมประจำปี', 0, 5, 1, 'training_count', 'มากกว่า 8 หลักสูตร = 5 | 8 = 4 | 7 = 3 | 6 = 2 | น้อยกว่า 6 = 1', 4),
  (1105, 'การมีส่วนร่วมกิจกรรมของโรงพยาบาล', 0, 5, 1, 'hospital_activity', 'อย่างน้อย 1 กิจกรรมต่อปี = 5 | ไม่เข้าร่วม = 0 (เช่น ซ้อมอพยพหนีไฟ อบรมประจำปี)', 5),
  (1105, 'เป็นกรรมการที่ประกาศแต่งตั้ง (งานนอกเหนือหน้าที่หลัก)', 0, 5, 1, 'committee', 'เป็นกรรมการที่ประกาศแต่งตั้งอย่างน้อย 1 คณะ = 5 | ไม่ได้เป็น = 0', 6),
  (1201, 'การปฏิบัติงานเป็นไปตามขั้นตอนที่วางไว้', 1, 5, 0, NULL, NULL, 1),
  (1201, 'การปฏิบัติงานมีความถูกต้องและรวดเร็ว', 1, 5, 0, NULL, NULL, 2),
  (1201, 'สามารถมอบหมายให้พนักงานภายในแผนกปฏิบัติงานบรรลุตามเป้าหมาย KPI', 1, 5, 0, NULL, NULL, 3),
  (1201, 'ประสิทธิภาพการปฏิบัติงานภายใต้ตัวชี้วัดของหัวหน้างาน', 1, 5, 0, NULL, NULL, 4),
  (1202, 'สามารถพัฒนาบุคลากรภายในแผนกได้มีประสิทธิภาพ', 1, 5, 0, NULL, NULL, 1),
  (1202, 'สามารถแก้ปัญหาในการปฏิบัติงานได้ และมีหลักเกณฑ์ที่ถูกต้อง', 1, 5, 0, NULL, NULL, 2),
  (1202, 'สามารถบริหารอัตรากำลังคนภายในแผนกได้มีประสิทธิภาพ', 1, 5, 0, NULL, NULL, 3),
  (1202, 'สามารถบริหารบุคลากรภายในแผนกให้อยู่ภายใต้กฎระเบียบของบริษัทฯ ได้เป็นอย่างดี', 1, 5, 0, NULL, NULL, 4),
  (1202, 'สามารถตอบข้อซักถามผู้บังคับบัญชาและผู้ใต้บังคับบัญชาได้ด้วยดี', 1, 5, 0, NULL, NULL, 5),
  (1203, 'KPI (เต็ม 5)', 0, 5, 1, NULL, NULL, 1),
  (1203, 'งานคุณภาพและความเสี่ยง (เต็ม 5)', 0, 5, 1, NULL, NULL, 2),
  (1203, '5ส (เต็ม 5)', 0, 5, 1, NULL, NULL, 3),
  (1203, 'ข้อสอบ 30 ข้อ (เต็ม 5)', 0, 5, 1, NULL, NULL, 4),
  (1204, 'กฎระเบียบและวินัย (ใบเตือน 1 ใบ = 0)', 0, 5, 1, 'warning', 'มีใบเตือนตั้งแต่ 1 ใบ = 0 | ไม่มี = 5', 1),
  (1204, 'การลางาน (เฉลี่ยลาป่วย ลากิจ ลาพักผ่อน)', 0, 5, 1, 'leave', 'ลาป่วย: น้อยกว่า 6 วัน = 5 | 6 วัน = 4 | 7-12 วัน = 3 | 13-18 วัน = 2 | 19-24 วัน = 1 | มากกว่า 24 วัน = 0
ลากิจ: ไม่ลา = 5 | 1 วัน = 3 | 2 วัน = 2 | 3 วันขึ้นไป = 0
ลาพักผ่อน: ไม่ลา = 5 | 1 วัน = 4 | 2 วัน = 3 | 3 วัน = 2 | 4-5 วัน = 1 | 6 วันขึ้นไป = 0', 2),
  (1204, 'ความตรงต่อเวลา', 0, 5, 1, 'late_minutes', 'ไม่เกิน 30 นาที = 5 | 31-40 = 4 | 41-50 = 3 | 51-60 = 2 | 61-70 = 1 | มากกว่า 70 นาที = 0', 3),
  (1204, 'การอบรมประจำปี', 0, 5, 1, 'training_count', 'มากกว่า 8 หลักสูตร = 5 | 8 = 4 | 7 = 3 | 6 = 2 | น้อยกว่า 6 = 1', 4),
  (1204, 'การมีส่วนร่วมกิจกรรมของโรงพยาบาล', 0, 5, 1, 'hospital_activity', 'อย่างน้อย 1 กิจกรรมต่อปี = 5 | ไม่เข้าร่วม = 0 (เช่น ซ้อมอพยพหนีไฟ อบรมประจำปี)', 5),
  (1301, 'บริหารงานของฝ่ายได้อย่างถูกต้องและรวดเร็ว ตามที่ได้รับมอบหมายจากฝ่ายบริหาร', 1, 5, 0, NULL, NULL, 1),
  (1301, 'สามารถบริหารบุคลากรภายในฝ่ายให้อยู่ภายใต้กฎระเบียบของบริษัทฯ ได้เป็นอย่างดี', 1, 5, 0, NULL, NULL, 2),
  (1301, 'สามารถมอบหมายแผนกต่างๆ ภายในฝ่ายให้ปฏิบัติงานบรรลุตามเป้าหมาย KPI', 1, 5, 0, NULL, NULL, 3),
  (1301, 'สามารถแก้ปัญหาในการปฏิบัติงานได้ และมีหลักเกณฑ์ที่ถูกต้อง', 1, 5, 0, NULL, NULL, 4),
  (1301, 'ประสิทธิภาพการปฏิบัติงานภายใต้ตัวชี้วัดของรองผู้อำนวยการฝ่าย', 1, 5, 0, NULL, NULL, 5),
  (1302, 'สามารถพัฒนาบุคลากรภายในแผนกได้มีประสิทธิภาพ', 1, 5, 0, NULL, NULL, 1),
  (1302, 'สามารถบริหารอัตรากำลังคนภายในแผนกได้มีประสิทธิภาพ', 1, 5, 0, NULL, NULL, 2),
  (1302, 'สามารถสร้างแรงจูงใจพนักงานภายในฝ่ายให้ปฏิบัติตามนโยบายของบริษัทฯ ได้เป็นอย่างดี', 1, 5, 0, NULL, NULL, 3),
  (1303, 'กฎระเบียบและวินัย (ใบเตือน 1 ใบ = 0)', 0, 5, 1, 'warning', 'มีใบเตือนตั้งแต่ 1 ใบ = 0 | ไม่มี = 5', 1),
  (1303, 'การมีส่วนร่วมกิจกรรมของโรงพยาบาล', 0, 5, 1, 'hospital_activity', 'อย่างน้อย 1 กิจกรรมต่อปี = 5 | ไม่เข้าร่วม = 0 (เช่น ซ้อมอพยพหนีไฟ อบรมประจำปี)', 2),
  (1303, 'เป็นวิทยากรอบรม หรือคิดค้นหลักสูตรอบรมพนักงาน', 0, 5, 0, NULL, NULL, 3);

-- 6) เกณฑ์แปลงสถิติเป็นคะแนน ใช้ชุดเดียวทุกระดับ (ขอบเขตทศนิยมตรงตามสูตรในไฟล์ เช่น ลาป่วย 12.5 วัน = 2)
INSERT INTO annual_eval_score_bands (metric, level_group, min_value, max_value, score, sort_order) VALUES
  ('sick_leave', NULL, NULL, 5.999, 5, 1),
  ('sick_leave', NULL, 6, 6.999, 4, 2),
  ('sick_leave', NULL, 7, 12, 3, 3),
  ('sick_leave', NULL, 12.001, 18, 2, 4),
  ('sick_leave', NULL, 18.001, 24, 1, 5),
  ('sick_leave', NULL, 24.001, NULL, 0, 6),
  ('personal_leave', NULL, NULL, 0.999, 5, 1),
  ('personal_leave', NULL, 1, 1.999, 3, 2),
  ('personal_leave', NULL, 2, 2.999, 2, 3),
  ('personal_leave', NULL, 3, NULL, 0, 4),
  ('vacation_leave', NULL, NULL, 0.999, 5, 1),
  ('vacation_leave', NULL, 1, 1.999, 4, 2),
  ('vacation_leave', NULL, 2, 2.999, 3, 3),
  ('vacation_leave', NULL, 3, 3.999, 2, 4),
  ('vacation_leave', NULL, 4, 5, 1, 5),
  ('vacation_leave', NULL, 5.001, NULL, 0, 6),
  ('late_minutes', NULL, NULL, 30, 5, 1),
  ('late_minutes', NULL, 30.001, 40, 4, 2),
  ('late_minutes', NULL, 40.001, 50, 3, 3),
  ('late_minutes', NULL, 50.001, 60, 2, 4),
  ('late_minutes', NULL, 60.001, 70, 1, 5),
  ('late_minutes', NULL, 70.001, NULL, 0, 6),
  ('training_count', NULL, 8.001, NULL, 5, 1),
  ('training_count', NULL, 8, 8, 4, 2),
  ('training_count', NULL, 7, 7.999, 3, 3),
  ('training_count', NULL, 6, 6.999, 2, 4),
  ('training_count', NULL, NULL, 5.999, 1, 5),
  ('hospital_activity', NULL, 1, NULL, 5, 1),
  ('hospital_activity', NULL, NULL, 0.999, 0, 2),
  ('committee', NULL, 1, NULL, 5, 1),
  ('committee', NULL, NULL, 0.999, 0, 2),
  ('warning', NULL, 1, NULL, 0, 1),
  ('warning', NULL, NULL, 0.999, 5, 2);
