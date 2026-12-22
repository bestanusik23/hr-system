import type { CSSProperties } from "react";

export const card: CSSProperties = { background: "#fff", border: "1px solid #e1e8f3", borderRadius: 12, padding: 16, marginBottom: 14, fontSize: 14, color: "#263445" };
export const btn = (primary: boolean, disabled = false): CSSProperties => ({
  padding: "9px 16px", borderRadius: 9, border: "1px solid #c4cfee", fontFamily: "inherit", fontSize: 13.5, fontWeight: 600,
  background: primary ? "#0038C6" : "#fff", color: primary ? "#fff" : "#0038C6", cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? .5 : 1,
});
export const th: CSSProperties = { textAlign: "left", padding: "8px 10px", background: "#eaf2fd", fontSize: 12.5, color: "#012a94", whiteSpace: "nowrap" };
export const td: CSSProperties = { padding: "7px 10px", borderBottom: "1px solid #eef2f8", fontSize: 13 };
export const num: CSSProperties = { ...td, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };
export const inp: CSSProperties = { padding: "6px 8px", border: "1px solid #cfdaec", borderRadius: 7, fontSize: 13, fontFamily: "inherit", background: "#fff", color: "#263445" };

export const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
/** "2026-07-08" หรือ "2026-07-08 10:00:00" → "8 ก.ค. 2569" */
export const thDate = (iso: string) => `${Number(iso.slice(8, 10))} ${TH_MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(0, 4)) + 543}`;
export const thMonth = (ym: string) => `${TH_MONTHS[Number(ym.slice(5, 7)) - 1]} ${Number(ym.slice(0, 4)) + 543}`;
export const baht = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export async function saveCost(body: object): Promise<void> {
  const d = await fetch("/api/order-out/cost", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    .then(r => r.json()) as { ok: boolean; error?: string };
  if (!d.ok) throw new Error(d.error ?? "บันทึกไม่สำเร็จ");
}
