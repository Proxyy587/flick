import { Settings } from "@/components/pages";
import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
export const metadata: Metadata = { title: { absolute: `Settings | ${BRAND.name}` }, robots: { index: false, follow: false } };
export default function Page() { return <Settings />; }
