import type { Env } from "../../lib/types";
import { getTokenFromCookie, getSessionUser } from "../../lib/auth";

// POST /api/recruit/departments — HR ส่งต่อผู้สมัครให้แผนก (แทนที่รายการแผนกเดิมของแถวนั้นทั้งหมด)
// body: { row_idx, department_ids: number[], applicant_name? }
// หัวหน้าแผนกที่ถูกเพิ่มใหม่จะได้รับแจ้งเตือน
export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  const user = await getSessionUser(ctx.env.HR_DB, getTokenFromCookie(ctx.request));
  if (!user) return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  if (!["hr", "deputyHR", "admin"].includes(user.role))
    return Response.json({ ok: false, error: "Forbidden" }, { status: 403 });

  const body = await ctx.request.json().catch(() => null) as
    { row_idx?: number; department_ids?: unknown; applicant_name?: string } | null;
  const row = body?.row_idx;
  if (!Number.isInteger(row) || (row as number) < 2) return Response.json({ ok: false, error: "Missing row_idx" }, { status: 400 });
  if (!Array.isArray(body?.department_ids) || !body.department_ids.every(Number.isInteger))
    return Response.json({ ok: false, error: "department_ids ไม่ถูกต้อง" }, { status: 400 });
  const ids = [...new Set(body.department_ids as number[])];

  const db = ctx.env.HR_DB;
  if (ids.length) {
    const found = await db.prepare(`SELECT COUNT(*) AS n FROM departments WHERE id IN (${ids.map(() => "?").join(",")})`)
      .bind(...ids).first<{ n: number }>();
    if ((found?.n ?? 0) !== ids.length) return Response.json({ ok: false, error: "ไม่พบแผนกที่เลือก" }, { status: 400 });
  }

  const before = new Set(((await db.prepare("SELECT department_id FROM recruit_departments WHERE row_idx = ?")
    .bind(row).all<{ department_id: number }>()).results ?? []).map(r => r.department_id));
  const added = ids.filter(id => !before.has(id));
  const actor = user.full_name ?? user.username ?? "";

  await db.batch([
    db.prepare("DELETE FROM recruit_departments WHERE row_idx = ?").bind(row),
    ...ids.map(id => db.prepare("INSERT INTO recruit_departments (row_idx, department_id, assigned_by) VALUES (?,?,?)").bind(row, id, actor)),
  ]);

  if (added.length) {
    const heads = (await db.prepare(
      `SELECT id FROM users WHERE is_active = 1 AND scope_department_id IN (${added.map(() => "?").join(",")})
         AND (role = 'head' OR role_2 = 'head' OR role_3 = 'head')`
    ).bind(...added).all<{ id: number }>()).results ?? [];
    const who = String(body?.applicant_name ?? "").trim() || `แถว ${row}`;
    if (heads.length) {
      await db.batch(heads.map(h => db.prepare(
        `INSERT INTO notifications (target_user_id, icon, text, kind, link, created_at)
         VALUES (?, '📋', ?, 'recruit', '/recruit', datetime('now','localtime'))`
      ).bind(h.id, `HR ส่งผู้สมัคร ${who} ให้แผนกของคุณพิจารณา`))).catch(() => { /* non-fatal */ });
    }
  }

  return Response.json({ ok: true, department_ids: ids });
};
