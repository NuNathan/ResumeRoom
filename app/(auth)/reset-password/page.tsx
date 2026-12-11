import type { Metadata } from "next";
import { notIndexed } from "@/lib/metadata";
import { Suspense } from "react";
import { ResetPassword } from "../auth-forms";

export const metadata: Metadata = { title: "Reset password", robots: notIndexed };

export default function Page() {
  return (
    <Suspense>
      <ResetPassword />
    </Suspense>
  );
}
