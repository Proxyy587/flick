"use client";
import dynamic from "next/dynamic";
import type { ReactNode } from "react";

/** Tools with a full-screen editor instead of the options form. */
const PdfEditor = dynamic(() => import("./pdf-editor/editor").then((m) => m.PdfEditor), { ssr: false, loading: () => <div className="st st-empty" aria-busy="true" /> });
const LatexEditor = dynamic(() => import("./latex/editor").then((m) => m.LatexEditor), { ssr: false, loading: () => <div className="st st-empty" aria-busy="true" /> });
export const STUDIOS: Record<string, () => ReactNode> = {
  "pdf-editor": () => <PdfEditor />,
  "latex-editor": () => <LatexEditor />,
};
export function StudioFor({ id, children }: { id: string; children: ReactNode }) {
  const s = STUDIOS[id];
  return s ? <>{s()}</> : <>{children}</>;
}
