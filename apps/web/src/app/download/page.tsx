import { DownloadPage } from "@/components/download-page";
import { JsonLd } from "@/components/seo-json-ld";
import { breadcrumbLd } from "@/lib/seo/jsonld";
import { pageMetadata } from "@/lib/seo/meta";
import { STATIC_PAGES } from "@/lib/seo/pages";

const s = STATIC_PAGES["/download/"]!;
export const metadata = pageMetadata({ title: s.title, desc: s.desc, path: "/download/" });
export default function Page() { return <><DownloadPage /><JsonLd data={breadcrumbLd([["Home", "/"], ["Desktop app", "/download/"]])} /></>; }
