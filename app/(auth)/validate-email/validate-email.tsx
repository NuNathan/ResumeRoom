"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { useCompleteSignUpWithEmailPassword } from "@convex-dev/auth/methods/email-password/react";
import { api } from "@/convex/_generated/api";
import { authErrorMessage } from "../auth-errors";

/** Where the sign-up email's link lands. Confirms the address and signs the person in. */
export function ValidateEmail() {
  const code = useSearchParams().get("code");
  if (!code)
    return <LinkProblem message="This link is missing its code. Open the link from the email again, or start over." />;
  return <Complete emailCode={code} />;
}

function Complete({ emailCode }: { emailCode: string }) {
  const router = useRouter();
  const state = useCompleteSignUpWithEmailPassword(api.auth, { emailCode });

  useEffect(() => {
    if (state.status === "complete") router.replace("/library");
  }, [state.status, router]);

  if (state.status === "error") return <LinkProblem message={authErrorMessage(state.userError)} />;
  return (
    <>
      <h1 className="display text-4xl">Confirming your email</h1>
      <p className="mt-4 text-ink-2" aria-live="polite">
        {state.status === "complete" ? "Done. Opening your library…" : "One moment…"}
      </p>
    </>
  );
}

function LinkProblem({ message }: { message: string }) {
  return (
    <>
      <h1 className="display text-4xl">We couldn&apos;t confirm your email</h1>
      <p className="mt-4 text-ink-2">{message}</p>
      <div className="mt-8 flex flex-wrap gap-4">
        <Link href="/create-account" className="font-semibold text-pen underline-offset-4 hover:underline">
          Create an account
        </Link>
        <Link href="/sign-in" className="text-ink-2 underline-offset-4 hover:text-ink hover:underline">
          Sign in
        </Link>
      </div>
    </>
  );
}
