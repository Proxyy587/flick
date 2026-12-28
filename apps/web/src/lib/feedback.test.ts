import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LIMITS as SERVER, POST, sniff, tooMany } from "../../api/feedback";
import { LIMITS, browserName, scrubError } from "./feedback";

const HOOK = "https://discord.com/api/webhooks/123/abc-DEF_9";
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0]);
let ip = 0; const sent = vi.fn();
const post = (fields: Record<string, string>, files: File[] = [], headers: Record<string, string> = {}) => {
  const body = new FormData(); for (const [k, v] of Object.entries(fields)) body.set(k, v); for (const f of files) body.append("files", f, f.name);
  return POST(new Request("https://flick.test/api/feedback/", { method: "POST", body, headers: { origin: "https://flick.test", host: "flick.test", "x-forwarded-for": `10.0.0.${++ip}`, ...headers } }));
};
const payload = () => JSON.parse((sent.mock.calls[0]![1].body as FormData).get("payload_json") as string);

beforeEach(() => { sent.mockReset().mockResolvedValue(new Response("{}", { status: 200 })); vi.stubGlobal("fetch", sent); vi.stubEnv("DISCORD_FEEDBACK_WEBHOOK", HOOK); vi.stubEnv("DISCORD_FEEDBACK_USER_ID", ""); vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("feedback relay", () => {
  it("shares its limits with the form", () => expect(SERVER).toEqual(LIMITS));
  it("passes words, email and files on", async () => {
    const r = await post({ kind: "bug", message: "It broke", email: "a@b.co", page: "/home/", system: "Website" }, [new File([png], "my shot!.gif"), new File(["log"], "a.log")]);
    expect(await r.json()).toEqual({ ok: true }); expect(sent.mock.calls[0]![0]).toBe(`${HOOK}?wait=true`);
    const e = payload().embeds[0]; expect(e.description).toBe("It broke"); expect(e.fields.map((f: { value: string }) => f.value)).toEqual(["a@b.co", "/home/", "Website"]);
    const form = sent.mock.calls[0]![1].body as FormData; expect((form.get("files[0]") as File).name).toBe("my-shot.png"); expect((form.get("files[1]") as File).name).toBe("a.txt");
  });
  it("cannot ping anyone or hide a link", async () => {
    await post({ message: "@everyone [free](https://bad.example)" });
    expect(payload().allowed_mentions).toEqual({ parse: [], users: [] }); expect(payload().embeds[0].description).toBe("@everyone \\[free\\](https://bad.example)"); expect(payload().content).toBeUndefined();
  });
  it("tags only the owner, and only with a real id", async () => {
    vi.stubEnv("DISCORD_FEEDBACK_USER_ID", "123456789012345678"); await post({ message: "hi <@999999999999999999>" });
    expect(payload().content).toBe("<@123456789012345678>"); expect(payload().allowed_mentions).toEqual({ parse: [], users: ["123456789012345678"] });
    sent.mockClear(); vi.stubEnv("DISCORD_FEEDBACK_USER_ID", "@everyone"); await post({ message: "hi" }); expect(payload().content).toBeUndefined();
  });
  it("turns away empty, oversized and wrong input", async () => {
    expect((await post({ message: "  " })).status).toBe(400); expect((await post({ message: "x".repeat(LIMITS.message + 1) })).status).toBe(400);
    expect((await post({ message: "hi", email: "nope" })).status).toBe(400); expect((await post({ message: "hi" }, [new File([new Uint8Array([0x4d, 0x5a, 0, 0])], "a.png")])).status).toBe(400);
    expect((await post({ message: "hi" }, [new File(["a".repeat(LIMITS.bytes + 1)], "a.txt")])).status).toBe(413); expect((await post({ message: "hi" }, Array.from({ length: 5 }, () => new File(["a"], "a.txt")))).status).toBe(400);
    expect(sent).not.toHaveBeenCalled();
  });
  it("answers only Flick, and lets the app read the answer", async () => {
    expect((await post({ message: "hi" }, [], { origin: "https://evil.example" })).status).toBe(403); expect((await post({ message: "hi" }, [], { origin: "null" })).status).toBe(403);
    const r = await post({ message: "hi" }, [], { origin: "tauri://localhost" }); expect(r.status).toBe(200); expect(r.headers.get("access-control-allow-origin")).toBe("tauri://localhost");
  });
  it("quietly drops bots", async () => { expect((await post({ message: "hi", website: "x" })).status).toBe(200); expect(sent).not.toHaveBeenCalled(); });
  it("says so when it is not set up or Discord fails, without leaking the address", async () => {
    vi.stubEnv("DISCORD_FEEDBACK_WEBHOOK", "https://evil.example/x"); expect((await post({ message: "hi" })).status).toBe(503); vi.stubEnv("DISCORD_FEEDBACK_WEBHOOK", HOOK);
    sent.mockResolvedValue(new Response("no", { status: 404 })); const r = await post({ message: "hi" }); expect(r.status).toBe(502); expect(await r.text()).not.toContain("webhooks");
    sent.mockRejectedValue(new Error(HOOK)); expect((await post({ message: "hi" })).status).toBe(502); expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("abc-DEF");
  });
  it("slows down repeats", () => { for (let i = 0; i < 5; i++) expect(tooMany("me", 1000 + i)).toBe(false); expect(tooMany("me", 2000)).toBe(true); expect(tooMany("me", 2000 + 11 * 60_000)).toBe(false); });
  it("knows a file by its contents", () => { expect(sniff(png)?.ext).toBe("png"); expect(sniff(new TextEncoder().encode("héllo"))?.ext).toBe("txt"); expect(sniff(new Uint8Array([1, 0, 2]))).toBeNull(); expect(sniff(new Uint8Array())).toBeNull(); });
  it("names browsers", () => expect(browserName("Mozilla/5.0 Chrome/140.0 Safari/537.36 Edg/140.0")).toBe("Edge 140"));
});

describe("what an error report says", () => {
  it("leaves out file names, quoted text and anything the person typed", () => {
    expect(scrubError("salary of maria.pdf could not be read as a PDF.", [], ["salary of maria.pdf"])).toBe("[file] could not be read as a PDF.");
    expect(scrubError("b.pdf could not be read.", [], ["b.pdf"])).toBe("[file] could not be read.");
    const typed = "Filter Coffee | two | 40\nBun | 1 | 30", s = scrubError('Line 1 (Filter Coffee): the quantity "two" must be a number above zero. Coffee!', [typed], []);
    expect(s).not.toMatch(/coffee|filter|two/i); expect(s).toContain("must be"); expect(s).toContain("number above zero");
    expect(scrubError("Unexpected token secret123 at line 4", ['{"a": secret123}'], [])).not.toContain("secret123");
  });
  it("tells the channel which tool, when the form was opened from one", async () => {
    await post({ message: "hi", tool: "Merge PDF", error: "could not be read" }); expect(payload().embeds[0].fields.map((f: { name: string }) => f.name)).toEqual(["Tool", "Message shown"]);
  });
});
