import type { Metadata } from "next";
import { Lexend, Geist_Mono, Noto_Sans_Ethiopic } from "next/font/google";
import "./globals.css";
import { QueryProvider } from "@/components/query-provider";

// Generic variable names (--font-body / --font-code) so swapping a family
// only touches this file, never globals.css. Body is Lexend (Kiln uses Inter).
const lexend = Lexend({
  variable: "--font-body",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-code",
  subsets: ["latin"],
});

// Lexend has no Ethiopic glyphs — give Amharic text a matching fallback.
const notoEthiopic = Noto_Sans_Ethiopic({
  variable: "--font-ethiopic",
  subsets: ["ethiopic"],
});

export const metadata: Metadata = {
  title: "VatFlow",
  description: "Point-of-sale VAT recording and Ministry of Revenue reporting.",
  icons: {
    icon: "/brand/icon.png",
    // Full-bleed square: iOS rounds the corners itself (transparent ones turn black).
    apple: "/brand/apple-icon.png",
  },
  openGraph: {
    title: "VatFlow",
    description: "Point-of-sale VAT recording and Ministry of Revenue reporting.",
    images: ["/brand/og-banner.png"],
  },
  twitter: {
    card: "summary_large_image",
    title: "VatFlow",
    description: "Point-of-sale VAT recording and Ministry of Revenue reporting.",
    images: ["/brand/og-banner.png"],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${lexend.variable} ${geistMono.variable} ${notoEthiopic.variable} h-full antialiased`}
      // The script below may add data-theme before React hydrates.
      suppressHydrationWarning
    >
      <head>
        {/* Dark is the default; apply a saved light choice before first paint (no flash). */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem("theme")==="light")document.documentElement.dataset.theme="light"}catch(e){}`,
          }}
        />
      </head>
      <body className="h-full font-sans text-foreground">
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  );
}
