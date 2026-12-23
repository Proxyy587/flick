import { expect, it } from "vitest";
import { diskBytes } from "./format";
it("disk sizes read like Finder's", () => { expect([0, 999, 1500, 12e6, 1.25e9, 999.6e6, 374e9, 2.5e12].map(diskBytes)).toEqual(["0 B", "999 B", "2 KB", "12 MB", "1.3 GB", "1 GB", "374 GB", "2.5 TB"]); });
