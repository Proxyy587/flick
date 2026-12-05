import { describe, expect, it } from "vitest";
import { ToolError } from "@gizmobit/core";
import { noopCtx } from "../util";
import { WORDS } from "./security-words";
import * as S from "./security";

const run = (t: { run: (i: any, o: any, c: any) => Promise<any> }, input: any, o: Record<string, any> = {}) => t.run(input, o, noopCtx());
const defaults = (t: { options: any[] }) => Object.fromEntries(t.options.map((x) => [x.key, x.default]));
const runDef = (t: any, input: any = {}, o: Record<string, any> = {}) => run(t, input, { ...defaults(t), ...o });
const hexBytes = (h: string) => Uint8Array.from(h.match(/../g)!.map((x) => parseInt(x, 16)));
const ascii = (s: string) => new TextEncoder().encode(s);

describe("passphrase generator", () => {
  it("has a big unique word list", () => {
    expect(WORDS.length).toBeGreaterThanOrEqual(1000);
    expect(new Set(WORDS).size).toBe(WORDS.length);
  });
  it("makes the requested words and reports entropy", async () => {
    const r = await runDef(S.passphraseGenerator, {}, { words: 6, count: 3, separator: "dot" });
    const lines = r.text.split("\n");
    expect(lines).toHaveLength(3);
    for (const l of lines) { expect(l.split(".")).toHaveLength(6); l.split(".").forEach((w: string) => expect(WORDS).toContain(w)); }
    expect(r.meta["entropy (bits)"]).toBe(Math.round(6 * Math.log2(WORDS.length)));
  });
  it("capitalises and adds a number on request", async () => {
    const r = await runDef(S.passphraseGenerator, {}, { count: 1, capitalize: true, addNumber: true });
    expect(r.text).toMatch(/^[A-Z]/);
    expect(r.text).toMatch(/\d/);
  });
});

describe("random string generator", () => {
  it("respects length, count and custom characters", async () => {
    const r = await runDef(S.randomStringGenerator, {}, { length: 40, count: 4, custom: "ACGT" });
    const lines = r.text.split("\n");
    expect(lines).toHaveLength(4);
    lines.forEach((l: string) => expect(l).toMatch(/^[ACGT]{40}$/));
  });
  it("uses selected sets and fails with none", async () => {
    const r = await runDef(S.randomStringGenerator, {}, { length: 50, count: 1, lower: false, upper: false, digits: true });
    expect(r.text).toMatch(/^\d{50}$/);
    await expect(runDef(S.randomStringGenerator, {}, { lower: false, upper: false, digits: false, symbols: false })).rejects.toThrow(ToolError);
  });
  it("randomIndex stays in range", () => {
    for (let i = 0; i < 200; i++) { const n = S.randomIndex(7); expect(n).toBeGreaterThanOrEqual(0); expect(n).toBeLessThan(7); }
  });
});

describe("random hex / base64 / pin", () => {
  it("hex has the right shape", async () => {
    const r = await runDef(S.randomHexGenerator, {}, { bytes: 8, count: 2, upper: true, sep: ":" });
    r.text.split("\n").forEach((l: string) => expect(l).toMatch(/^([0-9A-F]{2}:){7}[0-9A-F]{2}$/));
  });
  it("formats known bytes", () => {
    const b = Uint8Array.of(251, 255, 254);
    expect(S.formatKey(b, "base64", true)).toBe("+//+");
    expect(S.formatKey(b, "base64url", true)).toBe("-__-");
    expect(S.formatKey(Uint8Array.of(1, 2), "base64", false)).toBe("AQI");
    expect(S.formatKey(Uint8Array.of(1, 2), "base64", true)).toBe("AQI=");
    expect(S.formatKey(b, "hex", true)).toBe("fbfffe");
  });
  it("base64 tool length matches bytes", async () => {
    const r = await runDef(S.randomBase64KeyGenerator, {}, { bytes: 32, count: 1, format: "base64url" });
    expect(r.text).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
  it("pins are digits and weak ones are rejected", async () => {
    const r = await runDef(S.pinGenerator, {}, { length: 4, count: 50 });
    r.text.split("\n").forEach((p: string) => { expect(p).toMatch(/^\d{4}$/); expect(S.isWeakPin(p)).toBe(false); });
    for (const w of ["1111", "1234", "4321", "1212", "123123", "0000"]) expect(S.isWeakPin(w)).toBe(true);
    expect(S.isWeakPin("4821")).toBe(false);
  });
});

describe("token inspector", () => {
  const mk = (payload: object, header: object = { alg: "HS256", typ: "JWT" }) => {
    const e = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    return `${e(header)}.${e(payload)}.c2ln`;
  };
  it("reports valid, expired and not-yet-valid", () => {
    const t = mk({ sub: "u1", iat: 1000, exp: 2000, nbf: 900 });
    expect(S.inspectToken(t, 1500_000).status).toBe("valid");
    expect(S.inspectToken(t, 3000_000).status).toBe("expired");
    expect(S.inspectToken(mk({ nbf: 5000, exp: 9000 }), 1000_000).status).toBe("not-yet-valid");
    expect(S.inspectToken(t, 1500_000).lines.join("\n")).toContain("1970-01-01T00:33:20.000Z");
  });
  it("honours clock skew", () => {
    const t = mk({ exp: 2000 });
    expect(S.inspectToken(t, 2010_000, 0).status).toBe("expired");
    expect(S.inspectToken(t, 2010_000, 30).status).toBe("valid");
  });
  it("warns about alg none and missing expiry, strips Bearer", () => {
    const r = S.inspectToken("Bearer " + mk({ sub: "x" }, { alg: "none" }), 0);
    expect(r.status).toBe("no-expiry");
    expect(r.warnings.join(" ")).toMatch(/none/);
  });
  it("rejects non-tokens", async () => {
    expect(() => S.inspectToken("abc", 0)).toThrow(ToolError);
    expect(() => S.inspectToken("a.b.c", 0)).toThrow(ToolError);
    await expect(runDef(S.tokenInspector, { text: "  " })).rejects.toThrow(ToolError);
    await expect(runDef(S.tokenInspector, { text: mk({ exp: 1 }) }, { at: "nonsense" })).rejects.toThrow(ToolError);
  });
});

describe("text redactor", () => {
  const text = "Mail ann@example.com or call +1 (415) 555-2671. Card 4111 1111 1111 1111, not 4111 1111 1111 1112. Ask Bob Smith. Date 2024-05-01.";
  it("redacts each kind with labels", async () => {
    const r = await runDef(S.textRedactor, { text }, { style: "label", names: "Bob Smith" });
    expect(r.text).toContain("[EMAIL]");
    expect(r.text).toContain("[PHONE]");
    expect(r.text).toContain("[CARD]");
    expect(r.text).toContain("[NAME]");
    expect(r.text).toContain("4111 1111 1111 1112");
    expect(r.text).toContain("2024-05-01");
    expect(r.meta).toMatchObject({ emails: 1, phones: 1, cards: 1, names: 1 });
  });
  it("block style keeps length and spaces", () => {
    const r = S.redactText("hi ann@x.io!", { cards: false, emails: true, phones: false, names: [] }, "block");
    expect(r.text).toBe("hi ████████!");
  });
  it("luhn", () => { expect(S.luhn("4111111111111111")).toBe(true); expect(S.luhn("4111111111111112")).toBe(false); });
  it("fails on empty input", async () => { await expect(runDef(S.textRedactor, { text: "" })).rejects.toThrow(ToolError); });
});

/* build a small JPEG with EXIF (little-endian TIFF) for the EXIF tools */
function tiff(): Uint8Array {
  const buf = new Uint8Array(512), dv = new DataView(buf.buffer);
  const ents: Record<number, [number, number, number, number | string]>[] = [];
  void ents;
  let heap = 200;
  const putStr = (s: string) => { const at = heap; buf.set(ascii(s + "\0"), at); heap += s.length + 1; return at; };
  const putRat = (list: [number, number][]) => { const at = heap; list.forEach(([n, d], i) => { dv.setUint32(at + i * 8, n, true); dv.setUint32(at + i * 8 + 4, d, true); }); heap += list.length * 8; return at; };
  buf.set([0x49, 0x49, 0x2a, 0], 0); dv.setUint32(4, 8, true);
  const ifd = (off: number, es: [number, number, number, number][]) => { dv.setUint16(off, es.length, true); es.forEach(([tag, type, count, val], i) => { const e = off + 2 + i * 12; dv.setUint16(e, tag, true); dv.setUint16(e + 2, type, true); dv.setUint32(e + 4, count, true); if (type === 3 && count === 1) dv.setUint16(e + 8, val, true); else dv.setUint32(e + 8, val, true); }); };
  const make = putStr("Acme"), model = putStr("Cam 9"), taken = putStr("2024:05:01 10:20:30"), latRef = putStr("N").valueOf();
  void latRef;
  const lat = putRat([[37, 1], [46, 1], [30, 1]]), lon = putRat([[122, 1], [25, 1], [0, 1]]);
  const fnum = putRat([[18, 10]]);
  // IFD0 at 8: Make, Model, Orientation, ExifIFD, GPS
  ifd(8, [[0x010f, 2, 5, make], [0x0110, 2, 6, model], [0x0112, 3, 1, 6], [0x8769, 4, 1, 100], [0x8825, 4, 1, 140]]);
  ifd(100, [[0x9003, 2, 20, taken], [0x829d, 5, 1, fnum]]);
  // GPS: refs stored inline (2 bytes "N\0", "W\0")
  dv.setUint16(140, 4, true);
  const g = (i: number, tag: number, type: number, count: number) => { const e = 142 + i * 12; dv.setUint16(e, tag, true); dv.setUint16(e + 2, type, true); dv.setUint32(e + 4, count, true); return e + 8; };
  buf[g(0, 1, 2, 2)] = 0x4e; buf[g(1, 2, 5, 3)] = 0; dv.setUint32(142 + 12 + 8, lat, true);
  buf[g(2, 3, 2, 2)] = 0x57; dv.setUint32(g(3, 4, 5, 3), lon, true);
  return buf.slice(0, heap);
}
function jpeg(): Uint8Array {
  const t = tiff(), exifBody = new Uint8Array([...ascii("Exif\0\0"), ...t]);
  const seg = (m: number, body: Uint8Array) => new Uint8Array([0xff, m, (body.length + 2) >> 8, (body.length + 2) & 255, ...body]);
  const xmp = ascii("http://ns.adobe.com/xap/1.0/\0<x/>");
  const parts = [Uint8Array.of(0xff, 0xd8), seg(0xe0, ascii("JFIF\0\x01\x01\0\0\x01\0\x01\0\0")), seg(0xe1, exifBody), seg(0xe1, xmp), seg(0xfe, ascii("secret note")), seg(0xdb, new Uint8Array(65)), Uint8Array.of(0xff, 0xda, 0, 4, 0, 0, 1, 2, 3, 0xff, 0xd9)];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

describe("exif viewer", () => {
  it("reads camera, time and GPS", () => {
    const r = S.parseExif(jpeg());
    const f = (n: string) => r.fields.find((x) => x.name === n)?.value;
    expect(f("Make")).toBe("Acme");
    expect(f("Model")).toBe("Cam 9");
    expect(f("Taken")).toBe("2024:05:01 10:20:30");
    expect(f("Aperture")).toBe("f/1.8");
    expect(f("Orientation")).toBe("Rotated 90° right");
    expect(r.gps!.lat).toBeCloseTo(37.775, 4);
    expect(r.gps!.lon).toBeCloseTo(-122.416667, 4);
    expect(S.formatExif(r)).toContain("What this photo gives away");
  });
  it("handles photos without EXIF and rejects non-JPEG", async () => {
    expect(S.parseExif(Uint8Array.of(0xff, 0xd8, 0xff, 0xd9)).found).toBe(false);
    await expect(runDef(S.exifViewer, { files: [{ name: "a.png", type: "image/png", size: 4, bytes: Uint8Array.of(0x89, 0x50, 0x4e, 0x47) }] })).rejects.toThrow(/not a JPEG/);
    await expect(runDef(S.exifViewer, { files: [] })).rejects.toThrow(ToolError);
  });
});

describe("exif remover", () => {
  it("removes EXIF, XMP, comments and GPS but keeps the image data", async () => {
    const j = jpeg();
    const r = await runDef(S.exifRemover, { files: [{ name: "holiday.jpg", type: "image/jpeg", size: j.length, bytes: j }] }, { keepOrientation: false });
    const out = r.files[0];
    expect(out.name).toBe("holiday-clean.jpg");
    expect(S.parseExif(out.bytes).found).toBe(false);
    const s = new TextDecoder("latin1").decode(out.bytes);
    expect(s).not.toContain("Acme"); expect(s).not.toContain("xap"); expect(s).not.toContain("secret note");
    expect(s).toContain("JFIF");
    expect([...out.bytes.slice(-11)]).toEqual([0xff, 0xda, 0, 4, 0, 0, 1, 2, 3, 0xff, 0xd9]);
    expect(r.meta["photos with GPS"]).toBe(1);
  });
  it("can keep only the rotation", () => {
    const j = jpeg();
    const r = S.stripJpegMetadata(j, { keepOrientation: true, removeAll: true });
    const p = S.parseExif(r.bytes);
    expect(p.fields.map((f) => f.name)).toEqual(["Orientation"]);
    expect(p.gps).toBeUndefined();
  });
  it("rejects non-JPEG and damaged files", () => {
    expect(() => S.stripJpegMetadata(ascii("hello"), { keepOrientation: true, removeAll: true })).toThrow(ToolError);
    expect(() => S.stripJpegMetadata(Uint8Array.of(0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 1), { keepOrientation: true, removeAll: true })).toThrow(ToolError);
  });
});

describe("encrypt / decrypt file", () => {
  it("round-trips bytes and the file name", async () => {
    const data = Uint8Array.from({ length: 1000 }, (_, i) => i % 256);
    const enc = await S.encryptBytes(data, "notes.bin", "hunter2");
    expect([...enc.slice(0, 7)]).toEqual([...ascii("GZBXENC")]);
    expect(new DataView(enc.buffer).getUint32(8)).toBeGreaterThanOrEqual(210_000);
    const dec = await S.decryptBytes(enc, "hunter2");
    expect(dec.name).toBe("notes.bin");
    expect([...dec.data]).toEqual([...data]);
  });
  it("fails with the wrong password, tampering, or foreign files", async () => {
    const enc = await S.encryptBytes(ascii("secret"), "a.txt", "pw");
    await expect(S.decryptBytes(enc, "nope")).rejects.toThrow(/Wrong password/);
    const bad = enc.slice(); bad[bad.length - 1]! ^= 1;
    await expect(S.decryptBytes(bad, "pw")).rejects.toThrow(/Wrong password/);
    const hdr = enc.slice(); hdr[12]! ^= 1;
    await expect(S.decryptBytes(hdr, "pw")).rejects.toThrow(ToolError);
    await expect(S.decryptBytes(ascii("not encrypted at all, just text, long enough to pass"), "pw")).rejects.toThrow(/not a file made/);
  });
  it("tools work end to end", async () => {
    const f = { name: "../evil.txt", type: "text/plain", size: 5, bytes: ascii("hello") };
    const e = await runDef(S.encryptFile, { files: [f] }, { password: "pw" });
    expect(e.files[0].name).toBe(".._evil.txt.enc".replace(/^\.+/, ""));
    const d = await runDef(S.decryptFile, { files: [{ name: "x.enc", type: "", size: 1, bytes: e.files[0].bytes }] }, { password: "pw" });
    expect(new TextDecoder().decode(d.files[0].bytes)).toBe("hello");
    expect(d.files[0].name).not.toContain("/");
    await expect(runDef(S.encryptFile, { files: [f] }, { password: "" })).rejects.toThrow(ToolError);
    await expect(runDef(S.decryptFile, { files: [] }, { password: "pw" })).rejects.toThrow(ToolError);
  });
});

describe("TOTP", () => {
  const k1 = ascii("12345678901234567890"), k256 = ascii("12345678901234567890123456789012"), k512 = ascii("1234567890123456789012345678901234567890123456789012345678901234");
  it("matches RFC 6238 test vectors", async () => {
    expect(await S.totp(k1, 59, { digits: 8 })).toBe("94287082");
    expect(await S.totp(k1, 1111111109, { digits: 8 })).toBe("07081804");
    expect(await S.totp(k1, 20000000000, { digits: 8 })).toBe("65353130");
    expect(await S.totp(k256, 59, { digits: 8, algo: "SHA-256" })).toBe("46119246");
    expect(await S.totp(k512, 59, { digits: 8, algo: "SHA-512" })).toBe("90693936");
  });
  it("decodes base32", () => {
    expect(new TextDecoder().decode(S.base32Decode("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"))).toBe("12345678901234567890");
    expect(() => S.base32Decode("not-valid-1!")).toThrow(ToolError);
  });
  it("tool takes a secret, an otpauth link and a fixed time", async () => {
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    const r = await runDef(S.totpGenerator, { text: secret }, { at: "59", digits: 8 });
    expect(r.meta.code).toBe("94287082");
    expect(r.text).toContain("Expires in: 1 s");
    const l = await runDef(S.totpGenerator, { text: `otpauth://totp/Acme:ann@x.io?secret=${secret}&digits=8&issuer=Acme` }, { at: "59" });
    expect(l.meta.code).toBe("94287082");
    expect(l.text).toContain("Acme / ann@x.io");
  });
  it("rejects bad input", async () => {
    await expect(runDef(S.totpGenerator, { text: "otpauth://hotp/x?secret=ABCDEFGHIJ" })).rejects.toThrow(/counter/);
    await expect(runDef(S.totpGenerator, { text: "ABC" })).rejects.toThrow(/too short/);
    await expect(runDef(S.totpGenerator, { text: "" })).rejects.toThrow(ToolError);
  });
});

describe("key pairs", () => {
  it("ECDSA P-256 gives PEM and JWK that import back", async () => {
    const k = await S.generateKeyPair("ecdsa-p256");
    expect(k.privatePem).toMatch(/^-----BEGIN PRIVATE KEY-----\n/);
    expect(k.publicPem).toMatch(/-----END PUBLIC KEY-----$/);
    expect(k.privateJwk.crv).toBe("P-256");
    const priv = await crypto.subtle.importKey("pkcs8", k.privateDer as BufferSource, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    const pub = await crypto.subtle.importKey("spki", k.publicDer as BufferSource, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, priv, ascii("hi"));
    expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, sig, ascii("hi"))).toBe(true);
  });
  it("Ed25519 tool output in both formats", async () => {
    const r = await runDef(S.keyPairGenerator, {}, { algo: "ed25519", format: "both" });
    expect(r.text).toContain("BEGIN PRIVATE KEY");
    expect(r.text).toContain('"kty": "OKP"');
  });
  it("rejects an unknown key type", async () => { await expect(runDef(S.keyPairGenerator, {}, { algo: "des" })).rejects.toThrow(ToolError); });
});

describe("RSA key generator", () => {
  it("makes a 2048-bit pair in PKCS#8 and converts to PKCS#1", async () => {
    const a = await runDef(S.rsaKeyGenerator, {}, { bits: "2048", form: "pkcs8" });
    expect(a.text).toContain("BEGIN PRIVATE KEY");
    const b = await runDef(S.rsaKeyGenerator, {}, { bits: "2048", form: "pkcs1" });
    expect(b.text).toContain("BEGIN RSA PRIVATE KEY");
    expect(b.text).toContain("BEGIN RSA PUBLIC KEY");
    const der = Uint8Array.from(atob(b.text.split("-----")[2]!.replace(/\s/g, "")), (c) => c.charCodeAt(0));
    expect(der[0]).toBe(0x30);
    const k = await S.generateKeyPair("rsa-2048");
    const pk1 = S.pkcs8ToPkcs1(k.privateDer);
    expect(pk1.length).toBeLessThan(k.privateDer.length);
    expect(pk1[0]).toBe(0x30);
    const pub1 = S.spkiToPkcs1(k.publicDer);
    expect(pub1.length).toBeLessThan(k.publicDer.length);
    expect(k.publicJwk.n!.length).toBeGreaterThan(300);
  }, 60_000);
  it("rejects odd sizes", async () => { await expect(runDef(S.rsaKeyGenerator, {}, { bits: "512" })).rejects.toThrow(ToolError); });
});

describe("SSH key generator", () => {
  it("serialises the OpenSSH format deterministically", () => {
    const seed = hexBytes("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60");
    const pub = hexBytes("d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a");
    const k = S.buildOpenSshEd25519(seed, pub, "test@gizmobit", 0x01020304);
    expect(k.publicLine.startsWith("ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI")).toBe(true);
    expect(k.publicLine.endsWith(" test@gizmobit")).toBe(true);
    const body = k.privatePem.split("\n").slice(1, -2).join("");
    const raw = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
    expect(new TextDecoder().decode(raw.slice(0, 14))).toBe("openssh-key-v1");
    expect(k.privatePem).toMatch(/^-----BEGIN OPENSSH PRIVATE KEY-----\n[\s\S]+\n-----END OPENSSH PRIVATE KEY-----\n$/);
  });
  it("tool returns both files and a fingerprint", async () => {
    const r = await runDef(S.sshKeyGenerator, {}, { comment: "me@here" });
    expect(r.files.map((f: any) => f.name)).toEqual(["id_ed25519", "id_ed25519.pub"]);
    expect(r.meta.fingerprint).toMatch(/^SHA256:[A-Za-z0-9+/]{43}$/);
  });
  it("rejects wrong sizes", () => { expect(() => S.buildOpenSshEd25519(new Uint8Array(5), new Uint8Array(32), "")).toThrow(ToolError); });
});

describe("batch shape", () => {
  it("has unique ids and metadata", () => {
    const ids = S.securityMoreTools.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(15);
    for (const t of S.securityMoreTools) { expect(t.description.length).toBeLessThan(100); expect(t.keywords.length).toBeGreaterThanOrEqual(3); expect(t.processing).toBe("local"); }
  });
});
