import type { Metadata } from "next";
import { notIndexed } from "@/lib/metadata";
import { Suspense } from "react";
import { ValidateEmail } from "./validate-email";

export const metadata: Metadata = { title: "Confirm your email", robots: notIndexed };

export default function Page() {
  return (
    <Suspense>
      <ValidateEmail />
    </Suspense>
  );
}
