import { Launcher } from "@/components/launcher";
import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
export const metadata: Metadata = { title: { absolute: `Quick launcher | ${BRAND.name}` }, robots: { index: false, follow: false } };
export default function Page() { return <Launcher />; }
