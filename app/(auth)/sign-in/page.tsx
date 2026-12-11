import type { Metadata } from "next";
import { pageMeta } from "@/lib/metadata";
import { SignInForm } from "../auth-forms";

export const metadata: Metadata = pageMeta({
  title: "Sign in",
  description: "Sign in to Resume Room to open your library, your resumes and their cover letters.",
  path: "/sign-in",
});

export default function Page() {
  return <SignInForm />;
}
