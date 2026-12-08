import type { Metadata } from "next";
import { CreateAccountForm } from "../auth-forms";

export const metadata: Metadata = { title: "Create account" };

export default function Page() {
  return <CreateAccountForm />;
}
