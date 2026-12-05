import { WorkflowsView } from "@/components/workflows-view";
import { SeoPopular } from "@/components/seo-block";
import { JsonLd } from "@/components/seo-json-ld";
import { breadcrumbLd } from "@/lib/seo/jsonld";
import { pageMetadata } from "@/lib/seo/meta";
import { STATIC_PAGES } from "@/lib/seo/pages";

const s = STATIC_PAGES["/workflows/"]!;
export const metadata = pageMetadata({ title: s.title, desc: s.desc, path: "/workflows/" });
export default function Page() { return <><WorkflowsView /><JsonLd data={breadcrumbLd([["Home", "/"], ["Workflows", "/workflows/"]])} /><SeoPopular /></>; }
