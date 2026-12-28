import type { ExampleFileKind, FileInput, ToolDefinition } from "@flick/core";
import { runTool } from "./runner";

/** The picture behind "Try an example": hills at sunrise, drawn here, so there is no download and no licence to worry about. */
async function hills(type: "image/png" | "image/jpeg", name: string, later = false): Promise<FileInput | null> {
  const w = 1200, h = 800, c = document.createElement("canvas"), g = c.getContext("2d"); if (!g) return null; c.width = w; c.height = h;
  const fill = (y0: number, y1: number, ...stops: string[]) => { const x = g.createLinearGradient(0, y0, 0, y1); stops.forEach((s, i) => x.addColorStop(i / (stops.length - 1), s)); return x; };
  g.fillStyle = fill(0, h * 0.75, "#2b4c8c", "#7f9fd0", "#f6c9a0", "#ffe9c9"); g.fillRect(0, 0, w, h);
  const sx = later ? 560 : 790, sy = later ? 300 : 370, sun = g.createRadialGradient(sx, sy, 20, sx, sy, 320); sun.addColorStop(0, "#fff6df"); sun.addColorStop(0.16, "#ffe7b5"); sun.addColorStop(0.18, "rgba(255,220,160,.55)"); sun.addColorStop(1, "rgba(255,220,160,0)"); g.fillStyle = sun; g.fillRect(0, 0, w, h);
  const ridge = (base: number, high: number, seed: number, colour: string | CanvasGradient) => { g.fillStyle = colour; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 6) g.lineTo(x, base - high * (0.5 + 0.3 * Math.sin(x / 170 + seed) + 0.14 * Math.sin(x / 61 + seed * 2.3) + 0.05 * Math.sin(x / 19 + seed * 5))); g.lineTo(w, h); g.fill(); };
  ridge(520, 190, 0.6, fill(330, 560, "#8aa0c4", "#c9b4b4")); ridge(590, 170, 2.4, fill(420, 640, "#5a769f", "#9d97a8")); ridge(670, 170, 4.4, fill(500, 720, "#33557a", "#5d6f86"));
  ridge(790, 190, 5.9, fill(600, h, "#1f3f4f", "#142b35"));
  for (let i = 0; i < 46; i++) { const x = (i * 263) % w, base = 760 + ((i * 47) % 60), t = 60 + ((i * 31) % 70); g.fillStyle = i % 3 ? "#10252d" : "#17333c"; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(x, base - t + k * t * 0.2); g.lineTo(x - t * (0.12 + k * 0.05), base - t + (k + 1.7) * t * 0.22); g.lineTo(x + t * (0.12 + k * 0.05), base - t + (k + 1.7) * t * 0.22); g.fill(); } }
  g.strokeStyle = "#1e3350"; g.lineWidth = 3; for (const [x, y, s] of [[300, 210, 16], [350, 238, 12], [262, 248, 11]] as const) { g.beginPath(); g.moveTo(x - s, y - s * 0.4); g.quadraticCurveTo(x - s * 0.4, y - s * 0.7, x, y); g.quadraticCurveTo(x + s * 0.4, y - s * 0.7, x + s, y - s * 0.4); g.stroke(); }
  const b = await new Promise<Blob | null>((r) => c.toBlob(r, type, 0.92)); if (!b) return null; const bytes = new Uint8Array(await b.arrayBuffer()); return { name, type, size: bytes.length, bytes };
}
const JOBS: Partial<Record<ExampleFileKind, (later: boolean) => Promise<FileInput | null>>> = { png: (l) => hills("image/png", "hills.png", l), "png-large": (l) => hills("image/png", "hills.png", l), "jpeg-photo": (l) => hills("image/jpeg", "hills.jpg", l) };
/** The page's own sample where it has a nicer one, otherwise the plain one the tests use. */
export async function pageExample(kind: ExampleFileKind, nth = 0): Promise<FileInput> {
  const f = (await JOBS[kind]?.(nth % 2 === 1)) ?? (await (await import("@flick/tools/src/example-files")).exampleFile(kind)); if (kind !== "csv" || !nth) return f;
  // Two identical tables would leave nothing to compare: the second one loses a row, changes one and gains one.
  const [head = "", a = "", , ...rest] = new TextDecoder().decode(f.bytes).trim().split(/\r?\n/), extra = [...rest]; if (extra.length) extra[0] = extra[0]!.replace(/[^,]+$/, "80"); extra.push(["Noor", ...a.split(",").slice(1)].join(","));
  const bytes = new TextEncoder().encode([head, a, ...extra].join("\n") + "\n"); return { ...f, bytes, size: bytes.length };
}

async function drawn(w: number, h: number, name: string, type: "image/png" | "image/jpeg", draw: (g: CanvasRenderingContext2D) => void): Promise<File> {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d")!); const b = await new Promise<Blob>((ok, no) => c.toBlob((x) => (x ? ok(x) : no(new Error("empty"))), type, 0.92)); return new File([b], name, { type });
}
const SANS = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";
/** A made-up chat with made-up details in it (an example.com address, a 555 number and the card number banks print in their manuals). */
export const sampleChat = () => drawn(1100, 1000, "sample-chat.png", "image/png", (g) => {
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, 1100, 1000); g.fillStyle = "#f0efec"; g.fillRect(0, 0, 1100, 110); g.fillStyle = "#1a1a1a"; g.font = `600 36px ${SANS}`; g.fillText("Order help", 60, 68);
  const say = (y: number, mine: boolean, lines: string[]) => { g.font = `32px ${SANS}`; const w = Math.max(...lines.map((l) => g.measureText(l).width)) + 60, h = lines.length * 46 + 36, x = mine ? 1040 - w : 60; g.fillStyle = mine ? "#dfe5ff" : "#f0efec"; g.beginPath(); g.roundRect(x, y, w, h, 22); g.fill(); g.fillStyle = "#1a1a1a"; lines.forEach((l, i) => g.fillText(l, x + 30, y + 54 + i * 46)); };
  say(150, false, ["Hi, how can we help today?"]); say(270, true, ["My parcel has not arrived.", "My email is jamie.lee@example.com"]); say(440, false, ["Thanks. Which number can we call?"]); say(560, true, ["+1 (202) 555-0147", "I paid with card 4111 1111 1111 1111"]); say(730, false, ["Got it. We will write to you today."]);
});
/** A sheet of paper photographed at an angle on a table. */
export const samplePaper = () => drawn(1200, 1500, "sample-page.jpg", "image/jpeg", (g) => {
  const wood = g.createLinearGradient(0, 0, 1200, 1500); wood.addColorStop(0, "#5b4636"); wood.addColorStop(1, "#3c2d23"); g.fillStyle = wood; g.fillRect(0, 0, 1200, 1500); g.strokeStyle = "rgba(0,0,0,.12)"; for (let y = 0; y < 1500; y += 90) { g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(400, y + 26, 800, y - 26, 1200, y + 10); g.stroke(); }
  g.save(); g.translate(600, 750); g.rotate(-0.07); g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = 40; g.shadowOffsetY = 18; const paper = g.createLinearGradient(-400, -560, 400, 560); paper.addColorStop(0, "#f6f1e6"); paper.addColorStop(1, "#ddd5c4"); g.fillStyle = paper; g.fillRect(-410, -570, 820, 1140); g.shadowColor = "transparent";
  g.fillStyle = "#23211d"; g.font = "600 46px Georgia, serif"; g.fillText("Meeting notes", -330, -450); g.font = "29px Georgia, serif";
  ["Three things to finish this week:", "", "1.  Print the flyers for Saturday", "2.  Book the hall before Thursday", "3.  Send everyone the new address", "", "Bring tea, cups and the long table.", "Doors open at half past nine."].forEach((l, i) => g.fillText(l, -330, -350 + i * 62)); g.strokeStyle = "#2d4fb3"; g.lineWidth = 4; g.beginPath(); g.moveTo(-330, 300); g.bezierCurveTo(-270, 210, -250, 390, -190, 290); g.bezierCurveTo(-160, 240, -130, 360, -60, 290); g.stroke(); g.restore();
});

/** A three-second film with a soft chord, recorded here from a drawing, so video tools can be tried without a video to hand. */
async function film(later: boolean): Promise<FileInput> {
  const w = 640, h = 360, c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d")!;
  const type = ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"].find((t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t)); if (!type || !c.captureStream) throw new Error("this browser cannot make a sample video. Any video of yours will work");
  const draw = (t: number) => {
    const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, later ? "#3b2a63" : "#2b4c8c"); sky.addColorStop(1, later ? "#f2a58e" : "#ffe9c9"); g.fillStyle = sky; g.fillRect(0, 0, w, h);
    g.fillStyle = "#fff3d2"; g.beginPath(); g.arc(120 + t * 130, 230 - Math.sin((t / 3) * Math.PI) * 150, 34, 0, 7); g.fill();
    for (const [base, colour, k] of [[250, "#5a769f", 0.6], [290, "#33557a", 2.4], [330, "#17333c", 4.4]] as const) { g.fillStyle = colour; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 8) g.lineTo(x, base - 34 * Math.sin(x / 90 + k + t * 0.25) - 12 * Math.sin(x / 31 + k)); g.lineTo(w, h); g.fill(); }
  };
  draw(0); const stream = c.captureStream(30), audio = new AudioContext(), out = audio.createMediaStreamDestination(), gain = audio.createGain(); gain.gain.setValueAtTime(0.0001, audio.currentTime); gain.gain.exponentialRampToValueAtTime(0.08, audio.currentTime + 0.4); gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 3); gain.connect(out);
  const tones = (later ? [294, 370, 440] : [262, 330, 392]).map((f) => { const o = audio.createOscillator(); o.frequency.value = f; o.connect(gain); o.start(); return o; });
  const rec = new MediaRecorder(new MediaStream([...stream.getVideoTracks(), ...out.stream.getAudioTracks()]), { mimeType: type }), parts: Blob[] = []; rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  await new Promise<void>((ok, no) => { rec.onstop = () => ok(); rec.onerror = () => no(new Error("the recording stopped")); rec.start(); const t0 = performance.now(), h2 = setInterval(() => { const t = (performance.now() - t0) / 1000; draw(Math.min(3, t)); if (t >= 3) { clearInterval(h2); rec.stop(); } }, 33); });
  tones.forEach((o) => o.stop()); stream.getTracks().forEach((t) => t.stop()); void audio.close();
  const mime = type.split(";")[0]!, bytes = new Uint8Array(await new Blob(parts).arrayBuffer()); return { name: `sample-video.${mime.split("/")[1]}`, type: mime, size: bytes.length, bytes };
}
const made = async (id: string, input: Parameters<typeof runTool>[1], opts: Parameters<typeof runTool>[2] = {}): Promise<FileInput[]> => ((await runTool(id, input, opts).promise).files ?? []).map((f) => ({ name: f.name, type: f.mime, size: f.bytes.length, bytes: f.bytes }));
const STAND_IN: Record<string, () => Promise<FileInput[]>> = {
  "font-preview": async () => { const bytes = new Uint8Array(await (await fetch("/fonts/noto/NotoSans-Regular.ttf")).arrayBuffer()); return [{ name: "NotoSans-Regular.ttf", type: "font/ttf", size: bytes.length, bytes }]; },
  "excel-to-csv": async () => made("csv-to-excel", { text: "Name,City,Score\nAda,Lisbon,91\nLin,Taipei,84\nSam,Austin,77" }), "word-to-pdf": async () => made("pdf-to-word", { files: [await pageExample("pdf")] }), "office-to-pdf": async () => made("pdf-to-word", { files: [await pageExample("pdf")] }),
  "file-joiner": async () => made("file-splitter", { files: [await pageExample("zip")] }, { size: 0.1, unit: "kb" }),
};
const film3 = (t: ToolDefinition) => !!t.accepts.mime?.some((m) => m.startsWith("video"));
/** Tools with no example of their own that the page can make a sample for. */
export const standIn = (t: ToolDefinition) => !!STAND_IN[t.id] || film3(t);
export const makeStandIn = async (t: ToolDefinition): Promise<FileInput[]> => (STAND_IN[t.id] ? STAND_IN[t.id]!() : (t.accepts.min ?? 1) > 1 ? [await film(false), await film(true)] : [await film(false)]);
