import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { BRAND } from "./brand";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8"), from = (s: string, mark: string) => s.slice(s.indexOf(mark));
it("the licence on the site is the one in the repository", () => { expect(from(read("../../public/license.txt"), "## Summary")).toBe(from(read("../../../../LICENSE.md"), "## Summary")); });
it("names the address the site is served from, not the one that redirects", () => { expect(BRAND.site).toBe("https://www.useflick.site"); });
