import { ToolError, type Options, type OptionField, type OutputFile, type ToolDefinition, type ToolInput } from "@gizmobit/core";
import { uniqueName } from "../files";
import { defineTool, getText, needText, optB, optN, optS } from "../util";
import { canvasToPng, coverRect, containRect, loadBitmap, parseHex, renderCard, SIZES, sizeByKey, slugName, drawGuides, type SizeSpec } from "./social-draw";
import { LANGS, renderCode, type Lang } from "./social-code";
import { BLANK_CHARS, characterTable, formatCaption, formatHashtags, keepBlankLines, splitThread, THREAD_PLATFORMS } from "./social-text";

const IMG_MIME = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp"];
const stem = (n: string) => n.replace(/\.[^.]+$/, "");
const color = (o: Options, k: string) => { const v = optS(o, k).trim(); parseHex(v); return v.startsWith("#") ? v : `#${v}`; };

const FONTS = [{ value: "sans", label: "Clean sans-serif" }, { value: "serif", label: "Serif" }, { value: "mono", label: "Monospace" }];
const designOptions = (d: { bg: string; bg2: string; text: string; align?: string; vertical?: string; darken?: number }): OptionField[] => [
  { kind: "text", key: "bg", label: "Background colour", default: d.bg },
  { kind: "text", key: "bg2", label: "Second colour (makes a gradient; same colour = flat)", default: d.bg2 },
  { kind: "text", key: "textColor", label: "Text colour", default: d.text },
  { kind: "select", key: "font", label: "Font", default: "sans", options: FONTS },
  { kind: "select", key: "align", label: "Text alignment", default: d.align ?? "left", options: [{ value: "left", label: "Left" }, { value: "center", label: "Centre" }] },
  { kind: "select", key: "vertical", label: "Text position", default: d.vertical ?? "middle", options: [{ value: "middle", label: "Middle" }, { value: "top", label: "Top" }, { value: "bottom", label: "Bottom" }] },
  { kind: "select", key: "photoFit", label: "Photo fit", default: "cover", options: [{ value: "cover", label: "Fill the image (crop edges)" }, { value: "contain", label: "Show the whole photo" }] },
  { kind: "number", key: "darken", label: "Darken photo behind text (0-90%)", default: d.darken ?? 35, min: 0, max: 90 },
];
const textInput = { text: true, mime: IMG_MIME, min: 0, max: 1 };

async function makeCard(input: ToolInput, o: Options, spec: SizeSpec, extra: { heavy?: boolean; outline?: boolean }, guides: boolean) {
  const headline = getText(input).trim();
  const photo = input.files?.[0];
  if (!headline && !photo) throw new ToolError("Type a headline or add a photo first.");
  const bmp = photo ? await loadBitmap(photo) : undefined;
  try {
    const canvas = renderCard({
      w: spec.w, h: spec.h, bg: color(o, "bg"), bg2: color(o, "bg2"), textColor: color(o, "textColor"), headline,
      photo: bmp, photoFit: optS(o, "photoFit") === "contain" ? "contain" : "cover", darken: bmp ? optN(o, "darken") : 0,
      align: optS(o, "align") === "center" ? "center" : "left", vertical: (optS(o, "vertical") as "middle" | "top" | "bottom") || "middle",
      font: (optS(o, "font") as "sans" | "serif" | "mono") || "sans", ...extra,
      guides: guides && spec.guides ? spec.guides(spec.w, spec.h) : undefined,
    });
    const bytes = await canvasToPng(canvas);
    const name = `${spec.key}-${slugName(headline, photo ? slugName(stem(photo.name), "image") : "image")}.png`;
    return { files: [{ name, mime: "image/png", bytes }], meta: { size: `${spec.w} x ${spec.h}` } };
  } finally { bmp?.close(); }
}

interface CardDef { id: string; name: string; desc: string; keywords: string[]; spec: string; guideLabel?: string; heavy?: boolean; outline?: boolean; also?: ToolDefinition["alsoIn"]; look: Parameters<typeof designOptions>[0] }
function cardTool(d: CardDef): ToolDefinition {
  const spec = sizeByKey(d.spec);
  const options = designOptions(d.look);
  if (d.guideLabel) options.push({ kind: "boolean", key: "guides", label: d.guideLabel, default: false });
  return defineTool({
    id: d.id, name: d.name, description: d.desc, category: "social", alsoIn: d.also, keywords: d.keywords,
    accepts: textInput, options, processing: "local", needsBrowser: true,
    run: (input, o) => makeCard(input, o, spec, { heavy: d.heavy, outline: d.outline }, optB(o, "guides")),
  });
}

const DARK = { bg: "#111827", bg2: "#312e81", text: "#ffffff" };
const cards: ToolDefinition[] = [
  cardTool({ id: "instagram-post-maker", name: "Instagram Post (1080x1080)", desc: "Make a square 1080 x 1080 post from a headline and an optional photo.", keywords: ["instagram", "post", "square", "1080", "feed"], spec: "instagram-post", look: { ...DARK, align: "center" } }),
  cardTool({ id: "instagram-story-maker", name: "Instagram Story (1080x1920)", desc: "Make a vertical 1080 x 1920 story, with optional safe-area guides.", keywords: ["instagram", "story", "reel", "vertical", "1920"], spec: "instagram-story", guideLabel: "Draw safe-area guides (preview only, turn off before posting)", look: { ...DARK, align: "center" } }),
  cardTool({ id: "x-post-image-maker", name: "X / Twitter Post Image (1600x900)", desc: "Make a 1600 x 900 image for an X post from a headline and photo.", keywords: ["twitter", "x", "post image", "1600", "16:9"], spec: "x-post", look: DARK }),
  cardTool({ id: "x-header-maker", name: "X / Twitter Header (1500x500)", desc: "Make a 1500 x 500 profile header, with an approximate avatar overlap guide.", keywords: ["twitter", "x", "header", "banner", "cover", "1500"], spec: "x-header", guideLabel: "Draw avatar overlap guide (preview only)", look: { ...DARK, vertical: "middle" } }),
  cardTool({ id: "linkedin-post-image-maker", name: "LinkedIn Post (1200x627)", desc: "Make a 1200 x 627 image for a LinkedIn post.", keywords: ["linkedin", "post", "1200", "share image"], spec: "linkedin-post", look: { bg: "#0a66c2", bg2: "#0b3d75", text: "#ffffff" } }),
  cardTool({ id: "linkedin-banner-maker", name: "LinkedIn Banner (1584x396)", desc: "Make a 1584 x 396 profile banner from a headline and photo.", keywords: ["linkedin", "banner", "cover", "profile", "1584"], spec: "linkedin-banner", look: { bg: "#0a66c2", bg2: "#0b3d75", text: "#ffffff" } }),
  cardTool({ id: "youtube-thumbnail-maker", name: "YouTube Thumbnail (1280x720)", desc: "Make a 1280 x 720 thumbnail with big, outlined, easy-to-read text.", keywords: ["youtube", "thumbnail", "1280", "video cover"], spec: "youtube-thumbnail", heavy: true, outline: true, look: { bg: "#ffd60a", bg2: "#ff6b00", text: "#ffffff", align: "left", darken: 20 } }),
  cardTool({ id: "youtube-banner-maker", name: "YouTube Banner (2560x1440)", desc: "Make a 2560 x 1440 channel banner, with a safe-area guide.", keywords: ["youtube", "banner", "channel art", "2560"], spec: "youtube-banner", guideLabel: "Draw the safe area (preview only, turn off before uploading)", look: { ...DARK, align: "center" } }),
  cardTool({ id: "open-graph-image-maker", name: "Open Graph Image (1200x630)", desc: "Make a 1200 x 630 link-preview image for your website.", keywords: ["open graph", "og image", "link preview", "meta", "seo", "twitter card"], spec: "open-graph", also: ["developer"], look: { bg: "#0f172a", bg2: "#1e3a8a", text: "#ffffff" } }),
];

const RATIOS = [{ value: "instagram-post", label: "Square 1:1 (1080 x 1080)" }, { value: "story-9x16", label: "Vertical 9:16 (1080 x 1920)" }, { value: "square-16x9", label: "Wide 16:9 (1920 x 1080)" }, { value: "instagram-portrait", label: "Portrait 4:5 (1080 x 1350)" }];
export const socialImageMaker = defineTool({
  id: "social-image-maker", name: "Social Image Maker", category: "social",
  description: "Put a headline over a photo or colour at 1:1, 9:16, 16:9 or 4:5.", keywords: ["social", "image", "headline", "quote", "post", "background"],
  accepts: textInput, processing: "local", needsBrowser: true,
  options: [{ kind: "select", key: "ratio", label: "Shape", default: "instagram-post", options: RATIOS }, ...designOptions({ ...DARK, align: "center" })],
  run: (input, o) => makeCard(input, o, sizeByKey(optS(o, "ratio") || "instagram-post"), {}, false),
});

export const socialImageResizer = defineTool({
  id: "social-image-resizer", name: "Social Image Resizer", category: "social",
  description: "Fit photos to a platform size, cropping to fill or padding to keep everything.", keywords: ["resize", "social", "platform", "crop", "safe area", "instagram", "youtube"],
  accepts: { mime: IMG_MIME, min: 1, max: 30 }, processing: "local", needsBrowser: true,
  options: [
    { kind: "select", key: "size", label: "Platform size", default: "instagram-post", options: SIZES.map((s) => ({ value: s.key, label: s.label })) },
    { kind: "select", key: "fit", label: "How to fit", default: "cover", options: [{ value: "cover", label: "Fill the size (crop edges)" }, { value: "contain", label: "Keep the whole photo (add bars)" }] },
    { kind: "text", key: "bg", label: "Bar colour (when keeping the whole photo)", default: "#000000" },
    { kind: "boolean", key: "guides", label: "Draw safe-area guides where they exist (preview only)", default: false },
  ],
  async run(input, o, ctx) {
    if (!input.files?.length) throw new ToolError("Add a photo first.");
    const spec = sizeByKey(optS(o, "size")), bg = color(o, "bg"), used = new Set<string>(), files: OutputFile[] = [], errors: string[] = [];
    for (const [i, f] of input.files.entries()) {
      try {
        const bmp = await loadBitmap(f);
        try {
          const c = new OffscreenCanvas(spec.w, spec.h), g = c.getContext("2d")!;
          g.imageSmoothingQuality = "high"; g.fillStyle = bg; g.fillRect(0, 0, spec.w, spec.h);
          if (optS(o, "fit") === "contain") { const r = containRect(bmp.width, bmp.height, spec.w, spec.h); g.drawImage(bmp, r.x, r.y, r.w, r.h); }
          else { const r = coverRect(bmp.width, bmp.height, spec.w, spec.h); g.drawImage(bmp, r.x, r.y, r.w, r.h, 0, 0, spec.w, spec.h); }
          if (optB(o, "guides") && spec.guides) drawGuides(g, spec.guides(spec.w, spec.h));
          files.push({ name: uniqueName(`${stem(f.name)}-${spec.key}.png`, used), mime: "image/png", bytes: await canvasToPng(c) });
        } finally { bmp.close(); }
      } catch (e) { errors.push(`${f.name}: ${(e as Error).message}`); }
      ctx.onProgress((i + 1) / input.files.length, f.name);
    }
    if (!files.length) throw new ToolError(errors.join("\n") || "Nothing was produced.");
    return { files, text: errors.length ? `Some files were skipped:\n${errors.join("\n")}` : undefined, meta: { size: `${spec.w} x ${spec.h}`, done: files.length } };
  },
});

export const profilePictureMaker = defineTool({
  id: "profile-picture-maker", name: "Profile Picture Maker", category: "social",
  description: "Crop a photo into a square or round avatar at a size you choose.", keywords: ["avatar", "profile", "picture", "round", "circle", "square", "crop"],
  accepts: { mime: IMG_MIME, min: 1, max: 20 }, processing: "local", needsBrowser: true,
  options: [
    { kind: "select", key: "shape", label: "Shape", default: "round", options: [{ value: "round", label: "Round (transparent corners)" }, { value: "square", label: "Square" }] },
    { kind: "number", key: "size", label: "Size in pixels", default: 512, min: 32, max: 4096 },
    { kind: "number", key: "zoom", label: "Zoom (100 = whole shorter side)", default: 100, min: 100, max: 400 },
    { kind: "number", key: "border", label: "Border width in pixels (0 = none)", default: 0, min: 0, max: 200 },
    { kind: "text", key: "borderColor", label: "Border colour", default: "#ffffff" },
  ],
  async run(input, o, ctx) {
    if (!input.files?.length) throw new ToolError("Add a photo first.");
    const size = Math.round(Math.min(4096, Math.max(32, optN(o, "size")))), zoom = Math.min(400, Math.max(100, optN(o, "zoom"))) / 100;
    const border = Math.min(size / 2, Math.max(0, optN(o, "border"))), round = optS(o, "shape") !== "square", bc = border ? color(o, "borderColor") : "#fff";
    const used = new Set<string>(), files: OutputFile[] = [], errors: string[] = [];
    for (const [i, f] of input.files.entries()) {
      try {
        const bmp = await loadBitmap(f);
        try {
          const c = new OffscreenCanvas(size, size), g = c.getContext("2d")!;
          g.imageSmoothingQuality = "high";
          const r = coverRect(bmp.width, bmp.height, 1, 1), cx = r.x + r.w / 2, cy = r.y + r.h / 2, w = r.w / zoom, h = r.h / zoom;
          g.save();
          if (round) { g.beginPath(); g.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2); g.clip(); }
          g.drawImage(bmp, cx - w / 2, cy - h / 2, w, h, 0, 0, size, size);
          g.restore();
          if (border) {
            g.strokeStyle = bc; g.lineWidth = border * 2;
            g.beginPath();
            if (round) g.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2); else g.rect(0, 0, size, size);
            g.save(); g.clip(); g.stroke(); g.restore();
          }
          files.push({ name: uniqueName(`${stem(f.name)}-avatar.png`, used), mime: "image/png", bytes: await canvasToPng(c) });
        } finally { bmp.close(); }
      } catch (e) { errors.push(`${f.name}: ${(e as Error).message}`); }
      ctx.onProgress((i + 1) / input.files.length, f.name);
    }
    if (!files.length) throw new ToolError(errors.join("\n") || "Nothing was produced.");
    return { files, text: errors.length ? `Some files were skipped:\n${errors.join("\n")}` : undefined, meta: { size: `${size} x ${size}`, done: files.length } };
  },
});

// ---------- text tools ----------

export const socialCharacterCounter = defineTool({
  id: "social-character-counter", name: "Social Character Counter", category: "social", alsoIn: ["text"],
  description: "See how your text measures against X, Instagram, LinkedIn, TikTok, YouTube, SEO and SMS limits.", keywords: ["character", "count", "limit", "twitter", "instagram", "sms", "meta description", "length"],
  accepts: { text: true }, processing: "local", options: [],
  async run(input) {
    const text = getText(input);
    if (!text) throw new ToolError("Type or paste some text first.");
    const { table, over } = characterTable(text);
    return { text: table, meta: { over: over.length ? over.join(", ") : "none" } };
  },
});

export const captionFormatter = defineTool({
  id: "caption-formatter", name: "Caption Formatter", category: "social",
  description: "Keep line breaks in Instagram captions and tidy the hashtags.", keywords: ["instagram", "caption", "line break", "hashtags", "format", "spacing"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "select", key: "blank", label: "Blank lines", default: "braille", options: [{ value: "braille", label: "Hold them with an invisible character" }, { value: "dot", label: "Hold them with a dot" }, { value: "none", label: "Leave as they are" }] },
    { kind: "select", key: "hashtags", label: "Hashtags", default: "end", options: [{ value: "end", label: "Move to the end, remove repeats" }, { value: "keep", label: "Leave where they are" }] },
    { kind: "number", key: "maxTags", label: "Warn above this many hashtags (0 = never)", default: 30, min: 0, max: 100 },
  ],
  async run(input, o) {
    const text = needText(input, "a caption");
    const r = formatCaption(text, { blank: optS(o, "blank") as "braille" | "dot" | "none", hashtags: optS(o, "hashtags") as "keep" | "end", maxTags: optN(o, "maxTags") });
    return { text: r.text, meta: { hashtags: r.tags, ...(r.warnings.length ? { warning: r.warnings.join(" ") } : {}) } };
  },
});

export const lineBreakFormatter = defineTool({
  id: "line-break-formatter", name: "Line Break Formatter", category: "social", alsoIn: ["text"],
  description: "Keep blank lines in posts by filling them with an invisible character.", keywords: ["line break", "blank line", "spacing", "invisible", "instagram", "linkedin", "bio"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "select", key: "char", label: "Invisible character", default: "braille", options: [{ value: "braille", label: "Blank braille (U+2800), works almost everywhere" }, { value: "filler", label: "Hangul filler (U+3164)" }, { value: "dot", label: "A plain dot (visible)" }] },
    { kind: "boolean", key: "collapse", label: "Squeeze several blank lines into one", default: false },
  ],
  async run(input, o) {
    const text = needText(input, "your post");
    const ch = BLANK_CHARS[optS(o, "char")] ?? BLANK_CHARS.braille!;
    const out = keepBlankLines(text, ch, optB(o, "collapse"));
    const blanks = out.split("\n").filter((l) => l === ch).length;
    return { text: out, meta: { "blank lines kept": blanks, how: "Apps often delete empty lines. Each one now holds a character that looks blank but is not empty, so it survives. Copy the whole result." } };
  },
});

export const hashtagFormatter = defineTool({
  id: "hashtag-formatter", name: "Hashtag Formatter", category: "social",
  description: "Turn words or messy tags into clean, unique #CamelCase hashtags.", keywords: ["hashtag", "tags", "camelcase", "clean", "instagram", "tiktok"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "select", key: "style", label: "Style", default: "camel", options: [{ value: "camel", label: "#CamelCase (easier to read aloud)" }, { value: "lower", label: "#lowercase" }] },
    { kind: "boolean", key: "accents", label: "Remove accents (é becomes e)", default: false },
    { kind: "select", key: "sep", label: "Put tags", default: "space", options: [{ value: "space", label: "On one line" }, { value: "newline", label: "One per line" }] },
    { kind: "number", key: "max", label: "Keep at most (0 = all)", default: 0, min: 0, max: 500 },
  ],
  async run(input, o) {
    const text = needText(input, "some words or hashtags");
    const { tags, skipped } = formatHashtags(text, { style: optS(o, "style") === "lower" ? "lower" : "camel", stripAccents: optB(o, "accents"), max: optN(o, "max") });
    if (!tags.length) throw new ToolError("No usable hashtags were found in that text.");
    return { text: tags.join(optS(o, "sep") === "newline" ? "\n" : " "), meta: { hashtags: tags.length, ...(skipped.length ? { skipped: skipped.join("; ") } : {}) } };
  },
});

export const threadSplitter = defineTool({
  id: "thread-splitter", name: "Thread Splitter", category: "social",
  description: "Split long text into numbered posts for X, Threads, Bluesky or Mastodon.", keywords: ["thread", "split", "tweet", "bluesky", "mastodon", "threads", "numbered"],
  accepts: { text: true }, processing: "local",
  options: [
    { kind: "select", key: "platform", label: "Platform", default: "x", options: Object.entries(THREAD_PLATFORMS).map(([value, p]) => ({ value, label: `${p.name} (${p.limit} characters)` })) },
    { kind: "select", key: "numbering", label: "Numbering", default: "suffix", options: [{ value: "suffix", label: "At the end: 1/5" }, { value: "prefix", label: "At the start: 1/5" }, { value: "none", label: "None" }] },
  ],
  async run(input, o) {
    const text = needText(input, "the text to split");
    const posts = splitThread(text, optS(o, "platform"), optS(o, "numbering") as "suffix" | "prefix" | "none");
    return { text: posts.join("\n\n---\n\n"), meta: { posts: posts.length, note: "Posts are separated by a line of ---. Do not copy the separators." } };
  },
});

export const codeToImage = defineTool({
  id: "code-to-image", name: "Code to Image", category: "developer", alsoIn: ["text", "design", "social"],
  description: "Turn a code snippet into a coloured screenshot you can share.", keywords: ["code", "screenshot", "snippet", "syntax", "highlight", "carbon", "image"],
  accepts: { text: true }, processing: "local", needsBrowser: true,
  options: [
    { kind: "select", key: "lang", label: "Language", default: "auto", options: LANGS.map((l) => ({ value: l, label: l === "auto" ? "Detect automatically" : ({ js: "JavaScript", ts: "TypeScript", python: "Python", json: "JSON", css: "CSS", html: "HTML", shell: "Shell" } as Record<string, string>)[l]! })) },
    { kind: "select", key: "theme", label: "Theme", default: "dark", options: [{ value: "dark", label: "Dark" }, { value: "light", label: "Light" }] },
    { kind: "number", key: "fontSize", label: "Text size", default: 18, min: 10, max: 40 },
    { kind: "number", key: "padding", label: "Space around the window", default: 48, min: 0, max: 200 },
    { kind: "boolean", key: "lineNumbers", label: "Show line numbers", default: false },
    { kind: "boolean", key: "chrome", label: "Show window title bar", default: true },
    { kind: "text", key: "background", label: "Background colour", default: "#6d5dfc" },
  ],
  async run(input, o) {
    const code = needText(input, "some code");
    if (typeof OffscreenCanvas === "undefined") throw new ToolError("This browser can't draw images here. Try a recent Chrome, Edge, Firefox or Safari.");
    const canvas = renderCode(code, {
      lang: optS(o, "lang") as Lang, theme: optS(o, "theme"), fontSize: Math.min(40, Math.max(10, optN(o, "fontSize"))),
      padding: Math.min(200, Math.max(0, optN(o, "padding"))), lineNumbers: optB(o, "lineNumbers"), chrome: optB(o, "chrome"), background: color(o, "background"),
    });
    return { files: [{ name: "code.png", mime: "image/png", bytes: await canvasToPng(canvas) }], meta: { size: `${canvas.width} x ${canvas.height}` } };
  },
});

export const socialTools: ToolDefinition[] = [
  socialImageMaker, socialImageResizer, ...cards, profilePictureMaker,
  socialCharacterCounter, captionFormatter, lineBreakFormatter, hashtagFormatter, threadSplitter, codeToImage,
];
