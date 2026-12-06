import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Next, Public_Sans } from "next/font/google";
import { brand } from "@/config/brand";
import { HtmlSettings } from "@/components/HtmlSettings";
import "./globals.css";

// Downloaded at build time and self-hosted by next/font: no runtime font requests.
const display = Public_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-public", display: "swap", weight: ["500", "700", "800"] });
const body = Atkinson_Hyperlegible_Next({ subsets: ["latin", "latin-ext"], variable: "--font-atkinson", display: "swap", weight: ["400", "600", "700"] });

const site = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: `${brand.name} · ${brand.tagline.en}`, template: `%s · ${brand.name}` },
  description: brand.description,
  applicationName: brand.name,
  openGraph: { type: "website", siteName: brand.name, title: `${brand.name} · ${brand.tagline.en}`, description: brand.description, locale: "en_GB", alternateLocale: ["fr_FR"] },
  twitter: { card: "summary", title: brand.name, description: brand.description },
  formatDetection: { telephone: false, email: false, address: false },
};

export const viewport: Viewport = { themeColor: brand.colours.nuit, width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" dir="ltr" className={`${display.variable} ${body.variable}`}>
      <body className="min-h-dvh">
        <HtmlSettings />
        {children}
      </body>
    </html>
  );
}
