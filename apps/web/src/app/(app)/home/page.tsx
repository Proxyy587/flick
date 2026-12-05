import { Home } from "@/components/home";
import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
export const metadata: Metadata = { title: { absolute: `Home | ${BRAND.name}` }, robots: { index: false, follow: false } };
export default function Page() { return <Home />; }
