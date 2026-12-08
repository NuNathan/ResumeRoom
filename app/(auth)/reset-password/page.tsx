import type { Metadata } from "next";
import { ResetPasswordForm } from "../auth-forms";

export const metadata: Metadata = { title: "Reset password" };

export default function Page() {
  return <ResetPasswordForm />;
}
