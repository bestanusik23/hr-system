import type { Env } from "./lib/types";
import { getTokenFromCookie, getSessionUser } from "./lib/auth";

// /executive -- one-page (A4 landscape) HR executive dashboard, public/executive.html.
// The page holds no data itself (it reads /api/exec/kpi and /api/exec/kpi-yearly), but it is a
// management view of personal data, so it opens only for the same roles those APIs allow.
// Pages redirects /executive.html to /executive, so this check also covers the .html path.
// The app only renders the dashboard's iframe when "สรุป 1 หน้า (A4)" is selected, so each GET
// here is a real view and is written to activity_log.
const EXEC_ROLES = ["hr", "deputy", "deputyHR", "admin"];

export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  const db = ctx.env.HR_DB;
  const user = await getSessionUser(db, getTokenFromCookie(ctx.request));
  if (!user) return Response.redirect(new URL("/login", ctx.request.url).toString(), 302);
  if (!EXEC_ROLES.includes(user.role)) {
    return new Response("ไม่มีสิทธิ์เปิดแดชบอร์ดผู้บริหาร", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }

  try {
    await db.prepare(
      "INSERT INTO activity_log (user_id, actor_name, module, action, entity_type) VALUES (?,?,'exec','view_onepage','dashboard')"
    ).bind(user.id, user.full_name ?? user.username).run();
  } catch (e) {
    console.error("activity_log insert failed", e); // never block the view on a log failure
  }

  const res = await ctx.next();
  const out = new Response(res.body, res);
  out.headers.set("Cache-Control", "no-store");
  out.headers.set("X-Frame-Options", "SAMEORIGIN");
  return out;
};
