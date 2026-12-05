"use client";
import { useEffect, useRef } from "react";

/** One gentle fade-up the first time the element enters the viewport. Does nothing under reduced motion. */
export function Reveal({ as: Tag = "div", className, children, ...rest }: { as?: "div" | "section" | "article" | "header" | "p"; className?: string; children: React.ReactNode } & React.HTMLAttributes<HTMLElement>) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.reducedMotion === "true";
    if (reduced || !("IntersectionObserver" in window)) { el.dataset.in = "1"; return; }
    el.dataset.rv = "1";
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { el.dataset.in = "1"; io.disconnect(); } }, { rootMargin: "0px 0px -8% 0px" });
    io.observe(el); return () => io.disconnect();
  }, []);
  const T = Tag as React.ElementType;
  return <T ref={ref} className={className} {...rest}>{children}</T>;
}
