import { AllTools } from "@/components/pages";
import { SeoPopular } from "@/components/seo-block";
import { JsonLd } from "@/components/seo-json-ld";
import { breadcrumbLd, itemListLd, organizationLd, websiteLd } from "@/lib/seo/jsonld";
import { popularTools } from "@/lib/popular";
import { tools } from "@/lib/catalog";
import { toolCanonicalPath } from "@/lib/seo/site";
import { pageMetadata } from "@/lib/seo/meta";
import { STATIC_PAGES } from "@/lib/seo/pages";

const s = STATIC_PAGES["/tools/"]!;
export const metadata = pageMetadata({ title: s.title, desc: s.desc, path: "/tools/" });
export default function Page() { return <><AllTools /><JsonLd data={[breadcrumbLd([["Home", "/"], ["All tools", "/tools/"]]), websiteLd(), organizationLd(), itemListLd("Most used tools", popularTools(tools, 24).map((t) => ({ name: t.name, path: toolCanonicalPath(t.id) })))]} /><SeoPopular /></>; }
