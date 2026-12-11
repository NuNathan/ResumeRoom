import type { Metadata } from "next";
import { AppShell } from "@/components/app-shell";

// Someone's own library and resumes: never in search results (robots.txt also keeps crawlers out).
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AppLayout({ children }: LayoutProps<"/">) {
  return <AppShell>{children}</AppShell>;
}
