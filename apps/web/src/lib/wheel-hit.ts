/** Where a point lands on the wheel. Pure, so the drag-and-drop path (which gets no pointer events) can be tested. */
export const HUB = 0.24, EDGE = 0.54;               // fractions of the wheel's width: inside HUB is the centre, past EDGE is off the wheel
export const SAT_R = 242, SAT_D = 27;               // satellites, in the wheel's 400-unit space
export interface Hit { i: number; s: number; zone: "slice" | "sat" | "hub" | "outside" }

/** Angles (degrees, 0 = up, clockwise) and positions of the satellites beside slice `active`. */
const spread = (count: number) => Math.min(22, 120 / Math.max(1, count));
export function satPos(active: number, n: number, count: number) {
  const mid = -90 + (active * 360) / n, gap = spread(count);
  return Array.from({ length: count }, (_, j) => { const a = ((mid + (j - (count - 1) / 2) * gap) * Math.PI) / 180; return { x: SAT_R * Math.cos(a), y: SAT_R * Math.sin(a) }; });
}

/** `x`/`y` are relative to the wheel's centre in CSS pixels. `subs[i]` is how many choices slice `i` has. `cur` is the lit slice. */
export function hitWheel(x: number, y: number, size: number, n: number, subs: number[], cur: number): Hit {
  const none = (zone: "hub" | "outside"): Hit => ({ i: -1, s: -1, zone });
  if (n < 1 || size <= 0) return none("outside");
  const k = size / 400, dist = Math.hypot(x, y), count = cur >= 0 ? subs[cur] ?? 0 : 0;
  if (count) {
    const sp = satPos(cur, n, count);
    for (let j = 0; j < sp.length; j++) if (Math.hypot(x - sp[j]!.x * k, y - sp[j]!.y * k) <= (SAT_D + 6) * k) return { i: cur, s: j, zone: "sat" };
  }
  if (dist < size * HUB) return none("hub");
  const span = 360 / n, up = ((((Math.atan2(y, x) * 180) / Math.PI + 90) % 360) + 360) % 360;
  if (count) {
    // Beyond the ring, on the way to a choice: keep the slice lit across the whole fan, which is wider than the slice itself.
    const off = Math.abs(((up - cur * span + 540) % 360) - 180), fan = Math.max(span / 2, ((count - 1) / 2) * spread(count) + 12);
    if (dist > (178 + 4) * k && dist <= (SAT_R + SAT_D + 16) * k && off <= fan) return { i: cur, s: -1, zone: "slice" };
  }
  if (dist > size * EDGE) return none("outside");
  return { i: Math.floor(((up + span / 2) % 360) / span) % n, s: -1, zone: "slice" };
}
