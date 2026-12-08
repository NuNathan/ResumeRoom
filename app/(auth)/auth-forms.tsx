"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, Field } from "@/components/ui";
import { createAccount, signIn } from "@/lib/store";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function ProviderButtons({ verb }: { verb: string }) {
  const router = useRouter();
  const go = () => {
    signIn("jordan.reyes@example.com");
    router.push("/library");
  };
  return (
    <div className="grid gap-2.5">
      <Button size="lg" onClick={go} className="w-full">
        <GoogleIcon /> {verb} with Google
      </Button>
      <Button size="lg" onClick={go} className="w-full">
        <LinkedInIcon /> {verb} with LinkedIn
      </Button>
    </div>
  );
}

function Divider() {
  return (
    <div className="my-6 flex items-center gap-3 text-sm text-ink-3">
      <span className="h-px flex-1 bg-rule" />
      or use email
      <span className="h-px flex-1 bg-rule" />
    </div>
  );
}

export function SignInForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [busy, setBusy] = useState(false);

  function submit(e: FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!EMAIL.test(email)) next.email = "Enter an email address like name@example.com.";
    if (!password) next.password = "Enter your password.";
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    setTimeout(() => {
      signIn(email);
      router.push("/library");
    }, 450);
  }

  return (
    <>
      <h1 className="display text-4xl">Sign in</h1>
      <p className="mt-3 text-ink-2">
        New to Longlist?{" "}
        <Link href="/create-account" className="font-semibold text-pen underline-offset-4 hover:underline">
          Create an account
        </Link>
      </p>

      <div className="mt-8">
        <ProviderButtons verb="Continue" />
      </div>
      <Divider />

      <form onSubmit={submit} noValidate className="grid gap-5">
        <Field label="Email" error={errors.email}>
          {(p) => (
            <input
              {...p}
              type="email"
              autoComplete="email"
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
        <Button type="submit" variant="primary" size="lg" disabled={busy} className="mt-1 w-full">
          {busy ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </>
  );
}

export function CreateAccountForm() {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [errors, setErrors] = useState<Partial<typeof form>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  function submit(e: FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!form.name.trim()) next.name = "Enter your name. It goes at the top of your resumes.";
    if (!EMAIL.test(form.email)) next.email = "Enter an email address like name@example.com.";
    if (form.password.length < 8) next.password = "Use at least 8 characters.";
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    setTimeout(() => {
      createAccount({ name: form.name.trim(), email: form.email });
      router.push("/library");
    }, 500);
  }

  return (
    <>
      <h1 className="display text-4xl">Create your account</h1>
      <p className="mt-3 text-ink-2">
        Already have one?{" "}
        <Link href="/sign-in" className="font-semibold text-pen underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>

      <div className="mt-8">
        <ProviderButtons verb="Sign up" />
      </div>
      <Divider />

      <form onSubmit={submit} noValidate className="grid gap-5">
        <Field label="Full name" error={errors.name}>
          {(p) => <input {...p} autoComplete="name" className="field" value={form.name} onChange={set("name")} />}
        </Field>
        <Field label="Email" error={errors.email}>
          {(p) => (
            <input {...p} type="email" autoComplete="email" className="field" value={form.email} onChange={set("email")} />
          )}
        </Field>
        <Field label="Password" hint="At least 8 characters." error={errors.password}>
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
        <Button type="submit" variant="primary" size="lg" disabled={busy} className="mt-1 w-full">
          {busy ? "Creating account…" : "Create account"}
        </Button>
        <p className="text-xs text-ink-2">
          By creating an account you agree to the Terms and Privacy Policy. We never share your resume data.
        </p>
      </form>
    </>
  );
}

export function ResetPasswordForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string>();
  const [sent, setSent] = useState(false);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!EMAIL.test(email)) return setError("Enter the email address you signed up with.");
    setError(undefined);
    setSent(true);
  }

  if (sent)
    return (
      <>
        <h1 className="display text-4xl">Check your email</h1>
        <p className="mt-4 text-ink-2">
          We sent a reset link to <span className="font-semibold text-ink">{email}</span>. It works for 30 minutes.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/sign-in" className="font-semibold text-pen underline-offset-4 hover:underline">
            Back to sign in
          </Link>
          <button onClick={() => setSent(false)} className="text-ink-2 underline-offset-4 hover:text-ink hover:underline">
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
              autoComplete="email"
              className="field"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" size="lg" className="w-full">
          Send reset link
        </Button>
        <Link href="/sign-in" className="text-sm text-ink-2 underline-offset-4 hover:text-ink hover:underline">
          Back to sign in
        </Link>
      </form>
    </>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4.5" aria-hidden="true">
      <path fill="#4285F4" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.3h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8.1z" />
      <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1-3.7 1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23z" />
      <path fill="#FBBC05" d="M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7.1H2.1a11 11 0 0 0 0 9.8z" />
      <path fill="#EA4335" d="M12 5.4c1.6 0 3 .6 4.2 1.6l3.1-3.1A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4z" />
    </svg>
  );
}

function LinkedInIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4.5" aria-hidden="true">
      <rect width="24" height="24" rx="4" fill="#0A66C2" />
      <path
        fill="#fff"
        d="M7.1 9.5h2.6v8.3H7.1zM8.4 5.4a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM11.3 9.5h2.5v1.1c.4-.7 1.2-1.3 2.5-1.3 2.6 0 3.1 1.7 3.1 4v4.5h-2.6v-4c0-1 0-2.2-1.3-2.2-1.4 0-1.6 1-1.6 2.1v4.1h-2.6z"
      />
    </svg>
  );
}
