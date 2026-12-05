import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ToolView } from "@/components/tool-view";
import { CATEGORY_META, getTool, tools } from "@/lib/catalog";

export const dynamicParams = false;
export function generateStaticParams() { return tools.map((t) => ({ id: t.id })); }
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const t = getTool((await params).id);
  return t ? { title: t.name, description: `${t.description} Free, in your browser or desktop app. Files stay on your device.` } : {};
}
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const t = getTool((await params).id);
  if (!t) notFound();
  const formats = (t.accepts.mime ?? []).map((m) => m.split("/")[1]).join(", ");
  return (<>
    <ToolView id={t.id} />
    <section className="page stack gap-3" style={{ paddingTop: 0 }} aria-label="About this tool">
      <h2 className="section-title">About {t.name}</h2>
      <p className="muted">{t.description} It is part of the {CATEGORY_META[t.category].name} tools.
        {t.processing === "local" ? " Everything runs on your device; the files you choose are read in memory and are not uploaded." : " This tool needs the network."}
        {formats ? ` Works with ${formats.toUpperCase()}.` : ""}</p>
    </section>
  </>);
}
