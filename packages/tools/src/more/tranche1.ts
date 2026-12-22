import { ToolError, throwIfAborted, type OptionField, type ToolDefinition } from "@flick/core";
import { defineTool, needText, optB, optN, optS } from "../util";
import { openPdf } from "../pdfjs";
import { AI_CRAWLERS, generateCode, isVtt, metaTags, openGraphTags, parseSubtitles, piiReport, robotsTxt, scanPii, shiftCues, toSrt, toVtt, type Lang, type PiiHit } from "./tranche1-lib";

const SEL = (key: string, label: string, def: string, opts: [string, string][]): OptionField => ({ kind: "select", key, label, default: def, options: opts.map(([value, label]) => ({ value, label })) });
const TXT = (key: string, label: string, def = "", placeholder?: string): OptionField => ({ kind: "text", key, label, default: def, placeholder });
const BOOL = (key: string, label: string, def: boolean): OptionField => ({ kind: "boolean", key, label, default: def });
const guard = <T,>(fn: () => T): T => { try { return fn(); } catch (e) { if (e instanceof ToolError) throw e; throw new ToolError((e as Error).message); } };
const textFile = (name: string, text: string, mime = "text/plain") => ({ name, mime, bytes: new TextEncoder().encode(text) });
const lines = (s: string) => s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

const SRT_EXAMPLE = "1\n00:00:01,000 --> 00:00:03,500\nWelcome to Flick.\n\n2\n00:00:04,000 --> 00:00:06,250\nEverything runs on your device.\n";
const JSON_EXAMPLE = JSON.stringify({ id: 7, user_name: "Ada", email: null, score: 91.5, tags: ["a", "b"], address: { city: "Lisbon", zip: "1000" }, orders: [{ id: 1, total: 9.5 }, { id: 2, total: 12, coupon: "NEW" }] }, null, 2);

export const subtitleConverter = defineTool({
  id: "subtitle-converter", name: "Subtitle Converter", category: "media", alsoIn: ["text"],
  description: "Turn an SRT caption file into WebVTT, or WebVTT into SRT. Timings and line breaks are kept.",
  keywords: ["srt to vtt", "vtt to srt", "subtitles", "captions", "webvtt", "convert subtitles"],
  accepts: { text: true, mime: ["text/", "application/x-subrip"], min: 1, max: 1 }, processing: "local",
  options: [SEL("to", "Convert to", "auto", [["auto", "The other format"], ["vtt", "WebVTT (.vtt)"], ["srt", "SubRip (.srt)"]])],
  example: { text: SRT_EXAMPLE },
  async run(input, o) {
    const f = input.files?.[0], raw = f ? new TextDecoder().decode(f.bytes) : needText(input, "a subtitle file");
    return guard(() => {
      const cues = parseSubtitles(raw), to = optS(o, "to") === "auto" ? (isVtt(raw) ? "srt" : "vtt") : optS(o, "to");
      const text = to === "vtt" ? toVtt(cues) : toSrt(cues), base = (f?.name ?? "subtitles").replace(/\.[^.]+$/, "");
      return { text, files: [textFile(`${base}.${to}`, text, to === "vtt" ? "text/vtt" : "application/x-subrip")], meta: { captions: cues.length, format: to.toUpperCase() } };
    });
  },
});

export const subtitleResync = defineTool({
  id: "subtitle-resync", name: "Resync Subtitles", category: "media", alsoIn: ["text"],
  description: "Shift every caption earlier or later by the seconds it is out, or stretch it to fix drift.",
  keywords: ["subtitle sync", "subtitles out of sync", "shift subtitles", "delay subtitles", "srt offset", "caption timing"],
  accepts: { text: true, mime: ["text/", "application/x-subrip"], min: 1, max: 1 }, processing: "local",
  options: [
    { kind: "number", key: "seconds", label: "Shift by seconds (negative = earlier)", default: 2, min: -3600, max: 3600, step: 0.1 },
    { kind: "number", key: "factor", label: "Stretch factor (1 = none; 0.95904 for 23.976 to 25 fps, 1.04271 for 25 to 23.976)", default: 1, min: 0.5, max: 2, step: 0.00001 },
  ],
  example: { text: SRT_EXAMPLE, options: { seconds: 2.5 } },
  async run(input, o) {
    const f = input.files?.[0], raw = f ? new TextDecoder().decode(f.bytes) : needText(input, "a subtitle file");
    return guard(() => {
      const cues = parseSubtitles(raw), out = shiftCues(cues, optN(o, "seconds"), optN(o, "factor") || 1), vtt = isVtt(raw);
      if (!out.length) throw new Error("That shift pushes every caption before the start. Use a smaller negative number.");
      const text = vtt ? toVtt(out) : toSrt(out), ext = vtt ? "vtt" : "srt", base = (f?.name ?? "subtitles").replace(/\.[^.]+$/, "");
      return { text, files: [textFile(`${base}-synced.${ext}`, text)], meta: { captions: out.length, dropped: cues.length - out.length } };
    });
  },
});

const codeTool = (id: string, name: string, lang: Lang, description: string, extra: string[], ext: string, kotlin = false) =>
  defineTool({
    id, name, description, category: "developer", alsoIn: ["data"], keywords: ["json to", "generate", "model", "struct", "codable", ...extra],
    accepts: { text: true, mime: ["application/json"], min: 1, max: 1 }, processing: "local",
    options: [TXT("root", "Name of the top-level type", "Root"), ...(kotlin ? [SEL("kotlin", "Annotations", "kotlinx", [["kotlinx", "kotlinx.serialization"], ["gson", "Gson"], ["plain", "None"]])] : [])],
    example: { text: JSON_EXAMPLE },
    async run(input, o) {
      const f = input.files?.[0], raw = f ? new TextDecoder().decode(f.bytes) : needText(input, "some JSON");
      return guard(() => {
        const text = generateCode(raw, lang, { root: optS(o, "root"), kotlin: optS(o, "kotlin") as "kotlinx" });
        return { text, files: [textFile(`${optS(o, "root").trim() || "Root"}.${ext}`, text)], meta: { types: (text.match(/^(type|struct|data class|class) /gm) ?? []).length } };
      });
    },
  });

export const jsonToGo = codeTool("json-to-go", "JSON to Go Struct", "go", "Paste JSON, get Go structs with json tags. Missing and null fields become pointers.", ["golang", "go struct", "json tag"], "go");
export const jsonToPython = codeTool("json-to-python", "JSON to Python Dataclass", "python", "Paste JSON, get Python dataclasses with type hints. Optional fields come last.", ["dataclass", "python class", "type hints"], "py");
export const jsonToSwift = codeTool("json-to-swift", "JSON to Swift Codable", "swift", "Paste JSON, get Swift structs that conform to Codable, with CodingKeys where names differ.", ["swift struct", "codable", "ios"], "swift");
export const jsonToKotlin = codeTool("json-to-kotlin", "JSON to Kotlin Data Class", "kotlin", "Paste JSON, get Kotlin data classes for kotlinx.serialization, Gson or plain.", ["kotlin", "data class", "android"], "kt", true);

export const ogTagGenerator = defineTool({
  id: "open-graph-generator", name: "Open Graph Tag Generator", category: "developer", alsoIn: ["social"],
  description: "The meta tags that make a link preview look right on Facebook, LinkedIn, Slack and X.",
  keywords: ["open graph", "og tags", "twitter card", "link preview", "social meta tags", "share image"],
  accepts: {}, processing: "local",
  options: [
    TXT("title", "Title", "Flick: free tools that run on your device"), TXT("description", "Description", "PDF, image and developer tools. Nothing is uploaded."),
    TXT("url", "Page address", "https://useflick.site/"), TXT("image", "Image address (1200 x 630)", "https://useflick.site/og.png"), TXT("imageAlt", "Image description", "The Flick toolbox"),
    TXT("siteName", "Site name", "Flick"), SEL("type", "Type", "website", [["website", "Website"], ["article", "Article"], ["product", "Product"], ["profile", "Profile"]]),
    TXT("locale", "Locale", "en_US"), SEL("card", "Twitter / X card", "summary_large_image", [["summary_large_image", "Large image"], ["summary", "Small image"]]), TXT("handle", "Twitter / X handle", "", "@yourname"),
  ],
  example: { options: {} },
  async run(_i, o) {
    return guard(() => {
      const r = openGraphTags({ title: optS(o, "title"), description: optS(o, "description"), url: optS(o, "url"), image: optS(o, "image"), imageAlt: optS(o, "imageAlt"), siteName: optS(o, "siteName"), type: optS(o, "type"), locale: optS(o, "locale"), card: optS(o, "card"), handle: optS(o, "handle") });
      return { text: r.html, meta: { tags: r.html.trim().split("\n").length, ...(r.warnings.length ? { notes: r.warnings.join(" ") } : {}) } };
    });
  },
});

export const metaTagGenerator = defineTool({
  id: "meta-tag-generator", name: "Meta Tag Generator", category: "developer",
  description: "Title, description, viewport, canonical and robots tags for the head of a page.",
  keywords: ["meta tags", "seo tags", "html head", "canonical", "robots meta", "description tag"],
  accepts: {}, processing: "local",
  options: [
    TXT("title", "Title", "Flick: free tools that run on your device"), TXT("description", "Description", "PDF, image and developer tools. Nothing is uploaded."), TXT("canonical", "Canonical address", "https://useflick.site/"),
    BOOL("index", "Let search engines list this page", true), BOOL("follow", "Let them follow its links", true), TXT("author", "Author"), TXT("keywords", "Keywords (comma separated)"), TXT("themeColor", "Theme colour", "", "#0a0a0a"),
  ],
  example: { options: {} },
  async run(_i, o) {
    return guard(() => {
      const r = metaTags({ title: optS(o, "title"), description: optS(o, "description"), canonical: optS(o, "canonical"), index: optB(o, "index"), follow: optB(o, "follow"), author: optS(o, "author"), keywords: optS(o, "keywords"), themeColor: optS(o, "themeColor"), lang: "en" });
      return { text: r.html, meta: { tags: r.html.trim().split("\n").length, ...(r.warnings.length ? { notes: r.warnings.join(" ") } : {}) } };
    });
  },
});

export const robotsGenerator = defineTool({
  id: "robots-txt-generator", name: "Robots.txt Generator", category: "developer",
  description: "Write a robots.txt: block paths, allow paths, add the sitemap, shut out AI crawlers.",
  keywords: ["robots.txt", "block crawlers", "disallow", "sitemap", "gptbot", "seo"],
  accepts: {}, processing: "local",
  options: [
    BOOL("blockAll", "Block the whole site", false),
    { kind: "textarea", key: "disallow", label: "Paths to block (one per line)", default: "/admin/\n/cart/", placeholder: "/admin/" },
    { kind: "textarea", key: "allow", label: "Paths to allow inside a blocked path (one per line)", default: "" },
    { kind: "textarea", key: "sitemaps", label: "Sitemap addresses (one per line)", default: "https://useflick.site/sitemap.xml" },
    { kind: "number", key: "crawlDelay", label: "Crawl delay in seconds (0 = none)", default: 0, min: 0, max: 600, step: 1 },
    BOOL("blockAi", `Block AI crawlers (${AI_CRAWLERS.slice(0, 3).join(", ")} and ${AI_CRAWLERS.length - 3} more)`, false),
  ],
  example: { options: {} },
  async run(_i, o) {
    return guard(() => {
      const text = robotsTxt({ blockAll: optB(o, "blockAll"), disallow: lines(optS(o, "disallow")), allow: lines(optS(o, "allow")), sitemaps: lines(optS(o, "sitemaps")), crawlDelay: optN(o, "crawlDelay"), blockAi: optB(o, "blockAi") });
      return { text, files: [textFile("robots.txt", text)], meta: { note: "Google ignores Crawl-delay. robots.txt asks politely; it does not secure anything." } };
    });
  },
});

export const privacyScanner = defineTool({
  id: "privacy-risk-scanner", name: "Privacy Risk Scanner", category: "security", alsoIn: ["pdf", "business"],
  description: "Finds Aadhaar, PAN, cards, GSTIN, IFSC, emails and phone numbers in text or a PDF before you send it.",
  keywords: ["pii", "aadhaar", "pan", "sensitive data", "privacy check", "before sharing", "card number", "scan pdf"],
  accepts: { text: true, mime: ["application/pdf", "text/"], min: 1, max: 1 }, processing: "local",
  options: [],
  example: { text: "Invoice for Ada. Contact ada@example.com or 98765 43210.\nPAN ABCDE1234F. Card 4111 1111 1111 1111.\nOrder 1234567890123 is not a card." },
  async run(input, _o, ctx) {
    const f = input.files?.[0];
    let hits: PiiHit[] = [], scope = "your text";
    if (f && /pdf$/i.test(f.type + f.name)) {
      const doc = await openPdf(f.bytes, f.name); scope = `${f.name} (${doc.numPages} pages)`; let chars = 0;
      for (let i = 1; i <= doc.numPages; i++) {
        throwIfAborted(ctx);
        const tc = await (await doc.getPage(i)).getTextContent();
        const t = (tc.items as { str?: string; hasEOL?: boolean }[]).map((x) => (x.str ?? "") + (x.hasEOL ? "\n" : " ")).join("");
        chars += t.trim().length; hits.push(...scanPii(t, i)); ctx.onProgress(i / doc.numPages);
      }
      if (!chars) throw new ToolError("This PDF has no text layer, so there is nothing to scan. It is probably a scan; run OCR first.");
    } else {
      const raw = f ? new TextDecoder().decode(f.bytes) : needText(input, "some text"); scope = f?.name ?? scope; hits = scanPii(raw);
    }
    return { text: piiReport(hits, scope), meta: { found: hits.length, risk: hits.length ? "Review before sharing" : "None found" } };
  },
});

export const tranche1Tools: ToolDefinition[] = [subtitleConverter, subtitleResync, jsonToGo, jsonToPython, jsonToSwift, jsonToKotlin, ogTagGenerator, metaTagGenerator, robotsGenerator, privacyScanner];
