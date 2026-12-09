import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadFonts } from "./pdf";

/** Loads the real font files from the web app's public folder. Tests only. */
const dir = fileURLToPath(new URL("../../../../apps/web/public/fonts/noto/", import.meta.url));
let cached: ReturnType<typeof loadFonts> | null = null;
export const testFonts = () => (cached ??= loadFonts(async (f) => new Uint8Array(readFileSync(dir + f))));
