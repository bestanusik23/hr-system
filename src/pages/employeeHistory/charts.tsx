import { MONTHS, fmtNum } from "./historyApi";

const BLUE = "#0038C6", GRAY = "#8a94a8", GRID = "#dfe5f0", INK = "#334155";

/** ตัดชื่อแกนยาว ๆ เป็นไม่เกิน 2 บรรทัด (ตัดตามคำไทยด้วย Intl.Segmenter) */
function wrapLabel(text: string, max = 15): string[] {
  if (text.length <= max) return [text];
  const words = [...new Intl.Segmenter("th", { granularity: "word" }).segment(text)].map(s => s.segment);
  const lines = [""];
  for (const w of words) {
    if (lines[lines.length - 1] && (lines[lines.length - 1] + w).length > max) lines.push("");
    lines[lines.length - 1] += w;
  }
  return lines.length <= 2 ? lines : [lines[0], `${lines[1].slice(0, max - 1)}…`];
}

interface Axis { label: string; value: number; }

/** แผนภูมิเรดาร์เต็ม 5 ; previous = เส้นประสีเทาสำหรับเทียบครั้งก่อน */
export function RadarChart({ axes, previous }: { axes: Axis[]; previous?: Axis[] }) {
  const W = 380, H = 246, cx = W / 2, cy = H / 2, R = 92, MAX = 5;
  const n = axes.length;
  const pt = (i: number, v: number): [number, number] => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [cx + Math.cos(a) * R * (v / MAX), cy + Math.sin(a) * R * (v / MAX)];
  };
  const poly = (vals: number[]) => vals.map((v, i) => pt(i, v).map(c => c.toFixed(1)).join(",")).join(" ");

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", display: "block" }} role="img"
      aria-label={`แผนภูมิเรดาร์ ${axes.map(a => `${a.label} ${a.value} จาก 5`).join(", ")}`}>
      {[1, 2, 3, 4, 5].map(l => (
        <polygon key={l} points={poly(axes.map(() => l))} fill="none" stroke={GRID} strokeWidth={1} />
      ))}
      {axes.map((_, i) => { const [x, y] = pt(i, MAX); return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke={GRID} />; })}
      {previous && <polygon points={poly(previous.map(a => a.value))} fill="none" stroke={GRAY} strokeWidth={1.5} strokeDasharray="4 3" />}
      <polygon points={poly(axes.map(a => a.value))} fill={BLUE} fillOpacity={0.14} stroke={BLUE} strokeWidth={2} strokeLinejoin="round" />
      {[1, 3, 5].map(l => <text key={l} x={cx + 4} y={pt(0, l)[1] + 9} fontSize={8} fill={GRAY}>{l}</text>)}
      {axes.map((a, i) => {
        const [x, y] = pt(i, a.value);
        const [lx, ly] = pt(i, MAX * 1.12);
        const lines = wrapLabel(a.label);
        const anchor = Math.abs(lx - cx) < 12 ? "middle" : lx > cx ? "start" : "end";
        const top = ly < cy - R * 0.9 ? ly - (lines.length - 1) * 12 : ly > cy + R * 0.9 ? ly + 8 : ly - (lines.length - 1) * 6 + 3;
        return (
          <g key={i}>
            <title>{`${a.label}: ${fmtNum(a.value)} / 5${previous ? ` (ครั้งก่อน ${fmtNum(previous[i].value)})` : ""}`}</title>
            <circle cx={x} cy={y} r={12} fill="transparent" />
            <circle cx={x} cy={y} r={4} fill={BLUE} stroke="#fff" strokeWidth={2} />
            {lines.map((t, k) => <text key={k} x={lx} y={top + k * 12} fontSize={10.5} fill={INK} textAnchor={anchor}>{t}</text>)}
          </g>
        );
      })}
    </svg>
  );
}

/** นาทีมาสาย 12 เดือน ; null = ยังไม่บันทึก (แสดงขีด ไม่ใช่ 0) */
export function LateChart({ minutes }: { minutes: (number | null)[] }) {
  const W = 360, H = 108, base = 88, top = 16, slot = W / 12;
  const max = Math.max(1, ...minutes.map(m => m ?? 0));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", display: "block" }} role="img"
      aria-label={`นาทีมาสายรายเดือน ${minutes.map((m, i) => `${MONTHS[i]} ${m ?? "ไม่มีข้อมูล"}`).join(", ")}`}>
      <line x1={0} x2={W} y1={base} y2={base} stroke={GRID} />
      {minutes.map((m, i) => {
        const h = m ? Math.max(3, ((base - top) * m) / max) : 0;
        const x = i * slot + slot / 2, r = Math.min(4, h);
        return (
          <g key={i}>
            <title>{`${MONTHS[i]}: ${m === null ? "ยังไม่บันทึก" : `${fmtNum(m)} นาที`}`}</title>
            <rect x={i * slot} y={0} width={slot} height={H} fill="transparent" />
            {h > 0 && <path d={`M${x - 9},${base} v${-(h - r)} q0,${-r} ${r},${-r} h${18 - 2 * r} q${r},0 ${r},${r} v${h - r} z`} fill={BLUE} />}
            <text x={x} y={base - h - 5} fontSize={9.5} textAnchor="middle" fill={m === null ? "#94a3b8" : INK}>{m === null ? "–" : fmtNum(m)}</text>
            <text x={x} y={base + 15} fontSize={9.5} textAnchor="middle" fill="#64748b">{MONTHS[i]}</text>
          </g>
        );
      })}
    </svg>
  );
}
