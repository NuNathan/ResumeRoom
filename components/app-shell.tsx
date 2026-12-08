"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { BookOpen, FileText, LogOut, RotateCcw, Settings } from "lucide-react";
import { loadSampleData, signOut, useAppState, useLibrary } from "@/lib/store";
import type { AppState } from "@/lib/types";
import { Logo, Menu, Toaster, cx, toast } from "./ui";

/** Library state for pages inside the app shell. Suspends until loaded in the browser. */
export const useApp = useLibrary;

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
  const name = state.session?.name || state.profile.name || "You";
  const email = state.session?.email || state.profile.email;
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
        {
          label: "Load sample library",
          icon: <RotateCcw />,
          onSelect: () => {
            loadSampleData();
            toast("Loaded the sample library");
          },
        },
        "divider",
        {
          label: "Sign out",
          icon: <LogOut />,
          onSelect: () => {
            signOut();
            router.push("/sign-in");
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
        <Link href="/library" className="rounded-sm" aria-label="Longlist, go to library">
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

/** Shown while the library loads from browser storage. Pages wrap their content in Suspense with this. */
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

export function AppShell({ children }: { children: ReactNode }) {
  const state = useAppState();
  return (
    <>
      <a
        href="#main"
        className="sr-only z-50 rounded-control bg-ink px-3 py-2 text-white focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <TopBar state={state} />
      <main id="main">{children}</main>
      <Toaster />
    </>
  );
}
