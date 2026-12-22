import { Landing } from "@/components/landing";
import { JsonLd } from "@/components/seo-json-ld";
import { SeoPopular } from "@/components/seo-block";
import { organizationLd, websiteLd } from "@/lib/seo/jsonld";
import { pageMetadata } from "@/lib/seo/meta";
import { STATIC_PAGES } from "@/lib/seo/pages";

const s = STATIC_PAGES["/"]!;
export const metadata = pageMetadata({ title: s.title, desc: s.desc, path: "/" });
export default function Page() { return <><JsonLd data={[websiteLd(), organizationLd()]} /><Landing /><SeoPopular /></>; }
