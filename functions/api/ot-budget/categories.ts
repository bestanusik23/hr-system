import type { Env } from "../../lib/types";
import { getTokenFromCookie, getSessionUser } from "../../lib/auth";
import { canAccessOtBudget } from "../../lib/otBudgetAccess";

// GET    /api/ot-budget/categories       → รายการหมวด OT ทั้งหมด (ทุก role ที่เห็นเมนูนี้)
// POST   /api/ot-budget/categories       → เพิ่มหมวดใหม่ (hr/admin/deputyHR)
// PATCH  /api/ot-budget/categories       → แก้ชื่อ/กลุ่ม/ลำดับ/is_active (hr/admin/deputyHR)
// DELETE /api/ot-budget/categories?id=1  → ปิดใช้งานหมวด (soft delete — ไม่ลบข้อมูลย้อนหลัง)

interface CategoryRow {
  id: number; group_name: string; name: string; sort_order: number; is_active: number; unit_split: number; end_year: number | null; start_year: number | null; header_path: string | null;
}

const canManage = (role: string) => ["hr", "admin", "deputyHR"].includes(role);

export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  const user = await getSessionUser(ctx.env.HR_DB, getTokenFromCookie(ctx.request));
  if (!user) return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  if (!canAccessOtBudget(user.role)) return Response.json({ ok: false, error: "Forbidden" }, { status: 403 });

  // ?year=2570 → เฉพาะหมวดที่ใช้ในปีนั้น (start_year <= year <= end_year); ไม่ส่ง year = ทุกหมวดที่เปิดใช้ (หน้าตั้งค่า)
  const year = Number(new URL(ctx.request.url).searchParams.get("year"));
  const cols = `SELECT id, group_name, name, sort_order, is_active, unit_split, end_year, start_year, header_path
                FROM ot_categories WHERE is_active = 1`;
  const rows = Number.isInteger(year) && year > 0
    ? await ctx.env.HR_DB.prepare(
        `${cols} AND (start_year IS NULL OR start_year <= ?) AND (end_year IS NULL OR end_year >= ?) ORDER BY sort_order`
      ).bind(year, year).all<CategoryRow>()
    : await ctx.env.HR_DB.prepare(`${cols} ORDER BY sort_order`).all<CategoryRow>();
  return Response.json({ ok: true, categories: rows.results ?? [] });
};

export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  const user = await getSessionUser(ctx.env.HR_DB, getTokenFromCookie(ctx.request));
  if (!user) return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  if (!canManage(user.role)) return Response.json({ ok: false, error: "Forbidden" }, { status: 403 });

  const body = await ctx.request.json().catch(() => ({})) as { group_name?: string; name?: string; sort_order?: number };
  const groupName = (body.group_name ?? "").trim();
  const name = (body.name ?? "").trim();
  if (!groupName || !name) return Response.json({ ok: false, error: "ระบุกลุ่มและชื่อหมวด" }, { status: 400 });

  const sortOrder = Number.isFinite(body.sort_order) ? Number(body.sort_order) : 0;
  const result = await ctx.env.HR_DB.prepare(
    "INSERT INTO ot_categories (group_name, name, sort_order) VALUES (?,?,?)"
  ).bind(groupName, name, sortOrder).run();

  try {
    await ctx.env.HR_DB.prepare(
      "INSERT INTO activity_log (user_id,actor_name,module,action,entity_type,entity_id) VALUES (?,?,'ot-budget','create_category','ot_category',?)"
    ).bind(user.id, user.full_name, result.meta.last_row_id).run();
  } catch { /* ignore */ }

  return Response.json({ ok: true, id: result.meta.last_row_id });
};

export const onRequestPatch: PagesFunction<Env> = async (ctx) => {
  const user = await getSessionUser(ctx.env.HR_DB, getTokenFromCookie(ctx.request));
  if (!user) return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  if (!canManage(user.role)) return Response.json({ ok: false, error: "Forbidden" }, { status: 403 });

  const body = await ctx.request.json().catch(() => ({})) as {
    id?: number; group_name?: string; name?: string; sort_order?: number; is_active?: number;
    end_year?: number | null;   // null = ใช้ต่อไม่มีกำหนด
  };
  const id = Number(body.id);
  if (!Number.isFinite(id)) return Response.json({ ok: false, error: "ระบุ id" }, { status: 400 });

  const existing = await ctx.env.HR_DB.prepare("SELECT id FROM ot_categories WHERE id = ?").bind(id).first();
  if (!existing) return Response.json({ ok: false, error: "ไม่พบหมวดนี้" }, { status: 404 });

  const groupName = typeof body.group_name === "string" ? body.group_name.trim() : undefined;
  const name = typeof body.name === "string" ? body.name.trim() : undefined;
  const sortOrder = Number.isFinite(body.sort_order) ? Number(body.sort_order) : undefined;
  const isActive = body.is_active === 0 || body.is_active === 1 ? body.is_active : undefined;
  if (body.end_year !== undefined && body.end_year !== null
      && !(Number.isInteger(body.end_year) && body.end_year >= 2500 && body.end_year <= 2700))
    return Response.json({ ok: false, error: "ปีสุดท้ายต้องเป็นปี พ.ศ." }, { status: 400 });

  await ctx.env.HR_DB.prepare(`
    UPDATE ot_categories SET
      group_name = COALESCE(?, group_name),
      name       = COALESCE(?, name),
      sort_order = COALESCE(?, sort_order),
      is_active  = COALESCE(?, is_active)
    WHERE id = ?
  `).bind(groupName ?? null, name ?? null, sortOrder ?? null, isActive ?? null, id).run();
  if (body.end_year !== undefined)
    await ctx.env.HR_DB.prepare("UPDATE ot_categories SET end_year = ? WHERE id = ?").bind(body.end_year, id).run();

  return Response.json({ ok: true });
};

export const onRequestDelete: PagesFunction<Env> = async (ctx) => {
  const user = await getSessionUser(ctx.env.HR_DB, getTokenFromCookie(ctx.request));
  if (!user) return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  if (!canManage(user.role)) return Response.json({ ok: false, error: "Forbidden" }, { status: 403 });

  const url = new URL(ctx.request.url);
  const id = Number(url.searchParams.get("id"));
  if (!Number.isFinite(id)) return Response.json({ ok: false, error: "ระบุ id" }, { status: 400 });

  // Soft delete — keeps ot_monthly history intact for months already entered.
  await ctx.env.HR_DB.prepare("UPDATE ot_categories SET is_active = 0 WHERE id = ?").bind(id).run();
  return Response.json({ ok: true });
};
