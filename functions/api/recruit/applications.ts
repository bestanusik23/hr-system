import type { Env } from "../../lib/types";
import { getTokenFromCookie, getSessionUser } from "../../lib/auth";

async function getGoogleAccessToken(env: Env): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = btoa(JSON.stringify({ alg: "RS256", typ: "JWT" })).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  const payload = btoa(JSON.stringify({
    iss: env.GOOGLE_SA_EMAIL,
    scope: "https://www.googleapis.com/auth/spreadsheets",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");

  // Import the private key (PEM → CryptoKey)
  const pemKey = env.GOOGLE_SA_PRIVATE_KEY.replace(/\\n/g, "\n");
  const pemBody = pemKey.replace(/-----BEGIN PRIVATE KEY-----/, "").replace(/-----END PRIVATE KEY-----/, "").replace(/\s/g, "");
  const keyDer = Uint8Array.from(atob(pemBody), c => c.charCodeAt(0));
  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8", keyDer.buffer,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false, ["sign"]
  );

  const sigInput = new TextEncoder().encode(`${header}.${payload}`);
  const sigBuf = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", cryptoKey, sigInput);
  const sig = btoa(String.fromCharCode(...new Uint8Array(sigBuf))).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  const jwt = `${header}.${payload}.${sig}`;

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${jwt}`,
  });
  const tokenData = await tokenRes.json() as { access_token: string };
  return tokenData.access_token;
}

// GET /api/recruit/applications  — read from Google Sheets
export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  const user = await getSessionUser(ctx.env.HR_DB, getTokenFromCookie(ctx.request));
  if (!user) return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  if (!["hr", "admin", "deputy", "deputyHR", "head"].includes(user.role)) {
    return Response.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    const token = await getGoogleAccessToken(ctx.env);
    const sheetId = ctx.env.SHEET_APPLICATIONS;
    const tab = encodeURIComponent("การตอบแบบฟอร์ม 1");
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${tab}!A:AZ`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    const data = await res.json() as { values?: string[][] };

    const rows = data.values ?? [];
    if (rows.length <= 1) return Response.json({ ok: true, applications: [], headers: rows[0] ?? [] });

    const headers = rows[0];
    let applications = rows.slice(1).map((row, i) => {
      const obj: Record<string, string> = { _row: String(i + 2) };
      headers.forEach((h, j) => { obj[h] = row[j] ?? ""; });
      return obj;
    });

    // ช่องตำแหน่งที่สมัครเป็นข้อความที่ผู้สมัครพิมพ์เอง จับคู่แผนกอัตโนมัติไม่ได้
    // หัวหน้าแผนกจึงเห็นเฉพาะผู้สมัครที่ HR ส่งต่อให้แผนกตัวเอง (recruit_departments)
    // deputy / deputyHR / HR / admin เห็นทั้งหมด
    const db = ctx.env.HR_DB;
    if (user.role === "head") {
      const assigned = user.scope_department_id
        ? (await db.prepare("SELECT row_idx FROM recruit_departments WHERE department_id = ?")
            .bind(user.scope_department_id).all<{ row_idx: number }>()).results ?? []
        : [];
      const rowSet = new Set(assigned.map(r => String(r.row_idx)));
      applications = applications.filter(a => rowSet.has(a._row));
      return Response.json({ ok: true, applications, headers });
    }

    if (!["hr", "deputyHR", "admin"].includes(user.role)) return Response.json({ ok: true, applications, headers });

    // HR: แผนกที่ส่งต่อแล้วของแต่ละแถว + รายชื่อแผนกให้เลือก
    const [asg, depts] = await Promise.all([
      db.prepare("SELECT row_idx, department_id FROM recruit_departments").all<{ row_idx: number; department_id: number }>(),
      db.prepare(`SELECT d.id, d.name, dv.name AS division_name FROM departments d
                    LEFT JOIN divisions dv ON dv.id = d.division_id ORDER BY dv.name, d.name`)
        .all<{ id: number; name: string; division_name: string | null }>(),
    ]);
    const assignments: Record<string, number[]> = {};
    for (const r of asg.results ?? []) (assignments[String(r.row_idx)] ??= []).push(r.department_id);
    return Response.json({ ok: true, applications, headers, assignments, departments: depts.results ?? [] });
  } catch (e) {
    return Response.json({ ok: false, error: "ไม่สามารถดึงข้อมูลจาก Google Sheets ได้: " + String(e) }, { status: 500 });
  }
};

// PATCH /api/recruit/applications  — update a cell (the status column)
// hr/deputyHR/admin only. Head/deputy refer applicants to HR via
// POST /api/recruit/appointments { action: "refer" } instead (no status change).
const RECRUIT_STATUSES = ["ยังไม่ได้ติดต่อ", "ติดต่อให้มากรอกใบสมัครแล้ว", "สัมภาษณ์แล้ว ทราบผลแล้ว", "ผู้สมัครยกเลิก"];
export const onRequestPatch: PagesFunction<Env> = async (ctx) => {
  const user = await getSessionUser(ctx.env.HR_DB, getTokenFromCookie(ctx.request));
  if (!user) return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  if (!["hr", "deputyHR", "admin"].includes(user.role)) return Response.json({ ok: false, error: "Forbidden" }, { status: 403 });

  const body = await ctx.request.json() as { row: number; col: string; value: string };
  const { row, col, value } = body;
  if (!row || !col) return Response.json({ ok: false, error: "Missing row/col" }, { status: 400 });
  if (!RECRUIT_STATUSES.includes(value)) return Response.json({ ok: false, error: "สถานะไม่ถูกต้อง" }, { status: 400 });

  try {
    const token = await getGoogleAccessToken(ctx.env);
    const sheetId = ctx.env.SHEET_APPLICATIONS;
    const rawRange  = `การตอบแบบฟอร์ม 1!${col}${row}`;
    const urlRange  = `${encodeURIComponent("การตอบแบบฟอร์ม 1")}!${col}${row}`;
    const res = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${urlRange}?valueInputOption=USER_ENTERED`,
      {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ range: rawRange, majorDimension: "ROWS", values: [[value]] }),
      }
    );
    const d = await res.json() as { updatedCells?: number };
    if (!d.updatedCells) return Response.json({ ok: false, error: "อัปเดตไม่สำเร็จ" }, { status: 500 });

    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ ok: false, error: String(e) }, { status: 500 });
  }
};
