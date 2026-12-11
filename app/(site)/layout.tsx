import { SiteFooter, SiteHeader } from "@/components/site-chrome";

/* The public pages: the home page and the product pages. Signed-in people see them too,
   apart from the home page, which the proxy sends them past to their library. */
export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-dvh bg-desk">
      <SiteHeader />
      <main>{children}</main>
      <SiteFooter />
    </div>
  );
}
