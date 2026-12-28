"use client";
/** The picture behind "Try it with this one": a mug on a table, drawn here, so there is no photo to license and nothing extra to download. */
let made: Promise<File> | null = null;
export function examplePicture(): Promise<File> {
  return (made ??= new Promise((ok, no) => {
    const W = 1200, H = 900, c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d")!;
    const fill = (x0: number, y0: number, x1: number, y1: number, ...stops: string[]) => { const l = g.createLinearGradient(x0, y0, x1, y1); stops.forEach((s, i) => l.addColorStop(i / (stops.length - 1), s)); g.fillStyle = l; };
    fill(0, 0, W, 600, "#8fa39a", "#b9c4b4", "#d8d3bf"); g.fillRect(0, 0, W, H);
    g.filter = "blur(26px)"; for (const [x, y, w, h, k] of [[80, 60, 190, 400, "#6f8478"], [330, 120, 130, 330, "#a9b79f"], [820, 40, 300, 380, "#e9e3cf"], [700, 260, 90, 200, "#7d9184"]] as const) { g.fillStyle = k; g.fillRect(x, y, w, h); } g.filter = "none";
    fill(0, 600, 0, H, "#8a6244", "#5f4029"); g.fillRect(0, 600, W, H - 600);
    g.lineWidth = 3; for (let i = 0; i < 22; i++) { g.strokeStyle = `rgb(40 24 12 / ${0.05 + (i % 4) * 0.03})`; g.beginPath(); g.moveTo(0, 615 + i * 13); g.bezierCurveTo(400, 600 + i * 14, 800, 632 + i * 12, W, 612 + i * 13); g.stroke(); }
    g.filter = "blur(18px)"; g.fillStyle = "rgb(20 10 4 / 0.55)"; g.beginPath(); g.ellipse(640, 742, 270, 40, 0, 0, 7); g.fill(); g.filter = "none";
    // handle, body, rim, coffee
    g.lineCap = "round"; g.lineWidth = 54; g.strokeStyle = "#a83a1d"; g.beginPath(); g.ellipse(790, 500, 110, 120, 0, -1.35, 1.35); g.stroke(); g.lineWidth = 30; g.strokeStyle = "#d9542c"; g.beginPath(); g.ellipse(786, 494, 110, 120, 0, -1.3, 1.25); g.stroke();
    fill(370, 0, 810, 0, "#b8411f", "#ee6a3c", "#ff8a5c", "#dd5429", "#8f2f15"); g.beginPath(); g.moveTo(370, 300); g.lineTo(388, 670); g.bezierCurveTo(394, 760, 786, 760, 792, 670); g.lineTo(810, 300); g.closePath(); g.fill();
    g.fillStyle = "#f7b08e"; g.beginPath(); g.ellipse(590, 300, 220, 58, 0, 0, 7); g.fill(); g.fillStyle = "#7c2811"; g.beginPath(); g.ellipse(590, 304, 200, 47, 0, 0, 7); g.fill(); fill(400, 0, 780, 0, "#2c150a", "#5a321a", "#38200f"); g.beginPath(); g.ellipse(590, 316, 186, 36, 0, 0, 7); g.fill();
    g.filter = "blur(10px)"; g.fillStyle = "rgb(255 240 225 / 0.5)"; g.beginPath(); g.ellipse(470, 500, 18, 130, 0.03, 0, 7); g.fill(); g.filter = "none";
    c.toBlob((b) => (b ? ok(new File([b], "mug.jpg", { type: "image/jpeg" })) : no(new Error("The example could not be drawn."))), "image/jpeg", 0.92);
  }));
}
