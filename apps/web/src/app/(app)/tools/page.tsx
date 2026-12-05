import type { Metadata } from "next";
import { ToolIndex } from "@/components/pages";
export const metadata: Metadata = { title: "All tools" };
export default function Page() { return <ToolIndex title="All tools" blurb="Everything that works today." />; }
