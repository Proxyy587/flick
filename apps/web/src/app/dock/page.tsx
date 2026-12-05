import { Dock } from "@/components/dock";
import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
export const metadata: Metadata = { title: { absolute: `Dock | ${BRAND.name}` }, robots: { index: false, follow: false } };
export default function Page() { return <Dock />; }
