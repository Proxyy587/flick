"use client";
import { useEffect, useState } from "react";
import { BRAND } from "./brand";

/** Installers the site can link to directly. Resolved from the latest GitHub release so no version is hard-coded. */
export type Installer = "macArm" | "macIntel" | "windows" | "linux";
export type Links = Partial<Record<Installer, string>> & { version?: string };

const API = `${BRAND.repo.replace("https://github.com/", "https://api.github.com/repos/")}/releases/latest`;
export const RELEASES_URL = `${BRAND.repo}/releases/latest`;
const KEY = "flick-release-v1";

const PICK: [Installer, RegExp][] = [
  ["macArm", /_aarch64\.dmg$/],
  ["macIntel", /_x64\.dmg$/],
  ["windows", /_x64-setup\.exe$/],
  ["linux", /\.AppImage$/],
];

function parse(r: { tag_name?: string; assets?: { name: string; browser_download_url: string }[] }): Links {
  const out: Links = { version: r.tag_name?.replace(/^v/, "") };
  for (const [k, re] of PICK) { const a = r.assets?.find((x) => re.test(x.name)); if (a) out[k] = a.browser_download_url; }
  return out;
}

/** Direct installer URLs for the newest release. Empty until loaded; callers fall back to the releases page. */
export function useInstallers(): Links {
  const [links, setLinks] = useState<Links>({});
  useEffect(() => {
    let live = true;
    try { const c = sessionStorage.getItem(KEY); if (c) { setLinks(JSON.parse(c)); return; } } catch { /* storage blocked */ }
    fetch(API, { headers: { Accept: "application/vnd.github+json" } })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j) => { const l = parse(j); if (live) setLinks(l); try { sessionStorage.setItem(KEY, JSON.stringify(l)); } catch { /* ignore */ } })
      .catch(() => { /* keep the releases-page fallback */ });
    return () => { live = false; };
  }, []);
  return links;
}

/** Best installer for this OS. Macs default to Apple silicon; the Intel build is offered next to it. */
export function pick(links: Links, os: "macos" | "windows" | "linux"): string {
  const u = os === "macos" ? links.macArm : os === "windows" ? links.windows : links.linux;
  return u ?? RELEASES_URL;
}
