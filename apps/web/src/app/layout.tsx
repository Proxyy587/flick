import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { GeistPixelSquare, GeistPixelGrid } from "geist/font/pixel";
import "../styles/globals.css";
import { ActionsHost } from "@/components/actions-host";
import { Analytics } from "@/components/analytics";
import { BRAND } from "@/lib/brand";
import { STATIC_PAGES } from "@/lib/seo/pages";


export const metadata: Metadata = {
  metadataBase: new URL(BRAND.site),
  title: { default: STATIC_PAGES["/"]!.title, template: `%s | ${BRAND.name}` },
  description: STATIC_PAGES["/"]!.desc,
  applicationName: BRAND.name,
  verification: { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION, other: process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION ? { "msvalidate.01": process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION } : undefined },
  icons: { icon: [{ url: "/logo.svg", type: "image/svg+xml" }, { url: "/icon-512.png", sizes: "512x512", type: "image/png" }], apple: "/favicon.png" },
  openGraph: { type: "website", siteName: BRAND.name, images: [{ url: "/og.png", width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image", images: ["/og.png"] },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: [{ media: "(prefers-color-scheme: light)", color: "#ffffff" }, { media: "(prefers-color-scheme: dark)", color: "#0a0a0b" }] };

const themeScript = `try{var d=document.documentElement,t=JSON.parse(localStorage.getItem('gb:theme:v1')||'null'),m=JSON.parse(localStorage.getItem('gb:motion:v1')||'null'),a=JSON.parse(localStorage.getItem('gb:accent:v1')||'null');if(a&&a!=='blue')d.dataset.accent=a;if(t==='light'||t==='dark')d.dataset.theme=t;if(m==='reduced'||m==='full')d.dataset.reducedMotion=String(m==='reduced')}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable} ${GeistPixelSquare.variable} ${GeistPixelGrid.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body><ActionsHost>{children}</ActionsHost><Analytics /></body>
    </html>
  );
}
