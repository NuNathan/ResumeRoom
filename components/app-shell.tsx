"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BookOpen, FileText, LogOut, Settings } from "lucide-react";
import { useConvex, useConvexAuth, useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { api } from "@/convex/_generated/api";
import { AppContext, ensureProfile, registerClient, useApp, type AppData } from "@/lib/store";
import type { AppState, Item, Resume } from "@/lib/types";
import { PacksDialog } from "./packs";
import { Logo, Menu, Toaster, cx, toast } from "./ui";

export { useApp };

/** The name typed on the create-account form, kept until the emailed link signs them in. */
export const PENDING_NAME_KEY = "resume-room:pending-name";

/** Sign out, then leave the app. */
export function useSignOut() {
  const { signOut } = useAuthActions();
  const router = useRouter();
  return async () => {
    await signOut();
    router.push("/sign-in");
  };
}

const NAV = [
  { href: "/library", label: "Library", icon: BookOpen },
  { href: "/resumes", label: "Resumes", icon: FileText },
] as const;

function NavLinks({ active }: { active?: string }) {
  return (
    <nav aria-label="Main" className="flex items-center gap-1">
      {NAV.map(({ href, label, icon: Icon }) => {
        const on = active?.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={on ? "page" : undefined}
            className={cx(
              "flex h-9 items-center gap-2 rounded-control px-3 text-sm font-semibold transition-colors",
              on ? "bg-ink text-white" : "text-ink-2 hover:bg-ink/[0.06] hover:text-ink",
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
            <span className="max-sm:sr-only">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function ActiveNav() {
  return <NavLinks active={usePathname()} />;
}

function AccountMenu({ state }: { state: AppState }) {
  const router = useRouter();
  const signOut = useSignOut();
  const name = state.profile.name || "You";
  const email = state.account.email || state.profile.email;
  const initials = name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <Menu
      label="Account"
      trigger={(p) => (
        <button
          {...p}
          aria-label={`Account menu for ${name}`}
          className="grid size-9 place-items-center rounded-full bg-ink text-xs font-bold tracking-wide text-white ring-offset-2 ring-offset-desk hover:ring-2 hover:ring-rule-strong"
        >
          {initials}
        </button>
      )}
      items={[
        { label: email ? `${name}, ${email}` : name, onSelect: () => router.push("/account") },
        "divider",
        { label: "Account settings", icon: <Settings />, onSelect: () => router.push("/account") },
        "divider",
        {
          label: "Sign out",
          icon: <LogOut />,
          onSelect: () => {
            signOut().catch(() => toast("Couldn't sign out. Check your connection and try again."));
          },
        },
      ]}
    />
  );
}

function TopBar({ state }: { state: AppState | null }) {
  return (
    <header className="sticky top-0 z-30 border-b border-rule bg-desk/90 backdrop-blur-md">
      <div className="mx-auto flex h-15 max-w-[90rem] items-center gap-3 px-4 sm:gap-6 sm:px-6">
        <Link href="/library" className="rounded-sm" aria-label="Resume Room, go to library">
          <Logo />
        </Link>
        <Suspense fallback={<NavLinks />}>
          <ActiveNav />
        </Suspense>
        <div className="ml-auto">{state ? <AccountMenu state={state} /> : <div className="size-9 rounded-full bg-desk-2" />}</div>
      </div>
    </header>
  );
}

/** Shown while the library loads. */
export function Placeholder() {
  return (
    <div className="mx-auto max-w-[90rem] px-6 py-10" aria-busy="true" aria-label="Loading your library">
      <div className="h-10 w-72 rounded-control bg-desk-2" />
      <div className="mt-4 h-4 w-96 max-w-full rounded bg-desk-2" />
      <div className="mt-10 grid gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-20 rounded-paper bg-desk-2/70" />
        ))}
      </div>
    </div>
  );
}

/** Loads the library and resumes, and makes the profile on someone's first visit. */
function useAppData(): AppState | null {
  const convex = useConvex();
  registerClient(convex);
  const router = useRouter();
  const { isAuthenticated, isLoading } = useConvexAuth();
  const library = useQuery(api.library.get);
  const resumes = useQuery(api.resumes.list);
  const account = useQuery(api.account.info);

  // The session ended (signed out in another tab, or expired): back to sign-in.
  useEffect(() => {
    if (!isLoading && !isAuthenticated) router.replace("/sign-in");
  }, [isLoading, isAuthenticated, router]);

  const creating = useRef(false);
  useEffect(() => {
    if (!library || library.profile || creating.current) return;
    creating.current = true;
    const name = localStorage.getItem(PENDING_NAME_KEY) ?? undefined;
    ensureProfile(name)
      .then(() => localStorage.removeItem(PENDING_NAME_KEY))
      .catch(() => {
        creating.current = false;
        toast("Couldn't set up your account. Reload the page to try again.");
      });
  }, [library]);

  return useMemo(() => {
    if (!library?.profile || !resumes || !account) return null;
    const { defaultResumeId, ...profile } = library.profile;
    return {
      account,
      profile,
      items: library.items as Item[],
      resumes: resumes as Resume[],
      defaultResumeId,
    };
  }, [library, resumes, account]);
}

/**
 * A promise that resolves with the data the first time it's loaded. Pages suspend on it.
 * It resolves during render, before the pages render, so they never wait on data that's
 * already here. Resolving again later does nothing.
 */
function useReady(state: AppState | null): Promise<AppState> {
  const [ready] = useState(() => {
    let resolve!: (s: AppState) => void;
    const promise = new Promise<AppState>((r) => (resolve = r));
    return { promise, resolve };
  });
  if (state) ready.resolve(state);
  return ready.promise;
}

export function AppShell({ children }: { children: ReactNode }) {
  const state = useAppData();
  const ready = useReady(state);
  const data = useMemo<AppData>(() => ({ state, ready }), [state, ready]);
  return (
    <>
      <a
        href="#main"
        className="sr-only z-50 rounded-control bg-ink px-3 py-2 text-white focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <TopBar state={state} />
      {/* Always render the page; it shows its own placeholder until the data loads (see useApp). */}
      <main id="main">
        <AppContext value={data}>
          {children}
          <PacksDialog />
        </AppContext>
      </main>
      <Toaster />
    </>
  );
}
