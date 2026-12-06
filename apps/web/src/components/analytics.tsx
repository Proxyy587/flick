"use client";
import { useEffect, useState } from "react";
import Script from "next/script";
import { BRAND } from "@/lib/brand";
import { desktop } from "@/lib/platform";

/** Umami page-view stats for the website. Honours Do Not Track. Never loaded in the desktop app or on localhost (dev and test builds). */
export function Analytics() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const local = /^(localhost|127\.|\[::1\]|.*\.local)/.test(location.hostname);
    setOn(!!BRAND.umami.id && !desktop() && !local);
  }, []);
  return on ? <Script defer src={BRAND.umami.src} data-website-id={BRAND.umami.id} data-do-not-track="true" /> : null;
}
