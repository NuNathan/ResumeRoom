import type { Metadata } from "next";
import { Suspense } from "react";
import { ValidateEmail } from "./validate-email";

export const metadata: Metadata = { title: "Confirm your email" };

export default function Page() {
  return (
    <Suspense>
      <ValidateEmail />
    </Suspense>
  );
}
