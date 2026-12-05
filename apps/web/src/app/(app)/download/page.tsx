import Link from "next/link";
import { PixelIcon } from "@/components/pixel";
import { SeoPopular } from "@/components/seo-block";
import { JsonLd } from "@/components/seo-json-ld";
import { breadcrumbLd } from "@/lib/seo/jsonld";
import { pageMetadata } from "@/lib/seo/meta";
import { STATIC_PAGES } from "@/lib/seo/pages";
const s = STATIC_PAGES["/download/"]!;
export const metadata = pageMetadata({ title: s.title, desc: s.desc, path: "/download/" });
const repo = process.env.NEXT_PUBLIC_REPO_URL;
const rows = [
  { os: "macOS", status: "Builds and runs from source on Apple silicon (tested). Installer: .dmg from the release workflow." },
  { os: "Windows", status: "Built by the CI workflow. Not yet run on a real Windows machine, so treat it as untested." },
  { os: "Linux", status: "Built by the CI workflow (AppImage and .deb). Not yet run on a real Linux machine, so treat it as untested." },
];
export default function Page() {
  return (<>
    <div className="page stack gap-5">
      <header className="stack gap-2"><h1 className="page-title">Desktop app</h1><p className="muted">The same tools in a native window, plus a global quick launcher, native file dialogs and batch jobs. Beta.</p></header>
      <section className="card stack gap-4">
        {rows.map((r) => <div key={r.os} className="row-flex gap-4"><PixelIcon name="download" size={24} /><div className="grow"><div style={{ fontWeight: 600 }}>{r.os}</div><div className="muted" style={{ fontSize: "var(--t-sm)" }}>{r.status}</div></div></div>)}
      </section>
      <section className="stack gap-2"><h2 className="section-title">Build it yourself</h2>
        <pre className="mono card" style={{ whiteSpace: "pre-wrap", fontSize: 13 }}>{"git clone <repo>\ncd gizmobit\npnpm install\npnpm --filter @gizmobit/desktop tauri build"}</pre>
        {repo ? <Link className="btn btn-secondary" href={repo} style={{ alignSelf: "flex-start" }}><PixelIcon name="github" size={18} />Source on GitHub</Link> : <p className="faint" style={{ fontSize: "var(--t-sm)" }}>Signed installers are not published yet.</p>}
      </section>
    </div>
    <JsonLd data={breadcrumbLd([["Home", "/"], ["Desktop app", "/download/"]])} />
    <SeoPopular />
  </>);
}
