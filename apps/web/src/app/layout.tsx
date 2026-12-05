import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Pixelify_Sans } from "next/font/google";
import "../styles/globals.css";
import { ActionsHost } from "@/components/actions-host";

const geist = Geist({ subsets: ["latin"], variable: "--gb-geist", display: "swap" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--gb-geist-mono", display: "swap" });
const pixel = Pixelify_Sans({ subsets: ["latin"], variable: "--gb-pixel", display: "swap", weight: ["500", "600", "700"] });

export const metadata: Metadata = {
  title: { default: "Gizmobit: free file, image, PDF and developer tools", template: "%s · Gizmobit" },
  description: "An open-source toolbox for images, PDFs, code and text. Free, no sign-up, and files are processed on your device.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f6f4ef" }, { media: "(prefers-color-scheme: dark)", color: "#141312" }] };

const themeScript = `try{var d=document.documentElement,t=JSON.parse(localStorage.getItem('gb:theme:v1')||'null'),m=JSON.parse(localStorage.getItem('gb:motion:v1')||'null');if(t==='light'||t==='dark')d.dataset.theme=t;if(m==='reduced'||m==='full')d.dataset.reducedMotion=String(m==='reduced')}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${geist.variable} ${mono.variable} ${pixel.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body><ActionsHost>{children}</ActionsHost></body>
    </html>
  );
}
