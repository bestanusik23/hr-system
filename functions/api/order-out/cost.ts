import type { Env } from "../../lib/types";
import { getTokenFromCookie, getSessionUser, type SessionUser } from "../../lib/auth";

// ค่าแรงออกหน่วย: เฉพาะผู้ดูแลระบบ เงินเดือนรายบุคคลไม่ถูกส่งมาที่เซิร์ฟเวอร์ รับเฉพาะยอดรวมต่อคำสั่ง
const ROLES = ["admin"];
const JOB_TYPES = ["", "ฉีดวัคซีน", "ตรวจสุขภาพ"];
const SOURCES = ["", "ผู้มาตรวจจริง", "ตามแผน"];

const fail = (error: string, status = 400) => Response.json({ ok: false, error }, { status });
const dbFail = (e: unknown) => {
  const msg = e instanceof Error ? e.message : String(e);
  return fail(msg.includes("no such table") ? "ยังไม่ได้รัน migration 0063_duty_order_cost.sql" : msg.includes("out_district") ? "ยังไม่ได้รัน migration 0064_duty_out_district.sql" : msg, 500);
};
async function auth(env: Env, request: Request): Promise<SessionUser | Response> {
  const user = await getSessionUser(env.HR_DB, getTokenFromCookie(request));
  if (!user) return fail("Unauthorized", 401);
  return ROLES.includes(user.role) ? user : fail("Forbidden", 403);
}

// GET /api/order-out/cost — คำสั่งที่มีวันปฏิบัติงานทั้งหมด พร้อมยอดที่บันทึกไว้
export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  const user = await auth(ctx.env, ctx.request);
  if (user instanceof Response) return user;
  try {
    const rows = await ctx.env.HR_DB.prepare(`
      SELECT o.id, o.order_no, o.activity, o.place_name, o.address, o.event_date, o.staff_json,
             COALESCE(c.job_type,'') AS job_type, c.recipients, COALESCE(c.recipient_source,'') AS recipient_source,
             c.quoted, COALESCE(c.excluded,0) AS excluded, c.out_district, c.labor, COALESCE(c.is_estimate,0) AS is_estimate,
             COALESCE(c.basis,'') AS basis, c.updated_at
      FROM duty_orders o LEFT JOIN duty_order_cost c ON c.order_id = o.id
      WHERE o.event_date IS NOT NULL AND o.event_date <> ''
      ORDER BY o.event_date, o.order_no, o.id`).all();
    return Response.json({ ok: true, orders: rows.results ?? [] });
  } catch (e) { return dbFail(e); }
};

interface Labor { order_id?: number; labor?: number; is_estimate?: boolean; basis?: string }
interface Info { order_id?: number; job_type?: string; recipients?: number | null; recipient_source?: string; quoted?: number | null; out_district?: number | null; excluded?: boolean }

const isId = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0;
const isAmount = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

// PUT /api/order-out/cost  { labor: Labor[] } หรือ { info: Info[] }
export const onRequestPut: PagesFunction<Env> = async (ctx) => {
  const user = await auth(ctx.env, ctx.request);
  if (user instanceof Response) return user;
  const body = await ctx.request.json().catch(() => null) as { labor?: Labor[]; info?: Info[] } | null;
  const labor = Array.isArray(body?.labor) ? body.labor : [];
  const info = Array.isArray(body?.info) ? body.info : [];
  if (!labor.length && !info.length) return fail("ไม่มีข้อมูลที่จะบันทึก");
  if (labor.length + info.length > 500) return fail("บันทึกได้ครั้งละไม่เกิน 500 รายการ");

  const db = ctx.env.HR_DB;
  const stmts: D1PreparedStatement[] = [];
  for (const r of labor) {
    if (!isId(r.order_id) || !isAmount(r.labor)) return fail("ข้อมูลค่าแรงไม่ถูกต้อง");
    stmts.push(db.prepare(`
      INSERT INTO duty_order_cost (order_id, labor, is_estimate, basis, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(order_id) DO UPDATE SET labor = excluded.labor, is_estimate = excluded.is_estimate, basis = excluded.basis,
        updated_by = excluded.updated_by, updated_at = excluded.updated_at
    `).bind(r.order_id, r.labor, r.is_estimate ? 1 : 0, String(r.basis ?? "").slice(0, 40), user.full_name));
  }
  for (const r of info) {
    const rec = r.recipients ?? null, quoted = r.quoted ?? null, out = r.out_district ?? null;
    if (!isId(r.order_id) || !JOB_TYPES.includes(r.job_type ?? "") || !SOURCES.includes(r.recipient_source ?? "")
      || (rec !== null && !(Number.isInteger(rec) && rec > 0)) || (quoted !== null && !isAmount(quoted)) || ![null, 0, 1].includes(out)) return fail("ข้อมูลงานไม่ถูกต้อง");
    // "excluded" เป็นทั้งชื่อคอลัมน์และชื่อแถวใหม่ของ UPSERT จึงต้องเขียน excluded.excluded
    stmts.push(db.prepare(`
      INSERT INTO duty_order_cost (order_id, job_type, recipients, recipient_source, quoted, out_district, excluded, updated_by, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(order_id) DO UPDATE SET job_type = excluded.job_type, recipients = excluded.recipients,
        recipient_source = excluded.recipient_source, quoted = excluded.quoted, out_district = excluded.out_district, excluded = excluded.excluded,
        updated_by = excluded.updated_by, updated_at = excluded.updated_at
    `).bind(r.order_id, r.job_type ?? "", rec, rec === null ? "" : (r.recipient_source || "ตามแผน"), quoted, out, r.excluded ? 1 : 0, user.full_name));
  }
  stmts.push(db.prepare(
    "INSERT INTO activity_log (user_id, actor_name, module, action, entity_type, detail) VALUES (?,?,'order_out','duty_cost_save','duty_order',?)"
  ).bind(user.id, user.full_name, `ค่าแรง ${labor.length} งาน, ข้อมูลงาน ${info.length} งาน`));
  try {
    await db.batch(stmts);
    return Response.json({ ok: true });
  } catch (e) { return dbFail(e); }
};
