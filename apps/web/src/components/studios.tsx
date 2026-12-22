"use client";
import dynamic from "next/dynamic";
import type { ReactNode } from "react";

/** What a page tells its editor: the keyword-page preset (for example a language) and its own heading and blurb. */
export interface StudioCtx { preset?: Record<string, string | number | boolean>; heading?: string; blurb?: string }
const loading = () => <div className="st st-empty" aria-busy="true" />;
/** Tools with a full-screen editor instead of the options form. */
const PdfEditor = dynamic(() => import("./pdf-editor/editor").then((m) => m.PdfEditor), { ssr: false, loading });
const LatexEditor = dynamic(() => import("./latex/editor").then((m) => m.LatexEditor), { ssr: false, loading });
const StudyApp = dynamic(() => import("./study/app").then((m) => m.StudyApp), { ssr: false, loading });
const InvoiceMaker = dynamic(() => import("./docs/invoice").then((m) => m.InvoiceMaker), { ssr: false, loading });
const ResumeBuilder = dynamic(() => import("./docs/resume").then((m) => m.ResumeBuilder), { ssr: false, loading });
const Recorder = dynamic(() => import("./screenrec/recorder").then((m) => m.Recorder), { ssr: false, loading });
const BgEditor = dynamic(() => import("./bgremove/editor").then((m) => m.BgEditor), { ssr: false, loading });
const OcrEditor = dynamic(() => import("./ocr/editor").then((m) => m.OcrEditor), { ssr: false, loading });
export const STUDIOS: Record<string, (c: StudioCtx) => ReactNode> = {
  "pdf-editor": (c) => <PdfEditor heading={c.heading} blurb={c.blurb} />,
  "latex-editor": (c) => <LatexEditor heading={c.heading} />,
  "flashcard-maker": (c) => <StudyApp heading={c.heading} blurb={c.blurb} />,
  "invoice-generator": (c) => <InvoiceMaker heading={c.heading} blurb={c.blurb} />,
  "resume-builder": (c) => <ResumeBuilder heading={c.heading} blurb={c.blurb} />,
  "screen-recorder": (c) => <Recorder heading={c.heading} blurb={c.blurb} />,
  "background-remover": (c) => <BgEditor heading={c.heading} blurb={c.blurb} />,
  "image-to-text": (c) => <OcrEditor lang={typeof c.preset?.lang === "string" ? c.preset.lang : undefined} heading={c.heading} blurb={c.blurb} />,
};
export function StudioFor({ id, children, ...ctx }: { id: string; children: ReactNode } & StudioCtx) {
  const s = STUDIOS[id];
  return s ? <>{s(ctx)}</> : <>{children}</>;
}
