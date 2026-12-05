import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { Category } from "@gizmobit/core";
import { ToolIndex } from "@/components/pages";
import { CATEGORY_META, categories } from "@/lib/catalog";

export const dynamicParams = false;
export function generateStaticParams() { return categories.map((category) => ({ category })); }
export async function generateMetadata({ params }: { params: Promise<{ category: string }> }): Promise<Metadata> {
  const c = (await params).category as Category; return CATEGORY_META[c] ? { title: `${CATEGORY_META[c].name} tools`, description: CATEGORY_META[c].blurb } : {};
}
export default async function Page({ params }: { params: Promise<{ category: string }> }) {
  const c = (await params).category as Category;
  if (!CATEGORY_META[c]) notFound();
  return <ToolIndex title={CATEGORY_META[c].name} blurb={CATEGORY_META[c].blurb} category={c} />;
}
