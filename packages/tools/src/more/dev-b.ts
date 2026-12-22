import { ToolError, type ToolDefinition } from "@flick/core";
import { base64ToBytes, defineTool, needText, optB, optN, optS } from "../util";
import { unsafeNumber } from "../developer";
import { devBCurlTools } from "./dev-b-curl";
import { devBMarkupTools } from "./dev-b-markup";
import { devBNetTools } from "./dev-b-net";
import { devBRefTools } from "./dev-b-ref";
import { devBTextTools } from "./dev-b-text";

/* ================= JWT signer ================= */

export type JwtAlg = "HS256" | "HS384" | "HS512" | "RS256" | "ES256";

const b64url = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const utf8 = (s: string) => new TextEncoder().encode(s);

function pemToDer(pem: string): Uint8Array {
  if (/BEGIN (RSA|EC) PRIVATE KEY/.test(pem)) throw new ToolError("This key is in the older format. Convert it with: openssl pkcs8 -topk8 -nocrypt -in key.pem -out key-pkcs8.pem");
  if (/ENCRYPTED/.test(pem)) throw new ToolError("This key is password protected. Remove the password first, then paste it.");
  const m = /-----BEGIN PRIVATE KEY-----([\s\S]+?)-----END PRIVATE KEY-----/.exec(pem);
  if (!m) throw new ToolError("Paste a private key that starts with -----BEGIN PRIVATE KEY----- (PKCS#8).");
  try { return base64ToBytes(m[1]!.replace(/\s+/g, "")); } catch { throw new ToolError("The private key text is not valid base64."); }
}

export async function signJwt(payload: Record<string, unknown>, alg: JwtAlg, key: string, extraHeader: Record<string, unknown> = {}): Promise<string> {
  const header = { alg, typ: "JWT", ...extraHeader };
  const data = `${b64url(utf8(JSON.stringify(header)))}.${b64url(utf8(JSON.stringify(payload)))}`;
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new ToolError("This browser cannot do the cryptography needed to sign.");
  let sig: ArrayBuffer;
  try {
    if (alg.startsWith("HS")) {
      if (!key) throw new ToolError("Enter the secret used to sign the token.");
      const hash = `SHA-${alg.slice(2)}`;
      const k = await subtle.importKey("raw", utf8(key), { name: "HMAC", hash }, false, ["sign"]);
      sig = await subtle.sign("HMAC", k, utf8(data));
    } else if (alg === "RS256") {
      const k = await subtle.importKey("pkcs8", pemToDer(key) as BufferSource, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
      sig = await subtle.sign("RSASSA-PKCS1-v1_5", k, utf8(data));
    } else {
      const k = await subtle.importKey("pkcs8", pemToDer(key) as BufferSource, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
      sig = await subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, utf8(data));
    }
  } catch (e) {
    if (e instanceof ToolError) throw e;
    throw new ToolError(`That key does not work for ${alg}. Check it is the right kind of private key.`);
  }
  return `${data}.${b64url(new Uint8Array(sig))}`;
}

export const jwtSigner = defineTool({
  id: "jwt-signer", name: "JWT Generator / Signer", category: "developer", alsoIn: ["security"],
  description: "Sign a JSON payload into a JWT with HS256, HS384, HS512, RS256 or ES256.",
  keywords: ["jwt", "sign", "token", "generate", "hs256", "rs256", "es256", "bearer"],
  accepts: { text: true, mime: ["application/json"] }, processing: "local",
  options: [
    { kind: "select", key: "alg", label: "Algorithm", default: "HS256", options: [
      { value: "HS256", label: "HS256 (shared secret)" }, { value: "HS384", label: "HS384 (shared secret)" }, { value: "HS512", label: "HS512 (shared secret)" },
      { value: "RS256", label: "RS256 (RSA private key)" }, { value: "ES256", label: "ES256 (P-256 private key)" }] },
    { kind: "textarea", key: "key", label: "Secret, or private key in PEM (PKCS#8)", default: "", placeholder: "your-256-bit-secret" },
    { kind: "boolean", key: "iat", label: "Add issued-at (iat) now", default: false },
    { kind: "number", key: "expMinutes", label: "Expire after this many minutes (0 = never)", default: 0, min: 0, max: 5256000 },
    { kind: "text", key: "kid", label: "Key ID (kid), optional", default: "" },
  ],
  async run(input, o) {
    const src = needText(input, "a JSON payload");
    let payload: unknown;
    try { payload = JSON.parse(src); } catch (e) { throw new ToolError(`The payload is not valid JSON: ${(e as Error).message}`); }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new ToolError('The payload must be a JSON object, like {"sub":"123"}.');
    const big = unsafeNumber(src);
    if (big) throw new ToolError(`${big.slice(0, 30)} is too large to keep exactly, so the token would carry a different number. Put it in quotes.`);
    const p = { ...(payload as Record<string, unknown>) };
    const now = Math.floor(Date.now() / 1000);
    if (optB(o, "iat") && p.iat === undefined) p.iat = now;
    if (optN(o, "expMinutes") > 0 && p.exp === undefined) p.exp = now + Math.round(optN(o, "expMinutes") * 60);
    const kid = optS(o, "kid").trim();
    const alg = optS(o, "alg") as JwtAlg;
    const text = await signJwt(p, alg, optS(o, "key").trim(), kid ? { kid } : {});
    const bytes = utf8(optS(o, "key").trim()).length, need = Number(alg.slice(2)) / 8;
    const weak: Record<string, string> = alg.startsWith("HS") && bytes < need ? { warning: `Short secret (${bytes} bytes). ${alg} expects at least ${need} random bytes; short secrets can be guessed.` } : {};
    return { text, meta: { algorithm: alg, length: `${text.length} chars`, ...weak } };
  },
});

export const devBTools: ToolDefinition[] = [
  ...devBCurlTools, ...devBRefTools, ...devBTextTools, ...devBMarkupTools, jwtSigner, ...devBNetTools,
];
