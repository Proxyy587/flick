import { EditorSurface } from "@/components/editor-surface";
import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
export const metadata: Metadata = { title: { absolute: `Editor | ${BRAND.name}` }, robots: { index: false, follow: false } };
export default function Page() { return <EditorSurface />; }
