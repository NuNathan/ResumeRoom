import type { Metadata } from "next";
import { Suspense } from "react";
import { Placeholder } from "@/components/app-shell";
import { Library } from "@/components/library";

export const metadata: Metadata = { title: "Library" };

export default function Page() {
  return (
    <Suspense fallback={<Placeholder />}>
      <Library />
    </Suspense>
  );
}
