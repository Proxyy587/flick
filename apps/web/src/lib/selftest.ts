"use client";
import { runTool } from "./runner";
import { desktop } from "./platform";

/** Runs inside the real desktop webview when the host asks (GIZMOBIT_SELFTEST=1). Reports facts, not guesses. */
const violations: string[] = [];
if (typeof document !== "undefined") document.addEventListener("securitypolicyviolation", (e) => violations.push(`${e.violatedDirective} ${e.blockedURI}`));

export async function runSelfTest(file?: string | null) {
  const t = desktop();
  if (!t) return;
  const out: Record<string, unknown> = { path: location.pathname, ua: navigator.userAgent.replace(/^Mozilla\/5.0 /, "") };
  try { out.worker_uuid = (await runTool("uuid-generator", {}, { count: 1, version: "4", upper: false, hyphens: true }).promise).text?.length; } catch (e) { out.worker_uuid = `FAIL ${(e as Error).message}`; }
  try { const r = await runTool("json-formatter", { text: '{"a":1}' }, { mode: "format", indent: "2", sort: false }).promise; out.worker_json = r.text === '{\n  "a": 1\n}'; } catch (e) { out.worker_json = `FAIL ${(e as Error).message}`; }
  out.offscreen_canvas = typeof OffscreenCanvas !== "undefined";
  out.create_image_bitmap = typeof createImageBitmap !== "undefined";
  for (const type of ["image/png", "image/jpeg", "image/webp"]) {
    try { const b = await new OffscreenCanvas(4, 4).convertToBlob({ type }); out[`encode_${type.split("/")[1]}`] = b.type === type; } catch (e) { out[`encode_${type.split("/")[1]}`] = `FAIL ${(e as Error).message}`; }
  }
  try { const blob = await new OffscreenCanvas(8, 8).convertToBlob({ type: "image/png" }); const bmp = await createImageBitmap(blob); out.decode_png = bmp.width === 8; } catch (e) { out.decode_png = `FAIL ${(e as Error).message}`; }
  try {
    const c = new OffscreenCanvas(300, 200), g = c.getContext("2d")!;
    for (let i = 0; i < 60; i++) { g.fillStyle = `hsl(${i * 13 % 360} 70% 50%)`; g.fillRect((i * 29) % 300, (i * 41) % 200, 40, 40); }
    const bytes = new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer());
    const file = { name: "t.png", type: "image/png", size: bytes.length, bytes };
    const comp = await runTool("image-compressor", { files: [file] }, { quality: 80, format: "keep", maxWidth: 0 }).promise;
    out.tool_image_compressor_auto = `${comp.files?.[0]?.name} ${comp.files?.[0]?.mime} ${comp.files?.[0]?.bytes.length}B`;
    const rs = await runTool("image-resizer", { files: [file] }, { mode: "fit", width: 100, height: 0, percent: 50, noUpscale: true }).promise;
    out.tool_image_resizer = rs.files?.[0]?.name;
    const pal = await runTool("color-palette-extractor", { files: [file] }, { count: 4 }).promise;
    out.tool_palette = pal.meta?.colours;
    const meta = await runTool("image-metadata", { files: [file] }, { strip: true }).promise;
    out.tool_image_metadata_strip = meta.files?.[0]?.name;
  } catch (e) { out.tool_image_error = (e as Error).message; }
  if (file) {   // the real host pipeline: allowlisted read, a tool run, a save beside the original
    try {
      const { readHostFile, saveNextTo } = await import("./desktop");
      const f = await readHostFile(file); out.host_read = `${f.name} ${f.size}B ${f.type}`;
      const r = await runTool("image-compressor", { files: [f] }, { quality: 70, format: "image/jpeg", maxWidth: 0 }).promise;
      const o = r.files![0]!; out.host_saved_next_to = await saveNextTo(file, o.name, o.bytes);
      out.host_second_save = await saveNextTo(file, o.name, o.bytes);   // collision-safe: must get a different name
      try { await readHostFile("/etc/hosts"); out.host_reads_unlisted = "YES (BAD)"; } catch (e) { out.host_reads_unlisted = `refused: ${typeof e === "string" ? e : (e as Error).message}`; }
    } catch (e) { out.host_error = typeof e === "string" ? e : (e as Error).message; }
  }
  out.web_crypto_subtle = typeof crypto?.subtle?.digest === "function";
  out.fonts_loaded = document.fonts ? [...document.fonts].filter((f) => f.status === "loaded").length : "n/a";
  out.csp_violations = violations.length ? violations : 0;
  await t.core.invoke("debug_report", { msg: JSON.stringify(out) });
}
