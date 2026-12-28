import { ToolError } from "@flick/core";
import { base64ToBytes, bytesToBase64, defineTool, needText, optB, optN, optS } from "./util";

const randInt = (max: number) => { const lim = Math.floor(0x100000000 / max) * max; let x: number; do { x = crypto.getRandomValues(new Uint32Array(1))[0]!; } while (x >= lim); return x % max; };

export const passwordGenerator = defineTool({
  id: "password-generator", name: "Password Generator", category: "security",
  description: "Strong random passwords from your browser's secure random source.", keywords: ["password", "random", "secure", "strong"],
  accepts: {}, processing: "local",
  options: [
    { kind: "number", key: "length", label: "Length", default: 20, min: 6, max: 128 },
    { kind: "number", key: "count", label: "How many", default: 5, min: 1, max: 50 },
    { kind: "boolean", key: "upper", label: "A–Z", default: true },
    { kind: "boolean", key: "digits", label: "0–9", default: true },
    { kind: "boolean", key: "symbols", label: "Symbols", default: true },
    { kind: "boolean", key: "ambiguous", label: "Avoid look-alikes (0 O l 1 I)", default: true },
  ],
  async run(_i, o) {
    let lower = "abcdefghijklmnopqrstuvwxyz", upper = "ABCDEFGHIJKLMNOPQRSTUVWXYZ", digits = "0123456789";
    const symbols = "!@#$%^&*()-_=+[]{};:,.?";
    if (optB(o, "ambiguous")) { lower = lower.replace(/l/g, ""); upper = upper.replace(/[OI]/g, ""); digits = digits.replace(/[01]/g, ""); }
    const sets = [lower, ...(optB(o, "upper") ? [upper] : []), ...(optB(o, "digits") ? [digits] : []), ...(optB(o, "symbols") ? [symbols] : [])];
    const len = Math.min(128, Math.max(6, Math.floor(optN(o, "length")))), all = sets.join("");
    const out: string[] = [];
    for (let i = 0; i < Math.min(50, Math.max(1, Math.floor(optN(o, "count")))); i++) {
      const c = sets.map((s) => s[randInt(s.length)]!);
      while (c.length < len) c.push(all[randInt(all.length)]!);
      for (let j = c.length - 1; j > 0; j--) { const k = randInt(j + 1); [c[j], c[k]] = [c[k]!, c[j]!]; }
      out.push(c.join(""));
    }
    const bits = Math.round(len * Math.log2(all.length)), [tone, word] = bits < 50 ? ["bad", "Weak. Make it longer."] as const : bits < 75 ? ["ok", "Good for most accounts."] as const : ["good", "Very strong."] as const;
    return { text: out.join("\n"), meta: { "entropy (bits)": bits }, view: { kind: "list", items: out, tone, note: word } };
  },
});

export const secretKeyGenerator = defineTool({
  id: "secret-key-generator", name: "Secret Key Generator", category: "security", alsoIn: ["developer"],
  description: "Random keys and tokens in hex, Base64 or Base64URL.", keywords: ["secret", "token", "api key", "random", "hex", "bytes"],
  accepts: {}, processing: "local",
  options: [
    { kind: "number", key: "bytes", label: "Bytes", default: 32, min: 8, max: 128 },
    { kind: "select", key: "format", label: "Format", default: "hex", options: [{ value: "hex", label: "Hex" }, { value: "base64", label: "Base64" }, { value: "base64url", label: "Base64URL" }] },
  ],
  async run(_i, o) {
    const b = crypto.getRandomValues(new Uint8Array(Math.min(128, Math.max(8, Math.floor(optN(o, "bytes"))))));
    const f = optS(o, "format");
    const text = f === "hex" ? [...b].map((x) => x.toString(16).padStart(2, "0")).join("") : f === "base64" ? bytesToBase64(b) : bytesToBase64(b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    return { text, meta: { bits: b.length * 8 } };
  },
});

const ITER = 310_000;
async function key(pass: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: salt as BufferSource, iterations: ITER, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
export async function encryptText(text: string, pass: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(pass, salt), new TextEncoder().encode(text)));
  const out = new Uint8Array(1 + 16 + 12 + ct.length);
  out[0] = 1; out.set(salt, 1); out.set(iv, 17); out.set(ct, 29);
  return bytesToBase64(out);
}
export async function decryptText(b64: string, pass: string): Promise<string> {
  let raw: Uint8Array;
  try { raw = base64ToBytes(b64.replace(/\s+/g, "")); } catch { throw new ToolError("That does not look like encrypted text from this tool."); }
  if (raw.length < 30 || raw[0] !== 1) throw new ToolError("That does not look like encrypted text from this tool.");
  try {
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(17, 29) }, await key(pass, raw.slice(1, 17)), raw.slice(29)));
  } catch { throw new ToolError("Wrong password, or the text was changed."); }
}
const passOpt = { kind: "text" as const, key: "password", label: "Password", default: "" };
export const encryptTextTool = defineTool({
  id: "encrypt-text", name: "Encrypt Text", category: "security",
  description: "Lock text with a password using AES-256-GCM. If you forget the password it cannot be recovered.", keywords: ["encrypt", "aes", "lock", "secret", "cipher"],
  accepts: { text: true }, processing: "local", options: [passOpt],
  async run(input, o) {
    if (!optS(o, "password")) throw new ToolError("Choose a password.");
    return { text: await encryptText(needText(input), optS(o, "password")), meta: { cipher: "AES-256-GCM", kdf: `PBKDF2 ${ITER}` } };
  },
});
export const decryptTextTool = defineTool({
  id: "decrypt-text", name: "Decrypt Text", category: "security",
  description: "Unlock text that was encrypted with Encrypt Text.", keywords: ["decrypt", "aes", "unlock", "cipher"],
  accepts: { text: true }, processing: "local", options: [passOpt],
  async run(input, o) {
    if (!optS(o, "password")) throw new ToolError("Enter the password.");
    return { text: await decryptText(needText(input, "the encrypted text"), optS(o, "password")) };
  },
});
export const securityTools = [passwordGenerator, secretKeyGenerator, encryptTextTool, decryptTextTool];
