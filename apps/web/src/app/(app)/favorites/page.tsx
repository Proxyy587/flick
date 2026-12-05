import { SavedList } from "@/components/pages";
import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
export const metadata: Metadata = { title: { absolute: `Favorites | ${BRAND.name}` }, robots: { index: false, follow: false } };
export default function Page() { return <SavedList kind="favorites" />; }
