import Link from "next/link";
import { Logo } from "@/components/ui";
import { AuthDemo } from "./auth-demo";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(26rem,34rem)_1fr]">
      <div className="flex flex-col bg-sheet px-6 py-6 sm:px-12 lg:px-14">
        <Link href="/sign-in" className="self-start rounded-sm" aria-label="Longlist home">
          <Logo />
        </Link>
        <main className="flex flex-1 flex-col justify-center py-12">
          <div className="w-full max-w-[24rem]">{children}</div>
        </main>
        <p className="text-xs text-ink-3">Demo build. Any email and password will sign you in.</p>
      </div>
      <AuthDemo />
    </div>
  );
}
