import type { Metadata } from "next";
import { Suspense } from "react";
import { Placeholder } from "@/components/app-shell";
import { Account } from "@/components/account";

export const metadata: Metadata = { title: "Account" };

export default function Page() {
  return (
    <Suspense fallback={<Placeholder />}>
      <Account />
    </Suspense>
  );
}
