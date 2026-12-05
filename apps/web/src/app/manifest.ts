import type { MetadataRoute } from "next";
import { BRAND } from "@/lib/brand";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return { name: BRAND.name, short_name: BRAND.name, description: BRAND.tagline, start_url: "/", display: "standalone", background_color: "#f4f1ec", theme_color: "#f4f1ec", icons: [{ src: "/icon-512.png", sizes: "512x512", type: "image/png" }] };
}
