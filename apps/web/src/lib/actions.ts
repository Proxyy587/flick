import type { Options } from "@flick/core";
import type { IconName } from "./pixel-icons";
import { wheelPrefsStore, type WheelPrefs } from "./store";
import { getTool } from "./catalog";
import { fitsWheel, toolMove, MAX_MOVES } from "./wheel-moves";
import type { MoveIcon } from "./wheel-icons";

export type Kind = "image" | "pdf" | "video" | "audio" | "office" | "json" | "csv" | "text" | "zip" | "other";
/** `system` is the wheel that opens with nothing selected (`system-wheel.ts`). */
export type WheelKind = Kind | "system";
export interface QuickAction {
  id: string; label: string; icon: MoveIcon;
  /** instant: run now with presets · sheet: open an editor · menu: sub-wheel · studio: open the full-size tool in the Flick window with these files ·
   *  system: something the computer does (`system-wheel.ts`) · clip: run a text tool on the copied text */
  mode: "instant" | "sheet" | "menu" | "studio" | "system" | "clip";
  tool?: string; options?: Options;
  sheet?: "crop" | "background" | "compress" | "options";
  menu?: QuickAction[];
}
export interface WheelSpec { kind: WheelKind; center: string; actions: QuickAction[] }

export const a = (id: string, label: string, icon: MoveIcon, mode: QuickAction["mode"], rest: Partial<QuickAction> = {}): QuickAction => ({ id, label, icon, mode, ...rest });

const OFFICE = /\.(docx|pptx|xlsx)$/i, VIDEO = /\.(mp4|m4v|mov|webm|mkv|avi|ogv)$/i, AUDIO = /\.(mp3|m4a|wav|ogg|oga|opus|flac|aac|aiff?)$/i;
export function kindFromMime(mime: string, name = ""): Kind {
  const n = name.toLowerCase();
  if (mime.startsWith("image/") && !mime.includes("svg")) return "image";
  if (mime === "application/pdf" || n.endsWith(".pdf")) return "pdf";
  if (mime.includes("json") || n.endsWith(".json")) return "json";
  if (mime.includes("csv") || /\.(csv|tsv)$/.test(n)) return "csv";
  if (OFFICE.test(n) || mime.includes("officedocument")) return "office";
  if (mime.startsWith("video/") || VIDEO.test(n)) return "video";
  if (mime.startsWith("audio/") || AUDIO.test(n)) return "audio";
  if (mime.includes("zip") || n.endsWith(".zip")) return "zip";
  if (mime.startsWith("text/") || /\.(txt|md|log|yml|yaml|xml|html|css|js|ts)$/.test(n)) return "text";
  if (/\.(png|jpe?g|webp|gif|bmp)$/.test(n)) return "image";
  return "other";
}
export function kindFromDetected(k: string): Kind {
  return ({ png: "image", jpeg: "image", gif: "image", webp: "image", bmp: "image", pdf: "pdf", json: "json", csv: "csv", text: "text", zip: "zip", audio: "audio", video: "video" } as Record<string, Kind>)[k] ?? "other";
}
/** Contents first, but a name settles what the first bytes cannot: a .docx is a ZIP inside, and an .m4a starts exactly like an .mp4. */
export function kindOfFile(name: string, detected: string): Kind {
  const k = kindFromDetected(detected);
  if (k === "zip" && OFFICE.test(name)) return "office";
  if ((k === "video" || k === "audio" || k === "other") && AUDIO.test(name)) return "audio";
  if ((k === "audio" || k === "other") && VIDEO.test(name)) return "video";
  return k;
}

const menu = (id: string, label: string, icon: MoveIcon, ...items: QuickAction[]) => a(id, label, icon, "menu", { menu: items });
const more = (...items: QuickAction[]) => menu("more", "More", "more", ...items);
const opt = (id: string, label: string, icon: MoveIcon, tool: string, options?: Options) => a(id, label, icon, "sheet", { tool, sheet: "options", options });
const now = (id: string, label: string, icon: MoveIcon, tool: string, options?: Options) => a(id, label, icon, "instant", { tool, options });
const studio = (id: string, label: string, icon: MoveIcon, tool: string) => a(id, label, icon, "studio", { tool });
const summarise = () => opt("summarise", "Summarise", "summary", "document-summarizer");
const zip = () => now("zip", "ZIP", "files", "zip-creator"), zipLock = () => opt("zip-lock", "ZIP with password", "lock", "zip-with-password");
const rename = () => opt("rename", "Rename", "pencil", "batch-file-renamer");

/** The best moves for a kind of file, at most nine; anything used less often waits one level down, in a group or under More. */
export function wheelFor(kind: Kind, count = 1): WheelSpec {
  const many = count > 1, name = (one: string, some: string) => (many ? `${count} ${some}` : one);
  switch (kind) {
    case "image": return { kind, center: name("IMAGE", "IMAGES"), actions: [
      menu("size", "Compress", "compress",
        a("compress", "Smaller", "compress", "sheet", { tool: "image-compressor", sheet: "compress" }),
        now("under-100kb", "Under 100 KB", "gauge", "compress-image-to-kb", { kb: 100, format: "image/jpeg" }),
        now("half", "Half size", "resize", "image-resizer", { mode: "percent", percent: 50, width: 1280, height: 0, noUpscale: true }),
        opt("resize", "Resize", "sliders", "image-resizer")),
      menu("convert", "Convert", "convert",
        now("to-jpg", "JPG", "images", "image-converter", { format: "image/jpeg", quality: 92 }),
        now("to-png", "PNG", "images", "image-converter", { format: "image/png" }),
        now("to-webp", "WebP", "images", "image-converter", { format: "image/webp", quality: 90 }),
        now("to-pdf", "PDF", "file", "images-to-pdf", { page: "fit", margin: 0 })),
      studio("remove-bg", "Remove background", "cutout", "background-remover"),
      menu("frame", "Crop", "crop",
        a("crop", "Free crop", "crop", "sheet", { tool: "image-cropper", sheet: "crop" }),
        opt("square", "Square", "square", "crop-to-square"),
        now("rotate", "Rotate", "rotate", "image-rotate-flip", { angle: "90", flipH: false, flipV: false })),
      studio("annotate", "Annotate", "pencil", "image-annotator"),
      studio("ocr", "Copy its text", "scan-text", "image-to-text"),
      studio("share-safely", "Share safely", "shield", "share-safely"),
      more(
        studio("scan", "Scan to PDF", "scan", "scan-to-pdf"),
        opt("passport", "Passport photo", "person", "passport-photo-maker"),
        opt("app-icons", "App icons", "grid", "app-icon-generator"),
        opt("beautify", "Beautify", "sparkle", "screenshot-studio"),
        a("background", "Add background", "layers", "sheet", { tool: "image-background", sheet: "background" }),
        opt("watermark", "Watermark", "stamp", "image-watermark"),
        now("metadata", "Remove metadata", "tag-off", "image-metadata", { strip: true }),
        rename()),
    ] };
    case "pdf": {
      const convert = menu("convert", "Convert", "convert",
        now("to-png", "PNG", "images", "pdf-to-images", { format: "image/png", scale: 2, pages: "" }),
        now("to-jpg", "JPG", "images", "pdf-to-images", { format: "image/jpeg", scale: 2, pages: "" }),
        now("to-word", "Word", "file-text", "pdf-to-word"),
        now("to-txt", "TXT", "text", "pdf-to-text"));
      const watermark = opt("watermark", "Watermark", "stamp", "pdf-add-watermark"), numbers = opt("numbers", "Page numbers", "hash", "pdf-add-page-numbers");
      const compress = now("compress", "Compress", "compress", "pdf-compress", { level: "recommended", strip: true }), metadata = opt("metadata", "Metadata", "tag", "pdf-metadata");
      const protect = opt("protect", "Add password", "lock", "pdf-protect");
      if (many) return { kind, center: `${count} PDFS`, actions: [now("merge", "Merge", "merge", "pdf-merge"), compress, convert, watermark, numbers, protect, metadata, zip(), rename()] };
      return { kind, center: "PDF", actions: [
        studio("sign", "Sign", "sign", "pdf-editor"),
        compress,
        menu("pages", "Edit pages", "pages",
          studio("organise", "Organise", "sliders", "pdf-editor"),
          opt("extract", "Extract", "file", "pdf-extract-pages"),
          opt("delete-pages", "Delete", "file-x", "pdf-delete-pages"),
          now("split", "Split", "split", "pdf-split", { every: 1 }),
          opt("crop-pages", "Crop", "crop", "pdf-crop"),
          opt("rotate", "Rotate", "rotate", "pdf-rotate"),
          opt("reorder", "Reorder", "sliders", "pdf-reorder-pages")),
        convert,
        studio("redact", "Redact", "eye-off", "pdf-editor"),
        menu("password", "Password", "lock", protect, opt("unlock", "Remove password", "unlock", "pdf-unlock")),
        summarise(),
        more(
          studio("form", "Fill form", "form", "pdf-editor"),
          opt("redact-word", "Redact a word", "eye-off", "pdf-redact"),
          studio("searchable", "Make searchable", "search", "image-to-text"),
          watermark, numbers,
          a("translate", "Translate", "translate", "system"),
          metadata, zip()),
      ] };
    }
    case "video": return { kind, center: name("VIDEO", "VIDEOS"), actions: many ? [
      opt("join", "Merge", "merge", "video-joiner"), zip(), rename(),
    ] : [
      menu("size", "Compress", "compress", opt("compress", "Smaller", "compress", "compress-video"), now("under-25mb", "Under 25 MB", "gauge", "video-to-size", { mb: 25 })),
      opt("trim", "Trim", "split", "trim-video"),
      opt("crop", "Crop", "crop", "crop-video"),
      opt("rotate", "Rotate", "rotate", "rotate-flip-video"),
      opt("speed", "Speed", "gauge", "change-video-speed"),
      opt("gif", "GIF", "images", "video-to-gif"),
      menu("sound", "Sound", "speaker",
        now("mute", "Mute", "speaker-off", "remove-audio-from-video"),
        now("extract-audio", "Extract audio", "music", "extract-audio-from-video"),
        now("clean-sound", "Clean up", "wand", "video-sound-cleaner")),
      more(
        studio("subtitles", "Burn in subtitles", "captions", "burn-subtitles"),
        opt("frame", "Thumbnail", "images", "video-frame-extractor", { mode: "one", start: "1" }),
        opt("sheet", "Contact sheet", "grid", "video-thumbnails"),
        a("transcribe", "Transcribe", "file-text", "system"),
        opt("inspect-video", "Details", "search", "video-metadata"), zip(), rename()),
    ] };
    case "audio": return { kind, center: name("AUDIO", "AUDIO FILES"), actions: [
      ...(many ? [opt("join", "Join", "merge", "audio-joiner")] : [opt("trim", "Trim", "split", "audio-trimmer")]),
      now("compress", "Compress", "compress", "audio-compressor"),
      now("clean-sound", "Clean up", "wand", "audio-cleaner"),
      now("normalise", "Even volume", "sliders", "normalize-audio", { target: -1, bits: "16" }),
      now("silence", "Remove silence", "speaker-off", "remove-silence-audio"),
      ...(many ? [zip(), rename()] : [a("transcribe", "Transcribe", "file-text", "system"),
        more(a("ringtone", "iPhone ringtone", "phone", "system"), now("waveform", "Waveform", "wave", "audio-waveform-viewer"), opt("fade", "Fade", "gauge", "audio-fade-in-out"), now("to-wav", "WAV", "music", "audio-to-wav"), rename())]),
    ] };
    case "office": return { kind, center: name("DOCUMENT", "DOCUMENTS"), actions: [
      now("office-pdf", "To PDF", "file", "office-to-pdf"), now("to-txt", "Text", "text", "document-to-text"), summarise(), a("translate", "Translate", "translate", "system"), zip(), zipLock(), rename(),
    ] };
    case "json": return { kind, center: name("JSON", "JSON FILES"), actions: [
      now("format", "Format", "wand", "json-formatter", { mode: "format", indent: "2", sort: false }),
      now("minify", "Minify", "compress", "json-formatter", { mode: "minify", indent: "2", sort: false }),
      now("csv", "To CSV", "data", "json-to-csv", { delimiter: "," }),
      now("yaml", "To YAML", "convert", "yaml-json", { mode: "j2y" }),
      now("validate", "Validate", "check", "json-formatter", { mode: "validate", indent: "2", sort: false }),
    ] };
    case "csv": return { kind, center: name("CSV", "CSV FILES"), actions: [
      now("json", "To JSON", "convert", "csv-to-json", { delimiter: ",", header: true }),
      now("hash", "Checksum", "hash", "file-checksum"), zip(),
    ] };
    case "text": return { kind, center: name("TEXT", "TEXT FILES"), actions: [
      now("count", "Count", "abc", "word-counter"),
      summarise(),
      a("translate", "Translate", "translate", "system"),
      studio("read", "Read aloud", "speaker", "read-aloud"),
      opt("case", "Change case", "text", "case-converter"),
      now("sort", "Sort", "sliders", "sort-lines"),
      now("dedupe", "Dedupe", "layers", "remove-duplicate-lines"),
      more(now("links", "Clean links", "link", "url-cleaner"), now("b64", "Base64", "developer", "base64", { mode: "encode", urlsafe: false }), now("hash", "Hash", "hash", "hash-generator"), zip()),
    ] };
    default: {
      const inspect = now("inspect", "Inspect", "search", "file-inspector"), hash = now("hash", "Checksum", "hash", "file-checksum");
      if (kind === "zip" && !many) return { kind, center: "ZIP", actions: [now("unzip", "Unzip", "unzip", "zip-extractor", { pick: "", output: "files" }), now("browse", "Look inside", "folder", "archive-browser"), inspect, hash, rename()] };
      return { kind, center: name("FILE", "FILES"), actions: [inspect, hash, zip(), zipLock(), rename(), ...(many ? [now("duplicates", "Find duplicates", "files", "duplicate-file-finder")] : [])] };
    }
  }
}

/** Every move on a wheel, groups and what is inside them. */
export const allMoves = (list: QuickAction[]): QuickAction[] => list.flatMap((x) => [x, ...allMoves(x.menu ?? [])]);
/** Few enough choices to float beside the slice while you point at it. Bigger groups open as their own wheel. */
export const satellitesOf = (x: QuickAction | undefined) => (x?.menu && x.menu.length <= 4 ? x.menu : undefined);
/** Moves that work in this window: `system` ones need the desktop app on an OS that offers them, and tools must exist. */
export function usable(list: QuickAction[], can: (id: string) => boolean): QuickAction[] {
  return list.flatMap((x) => {
    if (x.menu) { const m = usable(x.menu, can); return m.length ? [{ ...x, menu: m }] : []; }
    if (x.mode === "system") return can(x.id) ? [x] : [];
    return x.tool && !getTool(x.tool) ? [] : [x];
  });
}

/** The kind shared by every file, else "other": three photos get the image wheel, a photo and a PDF do not. */
export function kindOfNames(names: string[]): Kind {
  const kinds = new Set(names.map((n) => kindFromMime("", n)));
  return kinds.size === 1 ? [...kinds][0]! : "other";
}

/** The built-in moves plus the tools the user added to this wheel (those that can take this many files). */
export function withAdded(spec: WheelSpec, prefs: WheelPrefs, count = 1): WheelSpec {
  if (spec.kind === "system") return spec;
  const kind = spec.kind, extra = (prefs.added?.[kind] ?? []).flatMap((id) => { const t = getTool(id), m = t && fitsWheel(t, kind, count) ? toolMove(id, kind) : undefined; return m ? [m] : []; });
  return extra.length ? { ...spec, actions: [...spec.actions, ...extra] } : spec;
}

/** The wheel as the user arranged it: hidden moves removed (inside groups too), the rest in their chosen order (new moves go last). Never empty. */
export function arrange(base: WheelSpec, prefs: WheelPrefs, count = 1): WheelSpec {
  const spec = withAdded(base, prefs, count), order = prefs.order[spec.kind] ?? [], at = (id: string) => { const i = order.indexOf(id); return i < 0 ? 1e6 : i; };
  // A group with no place of its own takes the place of the first of its moves the user had ordered before groups existed.
  const rank = (x: QuickAction) => (order.includes(x.id) ? at(x.id) : Math.min(1e6, ...(x.menu ?? []).map((m) => at(m.id))));
  const keep = (list: QuickAction[]): QuickAction[] => list.flatMap((x) => {
    if (prefs.hidden.includes(`${spec.kind}.${x.id}`)) return [];
    if (!x.menu) return [x];
    const m = keep(x.menu); return m.length ? [{ ...x, menu: m }] : [];
  });
  const shown = keep(spec.actions);
  if (!shown.length) return spec;
  const sorted = [...shown].sort((x, y) => rank(x) - rank(y));
  if (sorted.length <= MAX_MOVES) return { ...spec, actions: sorted };
  // One too many: what does not fit waits under More instead of disappearing.
  const last = sorted.find((x) => x.id === "more"), rest = sorted.filter((x) => x !== last), room = last ? MAX_MOVES - 1 : MAX_MOVES;
  return { ...spec, actions: [...rest.slice(0, room), ...(last ? [{ ...last, menu: [...last.menu!, ...rest.slice(room)].slice(0, MAX_MOVES) }] : [])] };
}
/** What this device can do beyond files; filled in by the desktop app (`system-wheel.ts`). */
let systemMoves: ReadonlySet<string> = new Set();
export const setSystemMoves = (ids: Iterable<string>) => { systemMoves = new Set(ids); };
/** `wheelFor` plus the user's own arrangement (Settings > Wheel). Used wherever a real wheel opens. */
export function customWheelFor(kind: Kind, count = 1): WheelSpec {
  const w = wheelFor(kind, count); return arrange({ ...w, actions: usable(w.actions, (id) => systemMoves.has(id)) }, wheelPrefsStore.get(), count);
}

const FORMAT_EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export const kindIcon = (k: Kind): IconName => ({ image: "images", pdf: "file", video: "media", audio: "media", office: "file", json: "data", csv: "data", text: "text", zip: "files", other: "file" } as Record<Kind, IconName>)[k];

/** The name of what a move will produce, shown next to the cursor while a file hovers a petal. Undefined = nothing to promise. */
export function outputHint(action: QuickAction, kind: Kind, name?: string): string {
  const stem = (name ?? "").replace(/\.[^.]+$/, "") || (kind === "image" ? "Image" : kind === "pdf" ? "Document" : "File");
  const o = action.options as { format?: string } | undefined;
  if (action.tool === "pdf-to-images") return `Page 001.${FORMAT_EXT[o?.format ?? ""] ?? "png"}`;
  if (action.tool === "pdf-to-text") return `${stem}.txt`;
  if (action.tool === "image-converter") return `${stem}.${FORMAT_EXT[o?.format ?? ""] ?? "png"}`;
  if (action.mode === "menu") return "Choose one";
  if (action.tool === "pdf-split") return "Page 001.pdf";
  if (action.tool === "json-to-csv" || action.tool === "csv-to-json" || action.tool === "yaml-json") return `${stem}.${action.tool === "json-to-csv" ? "csv" : action.tool === "csv-to-json" ? "json" : "yaml"}`;
  if (action.tool === "zip-creator") return `${stem}.zip`;
  return action.label;
}
