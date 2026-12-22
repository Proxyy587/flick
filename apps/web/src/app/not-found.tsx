import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
import Link from "next/link";
import { popularTools } from "@/lib/popular";
import { tools } from "@/lib/catalog";

export const metadata: Metadata = { title: { absolute: `Page not found | ${BRAND.name}` }, robots: { index: false, follow: true } };

export default function NotFound() {
  return (
    <main className="page stack gap-5" style={{ maxWidth: 720, margin: "0 auto", padding: "80px 20px" }}>
      <h1 className="page-title">That page does not exist</h1>
      <p className="muted">The link may be old or mistyped. These are the tools people open most:</p>
      <ul className="stack gap-2" style={{ listStyle: "none", padding: 0 }}>{popularTools(tools, 12).map((t) => <li key={t.id}><Link href={`/tools/${t.id}/`}>{t.name}</Link></li>)}</ul>
      <p><Link className="btn btn-primary" href="/tools/">Browse all tools</Link></p>
    </main>
  );
}
