import { ToolIndex } from "@/components/pages";
import { SeoPopular } from "@/components/seo-block";
import { JsonLd } from "@/components/seo-json-ld";
import { breadcrumbLd } from "@/lib/seo/jsonld";
import { pageMetadata } from "@/lib/seo/meta";
import { STATIC_PAGES } from "@/lib/seo/pages";

const s = STATIC_PAGES["/tools/"]!;
export const metadata = pageMetadata({ title: s.title, desc: s.desc, path: "/tools/" });
export default function Page() { return <><ToolIndex title={s.h1} blurb="Everything that works today." /><JsonLd data={breadcrumbLd([["Home", "/"], ["All tools", "/tools/"]])} /><SeoPopular /></>; }
