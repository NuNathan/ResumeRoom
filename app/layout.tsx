import type { Metadata } from "next";
import { Mona_Sans } from "next/font/google";
import { Suspense } from "react";
import { ConvexAuthServerProvider } from "@/lib/convexAuth";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import "./globals.css";

const mona = Mona_Sans({
  variable: "--font-mona",
  subsets: ["latin"],
  axes: ["wdth"],
});

export const metadata: Metadata = {
  // Canonical URLs, the sitemap and preview images are absolute URLs on this address.
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_NAME, template: `%s | ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  // Each page sets its own title and canonical URL; these fill in the rest of a link preview.
  openGraph: { type: "website", siteName: SITE_NAME, locale: "en_CA" },
  // The preview image is app/opengraph-image.tsx; this shows it large on X as well.
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${mona.variable} h-full antialiased`}>
      <body className="min-h-full">
        <Suspense>
          <ConvexAuthServerProvider>{children}</ConvexAuthServerProvider>
        </Suspense>
      </body>
    </html>
  );
}
