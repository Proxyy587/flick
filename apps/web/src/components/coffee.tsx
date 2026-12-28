"use client";
import { PixelIcon } from "./pixel";
import { openSupport } from "@/lib/support";

/** The one place Flick asks for support: always in the same spot, never in front of anything. `compact` is the small version for bars with little room. */
export function CoffeeButton({ compact }: { compact?: boolean }) {
  return (
    <button type="button" className={compact ? "coffee-mini" : "side-coffee"} aria-label="Buy me a coffee" title={compact ? "Buy me a coffee" : undefined} onClick={() => void openSupport()}>
      <span className="coffee-cup"><i aria-hidden="true" /><i aria-hidden="true" /><PixelIcon name="coffee" size={compact ? 18 : 22} /></span>
      {!compact && <span>Buy me a coffee<small>Flick is free, made by one person</small></span>}
    </button>
  );
}
