import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { GeistPixelSquare, GeistPixelGrid } from "geist/font/pixel";
import "../styles/globals.css";
import { ActionsHost } from "@/components/actions-host";


export const metadata: Metadata = {
  title: { default: "Gizmobit: free file, image, PDF and developer tools", template: "%s · Gizmobit" },
  icons: { icon: [{ url: "/logo.svg", type: "image/svg+xml" }, { url: "/icon-512.png", sizes: "512x512", type: "image/png" }], apple: "/favicon.png" },
  description: "An open-source toolbox for images, PDFs, code and text. Free, no sign-up, and files are processed on your device.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: [{ media: "(prefers-color-scheme: light)", color: "#ffffff" }, { media: "(prefers-color-scheme: dark)", color: "#0a0a0b" }] };

const themeScript = `try{var d=document.documentElement,t=JSON.parse(localStorage.getItem('gb:theme:v1')||'null'),m=JSON.parse(localStorage.getItem('gb:motion:v1')||'null');if(t==='light'||t==='dark')d.dataset.theme=t;if(m==='reduced'||m==='full')d.dataset.reducedMotion=String(m==='reduced')}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable} ${GeistPixelSquare.variable} ${GeistPixelGrid.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body><ActionsHost>{children}</ActionsHost></body>
    </html>
  );
}
