"use client";
import { iconPath, GRID, type IconName } from "@/lib/pixel-icons";

export interface WheelItem { id: string; label: string; icon: IconName }
const R_OUT = 188, R_IN = 82, GAP = 3.2, C = 200;
const pt = (r: number, deg: number) => [C + r * Math.cos((deg * Math.PI) / 180), C + r * Math.sin((deg * Math.PI) / 180)] as const;
function petal(a0: number, a1: number) {
  const [x0, y0] = pt(R_OUT, a0), [x1, y1] = pt(R_OUT, a1), [x2, y2] = pt(R_IN, a1), [x3, y3] = pt(R_IN, a0), large = a1 - a0 > 180 ? 1 : 0;
  return `M${x0} ${y0}A${R_OUT} ${R_OUT} 0 ${large} 1 ${x1} ${y1}L${x2} ${y2}A${R_IN} ${R_IN} 0 ${large} 0 ${x3} ${y3}Z`;
}

/** Radial action menu. Works with a mouse (hover + click), with a dragged file (drop on a petal), and with the keyboard (1–9, arrows, Enter). */
export function Wheel({ items, center, active, onActive, onPick, onDropOn, size = 380, hint, back }: {
  items: WheelItem[]; center: string; active: number; onActive: (i: number) => void; onPick: (i: number) => void;
  onDropOn?: (i: number, e: React.DragEvent) => void; size?: number; hint?: string; back?: () => void;
}) {
  const n = items.length, span = 360 / n;
  return (
    <div className="wheel" style={{ width: size, height: size }} role="menu" aria-label="Actions for this file">
      <svg viewBox="0 0 400 400" width={size} height={size} aria-hidden={false}>
        <circle cx={C} cy={C} r={R_OUT + 10} className="wheel-ring" />
        {items.map((it, i) => {
          const a0 = -90 - span / 2 + i * span + GAP / 2, a1 = a0 + span - GAP, mid = (a0 + a1) / 2, [ix, iy] = pt((R_OUT + R_IN) / 2 + 2, mid), on = i === active, s = 2.5;
          return (
            <g key={it.id} className="wheel-seg" data-active={on} role="menuitem" tabIndex={0} aria-label={it.label}
              onPointerEnter={() => onActive(i)} onClick={() => onPick(i)} onFocus={() => onActive(i)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(i); } }}
              onDragEnter={(e) => { e.preventDefault(); onActive(i); }} onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; onActive(i); }}
              onDrop={(e) => { e.preventDefault(); e.stopPropagation(); onDropOn?.(i, e); }}>
              <path d={petal(a0, a1)} />
              <g transform={`translate(${ix - (GRID * s) / 2} ${iy - (GRID * s) / 2 - 10}) scale(${s})`}><path d={iconPath(it.icon)} className="wheel-ico" /></g>
              <text x={ix} y={iy + 24} textAnchor="middle" className="wheel-label">{it.label}</text>
            </g>
          );
        })}
      </svg>
      <div className="wheel-center" onClick={back} role={back ? "button" : undefined} aria-label={back ? "Back" : undefined}>
        <span>{back ? "← BACK" : center}</span>{hint && !back && <small>{hint}</small>}
      </div>
    </div>
  );
}
