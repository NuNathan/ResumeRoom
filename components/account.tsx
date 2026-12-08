"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { clearLibrary, loadSampleData, restore, signOut, snapshot } from "@/lib/store";
import { plural } from "@/lib/format";
import { useApp } from "./app-shell";
import { Button, ConfirmDialog, Field, toast } from "./ui";

export function Account() {
  const state = useApp();
  const router = useRouter();
  const [pw, setPw] = useState({ current: "", next: "" });
  const [pwError, setPwError] = useState<string>();
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <div className="mx-auto max-w-3xl px-4 pt-8 pb-24 sm:px-6 lg:pt-12">
      <h1 className="display text-4xl sm:text-5xl">Account</h1>

      <section aria-labelledby="signin-h" className="mt-10 rounded-paper bg-sheet p-6 shadow-paper sm:p-8">
        <h2 id="signin-h" className="display-semi text-xl">
          Sign-in
        </h2>
        <dl className="mt-4 grid gap-1 text-sm sm:grid-cols-[8rem_1fr]">
          <dt className="text-ink-2">Name</dt>
          <dd className="font-medium">{state.session?.name || state.profile.name}</dd>
          <dt className="text-ink-2">Email</dt>
          <dd className="font-medium">{state.session?.email || state.profile.email || "Not set"}</dd>
        </dl>
        <form
          noValidate
          className="mt-6 grid gap-4 border-t border-rule pt-6 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!pw.current) return setPwError("Enter your current password.");
            if (pw.next.length < 8) return setPwError("Use at least 8 characters for the new password.");
            setPwError(undefined);
            setPw({ current: "", next: "" });
            toast("Changed your password");
          }}
        >
          <Field label="Current password">
            {(p) => (
              <input
                {...p}
                type="password"
                autoComplete="current-password"
                className="field"
                value={pw.current}
                onChange={(e) => setPw((s) => ({ ...s, current: e.target.value }))}
              />
            )}
          </Field>
          <Field label="New password" hint="At least 8 characters.">
            {(p) => (
              <input
                {...p}
                type="password"
                autoComplete="new-password"
                className="field"
                value={pw.next}
                onChange={(e) => setPw((s) => ({ ...s, next: e.target.value }))}
              />
            )}
          </Field>
          {pwError && <p className="text-sm text-red sm:col-span-2">{pwError}</p>}
          <div className="sm:col-span-2">
            <Button type="submit">Change password</Button>
          </div>
        </form>
      </section>

      <section aria-labelledby="data-h" className="mt-6 rounded-paper bg-sheet p-6 shadow-paper sm:p-8">
        <h2 id="data-h" className="display-semi text-xl">
          Your data
        </h2>
        <p className="mt-2 text-sm text-ink-2">
          {plural(state.items.length, "item")} in your library and {plural(state.resumes.length, "resume")}. In this demo
          everything is saved in this browser only.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Button
            onClick={() => {
              const before = snapshot();
              loadSampleData();
              toast("Loaded the sample library", { label: "Undo", run: () => restore(before) });
            }}
          >
            Replace with sample library
          </Button>
          <Button variant="danger" onClick={() => setConfirmDelete(true)}>
            Delete library and resumes
          </Button>
        </div>
      </section>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete your library and resumes?"
        confirmLabel="Delete everything"
        danger
        onConfirm={() => {
          const before = snapshot();
          clearLibrary();
          toast("Deleted your library and resumes", { label: "Undo", run: () => restore(before) });
        }}
      >
        <p>
          This deletes all {plural(state.items.length, "item")} in your library and all{" "}
          {plural(state.resumes.length, "resume")}. Your account and contact details stay.
        </p>
      </ConfirmDialog>

      <div className="mt-8">
        <Button
          variant="ghost"
          onClick={() => {
            signOut();
            router.push("/sign-in");
          }}
        >
          Sign out
        </Button>
      </div>
    </div>
  );
}
