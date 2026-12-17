import type { CSSProperties } from "react";

export const card: CSSProperties = { background: "#fff", borderRadius: 12, border: "1px solid #e2e8f0", padding: "16px 18px" };
export const input: CSSProperties = {
  border: "1px solid #cbd5e1", borderRadius: 8, padding: "8px 10px", fontSize: 13, fontFamily: "inherit",
  color: "#1e293b", background: "#fff", boxSizing: "border-box",
};
export const btn = (kind: "primary" | "ghost"): CSSProperties => ({
  border: kind === "primary" ? "1px solid #0038C6" : "1px solid #cbd5e1", borderRadius: 8, padding: "8px 16px", fontSize: 13,
  fontWeight: 600, fontFamily: "inherit", cursor: "pointer", whiteSpace: "nowrap",
  background: kind === "primary" ? "#0038C6" : "#fff", color: kind === "primary" ? "#fff" : "#334155",
});
