import type { Metadata } from "next";
import { Geist, Noto_Sans_Ethiopic } from "next/font/google";
import "./globals.css";
import { QueryProvider } from "@/components/query-provider";

// Generic variable names (--font-body / --font-ethiopic) so swapping a family
// only touches this file, never globals.css. Body is Geist (Kiln uses Inter).
const geist = Geist({
  variable: "--font-body",
  subsets: ["latin"],
});

// Geist has no Ethiopic glyphs — give Amharic text a matching fallback.
const notoEthiopic = Noto_Sans_Ethiopic({
  variable: "--font-ethiopic",
  subsets: ["ethiopic"],
});

export const metadata: Metadata = {
  title: "VatFlow",
  description: "Point-of-sale VAT recording and monthly VAT reporting.",
  icons: {
    icon: "/brand/icon.png?v=2",
    // Full-bleed square: iOS rounds the corners itself (transparent ones turn black).
    apple: "/brand/apple-icon.png?v=2",
  },
  openGraph: {
    title: "VatFlow",
    description: "Point-of-sale VAT recording and monthly VAT reporting.",
    images: ["/brand/og-image.png?v=2"],
  },
  twitter: {
    card: "summary_large_image",
    title: "VatFlow",
    description: "Point-of-sale VAT recording and monthly VAT reporting.",
    images: ["/brand/og-image.png?v=2"],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geist.variable} ${notoEthiopic.variable} h-full antialiased`}
      // The script below may add data-theme and data-sidebar before React hydrates.
      suppressHydrationWarning
    >
      <head>
        {/* Dark is the default; apply a saved light choice and folded sidebar before first paint (no flash). */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem("theme")==="light")document.documentElement.dataset.theme="light";if(localStorage.getItem("sidebar")==="rail")document.documentElement.dataset.sidebar="rail"}catch(e){}`,
          }}
        />
      </head>
      <body className="h-full font-sans text-foreground">
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  );
}
