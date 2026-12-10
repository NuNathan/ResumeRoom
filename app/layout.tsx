import type { Metadata } from "next";
import { Mona_Sans } from "next/font/google";
import { Suspense } from "react";
import { ConvexAuthServerProvider } from "@/lib/convexAuth";
import "./globals.css";

const mona = Mona_Sans({
  variable: "--font-mona",
  subsets: ["latin"],
  axes: ["wdth"],
});

export const metadata: Metadata = {
  title: { default: "Resume Room", template: "%s | Resume Room" },
  description: "Keep everything you've done in one place. Pick the best of it for each job and download a resume PDF.",
  // The preview image is app/opengraph-image.jpg; this shows it large on X as well.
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
