import type { Metadata } from "next";
import { Suspense } from "react";
import { Placeholder } from "@/components/app-shell";
import { ComposerRoute } from "@/components/composer";

export const metadata: Metadata = { title: "Edit resume" };

export default function Page({ params }: PageProps<"/resumes/[id]">) {
  return (
    <Suspense fallback={<Placeholder />}>
      <ComposerRoute params={params} />
    </Suspense>
  );
}
