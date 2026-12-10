"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useConvexAuth } from "convex/react";
import {
  useCompletePasswordRecovery,
  useSignInWithEmailPassword,
  useSignUpWithEmailPassword,
  useStartPasswordRecovery,
} from "@convex-dev/auth/methods/email-password/react";
import { DEFAULT_MIN_PASSWORD_LENGTH } from "@convex-dev/auth/methods/email-password";
import { api } from "@/convex/_generated/api";
import { Button, Field } from "@/components/ui";
import { PENDING_NAME_KEY } from "@/components/app-shell";
import { authErrorMessage } from "./auth-errors";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN = DEFAULT_MIN_PASSWORD_LENGTH;

/** Once a session exists, go to the app. */
function useGoToAppWhenSignedIn() {
  const router = useRouter();
  const { isAuthenticated } = useConvexAuth();
  useEffect(() => {
    if (isAuthenticated) router.replace("/library");
  }, [isAuthenticated, router]);
}

function FormError({ children }: { children?: string }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-control bg-red-wash px-3 py-2 text-sm text-red">
      {children}
    </p>
  );
}

/* ---------------------------------------------------------------- Sign in */

export function SignInForm() {
  useGoToAppWhenSignedIn();
  const router = useRouter();
  const { signIn, pending } = useSignInWithEmailPassword(api.auth);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});

  async function submit(e: FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!EMAIL.test(email)) next.email = "Enter an email address like name@example.com.";
    if (!password) next.password = "Enter your password.";
    setErrors(next);
    if (Object.keys(next).length) return;
    const result = await signIn({ email: email.trim(), password });
    if (result.status === "complete") router.replace("/library");
    else setErrors({ form: authErrorMessage(result.userError) });
  }

  return (
    <>
      <h1 className="display text-4xl">Sign in</h1>
      <p className="mt-3 text-ink-2">
        New to Resume Room?{" "}
        <Link href="/create-account" className="font-semibold text-pen underline-offset-4 hover:underline">
          Create an account
        </Link>
      </p>

      <form onSubmit={submit} noValidate className="mt-8 grid gap-5">
        <Field label="Email" error={errors.email}>
          {(p) => (
            <input
              {...p}
              type="email"
              autoComplete="username"
              className="field"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          )}
        </Field>
        <div>
          <Field label="Password" error={errors.password}>
            {(p) => (
              <input
                {...p}
                type="password"
                autoComplete="current-password"
                className="field"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            )}
          </Field>
          <Link
            href="/reset-password"
            className="mt-2 inline-block text-sm text-ink-2 underline-offset-4 hover:text-ink hover:underline"
          >
            Forgot your password?
          </Link>
        </div>
        <FormError>{errors.form}</FormError>
        <Button type="submit" variant="primary" size="lg" disabled={pending} className="mt-1 w-full">
          {pending ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </>
  );
}

/* ---------------------------------------------------------------- Create account */

export function CreateAccountForm() {
  useGoToAppWhenSignedIn();
  const { signUp, pending } = useSignUpWithEmailPassword(api.auth);
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [errors, setErrors] = useState<Partial<typeof form> & { form?: string }>({});
  const [sentTo, setSentTo] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!form.name.trim()) next.name = "Enter your name. It goes at the top of your resumes.";
    if (!EMAIL.test(form.email)) next.email = "Enter an email address like name@example.com.";
    if (form.password.length < MIN) next.password = `Use at least ${MIN} characters.`;
    setErrors(next);
    if (Object.keys(next).length) return;
    const result = await signUp({ email: form.email.trim(), password: form.password });
    if (!result.success) {
      const u = result.userError;
      const message = authErrorMessage(u);
      if (u.error.startsWith("PASSWORD_")) setErrors({ password: message });
      else if (u.error === "INVALID_EMAIL" || u.error === "EMAIL_TAKEN") setErrors({ email: message });
      else setErrors({ form: message });
      return;
    }
    // The account exists but has no session until the emailed link is opened.
    // Keep the name so the profile can start with it.
    localStorage.setItem(PENDING_NAME_KEY, form.name.trim());
    setSentTo(form.email.trim());
  }

  if (sentTo)
    return (
      <>
        <h1 className="display text-4xl">Check your email</h1>
        <p className="mt-4 text-ink-2">
          We sent a link to <span className="font-semibold text-ink">{sentTo}</span>. Open it in this browser to finish
          creating your account.
        </p>
        <p className="mt-3 text-sm text-ink-2">Nothing there? Check your spam folder, or wait a minute.</p>
        <button
          onClick={() => setSentTo(null)}
          className="mt-8 text-ink-2 underline-offset-4 hover:text-ink hover:underline"
        >
          Use a different email
        </button>
      </>
    );

  return (
    <>
      <h1 className="display text-4xl">Create your account</h1>
      <p className="mt-3 text-ink-2">
        Already have one?{" "}
        <Link href="/sign-in" className="font-semibold text-pen underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>

      <form onSubmit={submit} noValidate className="mt-8 grid gap-5">
        <Field label="Full name" error={errors.name}>
          {(p) => <input {...p} autoComplete="name" className="field" value={form.name} onChange={set("name")} />}
        </Field>
        <Field label="Email" hint="We'll send a link to confirm it." error={errors.email}>
          {(p) => (
            <input {...p} type="email" autoComplete="username" className="field" value={form.email} onChange={set("email")} />
          )}
        </Field>
        <Field label="Password" hint={`At least ${MIN} characters.`} error={errors.password}>
          {(p) => (
            <input
              {...p}
              type="password"
              autoComplete="new-password"
              className="field"
              value={form.password}
              onChange={set("password")}
            />
          )}
        </Field>
        <FormError>{errors.form}</FormError>
        <Button type="submit" variant="primary" size="lg" disabled={pending} className="mt-1 w-full">
          {pending ? "Creating account…" : "Create account"}
        </Button>
        <p className="text-xs text-ink-2">
          By creating an account you agree to the Terms and Privacy Policy. We never share your resume data.
        </p>
      </form>
    </>
  );
}

/* ---------------------------------------------------------------- Reset password */

/** /reset-password asks for an email; the emailed link opens it again with a code. */
export function ResetPassword() {
  const code = useSearchParams().get("code");
  return code ? <ChooseNewPassword emailCode={code} /> : <RequestReset />;
}

function RequestReset() {
  const { startPasswordRecovery, pending } = useStartPasswordRecovery(api.auth);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string>();
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!EMAIL.test(email)) return setError("Enter the email address you signed up with.");
    setError(undefined);
    const result = await startPasswordRecovery({ email: email.trim() });
    if (result.success) setSentTo(result.sentTo);
    else setError(authErrorMessage(result.userError));
  }

  if (sentTo)
    return (
      <>
        <h1 className="display text-4xl">Check your email</h1>
        <p className="mt-4 text-ink-2">
          We sent a reset link to <span className="font-semibold text-ink">{sentTo}</span>. Open it in this browser within
          10 minutes.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/sign-in" className="font-semibold text-pen underline-offset-4 hover:underline">
            Back to sign in
          </Link>
          <button onClick={() => setSentTo(null)} className="text-ink-2 underline-offset-4 hover:text-ink hover:underline">
            Use a different email
          </button>
        </div>
      </>
    );

  return (
    <>
      <h1 className="display text-4xl">Reset your password</h1>
      <p className="mt-3 text-ink-2">Enter your email and we&apos;ll send you a link to set a new password.</p>
      <form onSubmit={submit} noValidate className="mt-8 grid gap-5">
        <Field label="Email" error={error}>
          {(p) => (
            <input
              {...p}
              type="email"
              autoComplete="username"
              className="field"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" size="lg" disabled={pending} className="w-full">
          {pending ? "Sending…" : "Send reset link"}
        </Button>
        <Link href="/sign-in" className="text-sm text-ink-2 underline-offset-4 hover:text-ink hover:underline">
          Back to sign in
        </Link>
      </form>
    </>
  );
}

function ChooseNewPassword({ emailCode }: { emailCode: string }) {
  const router = useRouter();
  const state = useCompletePasswordRecovery(api.auth, { emailCode });
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (state.status === "complete") router.replace("/library");
  }, [state.status, router]);

  if (state.status === "loading" || state.status === "complete")
    return <p className="text-ink-2">{state.status === "loading" ? "Checking your link…" : "Signing you in…"}</p>;

  if (state.status === "error")
    return (
      <>
        <h1 className="display text-4xl">This link can&apos;t be used</h1>
        <p className="mt-4 text-ink-2">{authErrorMessage(state.userError)}</p>
        <Link href="/reset-password" className="mt-8 inline-block font-semibold text-pen underline-offset-4 hover:underline">
          Send a new link
        </Link>
      </>
    );

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (state.status !== "ready") return;
    if (password.length < MIN) return setError(`Use at least ${MIN} characters.`);
    const result = await state.completePasswordRecovery({ newPassword: password });
    setError(result.status === "error" ? authErrorMessage(result.userError) : undefined);
  }

  return (
    <>
      <h1 className="display text-4xl">Choose a new password</h1>
      <p className="mt-3 text-ink-2">You&apos;ll be signed in, and signed out everywhere else.</p>
      <form onSubmit={submit} noValidate className="mt-8 grid gap-5">
        <Field label="New password" hint={`At least ${MIN} characters.`} error={error}>
          {(p) => (
            <input
              {...p}
              type="password"
              autoComplete="new-password"
              className="field"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" size="lg" disabled={state.pending} className="w-full">
          {state.pending ? "Saving…" : "Save and sign in"}
        </Button>
      </form>
    </>
  );
}
