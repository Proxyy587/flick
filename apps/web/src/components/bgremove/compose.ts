"use client";
/** Draws the finished picture: background, then the subject cut out by the mask, with an optional soft shadow. One code path for the preview and the export. */
export type Bg =
  | { kind: "transparent" }
  | { kind: "color"; color: string }
  | { kind: "gradient"; stops: [string, string]; angle: number }
  | { kind: "blur"; amount: number }
  | { kind: "image"; image: ImageBitmap | null };

export interface Scene {
  src: CanvasImageSource; srcW: number; srcH: number;
  /** One canvas with the final mask in its alpha channel, same aspect as the picture. */
  mask: HTMLCanvasElement;
  /** The part of the picture to keep, in picture pixels (srcW x srcH space). */
  crop: { x: number; y: number; w: number; h: number };
  outW: number; outH: number; bg: Bg; shadow: boolean;
}

export function cover(sw: number, sh: number, dw: number, dh: number) { const k = Math.max(dw / sw, dh / sh), w = sw * k, h = sh * k; return { x: (dw - w) / 2, y: (dh - h) / 2, w, h }; }

export function drawScene(canvas: HTMLCanvasElement, s: Scene, original = false) {
  canvas.width = s.outW; canvas.height = s.outH;
  const g = canvas.getContext("2d")!; g.clearRect(0, 0, s.outW, s.outH); g.imageSmoothingQuality = "high";
  const { crop: c } = s;
  if (original) { g.drawImage(s.src, c.x, c.y, c.w, c.h, 0, 0, s.outW, s.outH); return; }
  const b = s.bg;
  if (b.kind === "color") { g.fillStyle = b.color; g.fillRect(0, 0, s.outW, s.outH); }
  else if (b.kind === "gradient") {
    const a = (b.angle * Math.PI) / 180, cx = s.outW / 2, cy = s.outH / 2, r = Math.hypot(s.outW, s.outH) / 2, dx = Math.sin(a) * r, dy = -Math.cos(a) * r;
    const gr = g.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy); gr.addColorStop(0, b.stops[0]); gr.addColorStop(1, b.stops[1]); g.fillStyle = gr; g.fillRect(0, 0, s.outW, s.outH);
  } else if (b.kind === "blur") {
    const px = Math.max(1, (b.amount / 100) * Math.max(s.outW, s.outH) * 0.04), m = px * 2;
    g.save(); g.filter = `blur(${px}px)`; g.drawImage(s.src, c.x, c.y, c.w, c.h, -m, -m, s.outW + m * 2, s.outH + m * 2); g.restore();
  } else if (b.kind === "image" && b.image) { const f = cover(b.image.width, b.image.height, s.outW, s.outH); g.drawImage(b.image, f.x, f.y, f.w, f.h); }
  // subject: the picture masked by the final alpha
  const t = document.createElement("canvas"); t.width = s.outW; t.height = s.outH; const tg = t.getContext("2d")!; tg.imageSmoothingQuality = "high";
  tg.drawImage(s.src, c.x, c.y, c.w, c.h, 0, 0, s.outW, s.outH);
  const kx = s.mask.width / s.srcW, ky = s.mask.height / s.srcH;
  tg.globalCompositeOperation = "destination-in"; tg.drawImage(s.mask, c.x * kx, c.y * ky, c.w * kx, c.h * ky, 0, 0, s.outW, s.outH);
  if (s.shadow) { g.save(); const u = Math.max(s.outW, s.outH); g.shadowColor = "rgba(0,0,0,0.35)"; g.shadowBlur = u * 0.03; g.shadowOffsetY = u * 0.012; g.drawImage(t, 0, 0); g.restore(); }
  else g.drawImage(t, 0, 0);
}

/** Writes alpha values into the mask canvas (RGB stays black). Pass a rectangle to update only that part. */
export function paintMask(mask: HTMLCanvasElement, alpha: Uint8ClampedArray, r?: { x: number; y: number; w: number; h: number }) {
  const w = mask.width, x = r ? Math.max(0, Math.floor(r.x)) : 0, y = r ? Math.max(0, Math.floor(r.y)) : 0, rw = r ? Math.min(w - x, Math.ceil(r.w)) : w, rh = r ? Math.min(mask.height - y, Math.ceil(r.h)) : mask.height;
  if (rw <= 0 || rh <= 0) return; const g = mask.getContext("2d")!, id = g.createImageData(rw, rh);
  for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) id.data[(j * rw + i) * 4 + 3] = alpha[(y + j) * w + x + i]!;
  g.putImageData(id, x, y);
}
