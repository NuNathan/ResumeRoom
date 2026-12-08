import type { Metadata } from "next";
import { Suspense } from "react";
import { Placeholder } from "@/components/app-shell";
import { ResumesList } from "@/components/resumes-list";

export const metadata: Metadata = { title: "Resumes" };

export default function Page() {
  return (
    <Suspense fallback={<Placeholder />}>
      <ResumesList />
    </Suspense>
  );
}
