import type { Metadata } from "next";
import { pageMeta } from "@/lib/metadata";
import { CreateAccountForm } from "../auth-forms";

export const metadata: Metadata = pageMeta({
  title: "Create a free account",
  description: "Create a free Resume Room account. Keep every job, project and skill in one library, and make a resume and cover letter for each job.",
  path: "/create-account",
});

export default function Page() {
  return <CreateAccountForm />;
}
