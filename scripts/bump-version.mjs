// Usage: node scripts/bump-version.mjs patch|minor|major
// Bumps the desktop version everywhere it lives. Push to main afterwards and the release workflow ships it.
import { readFileSync, writeFileSync } from "node:fs";
const kind = process.argv[2];
if (!["patch", "minor", "major"].includes(kind)) { console.error("Usage: bump-version.mjs patch|minor|major"); process.exit(1); }
const conf = "apps/desktop/src-tauri/tauri.conf.json", cargo = "apps/desktop/src-tauri/Cargo.toml", pkg = "apps/desktop/package.json";
const [a, b, c] = JSON.parse(readFileSync(conf, "utf8")).version.split(".").map(Number);
const next = kind === "major" ? `${a + 1}.0.0` : kind === "minor" ? `${a}.${b + 1}.0` : `${a}.${b}.${c + 1}`;
const sub = (f, re, to) => writeFileSync(f, readFileSync(f, "utf8").replace(re, to));
sub(conf, /"version": "[^"]+"/, `"version": "${next}"`);
sub(cargo, /^version = "[^"]+"/m, `version = "${next}"`);
sub(pkg, /"version": "[^"]+"/, `"version": "${next}"`);
console.log(`Desktop version is now ${next}. ${kind === "major" ? "Major: users will be asked before it installs." : "Users get this silently."}`);
