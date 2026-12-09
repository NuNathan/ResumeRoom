import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

/* Shared by every component test: a fresh page after each test, and Next's router stubbed. */

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

export const router = { push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() };
export const search = { params: new URLSearchParams() };

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => search.params,
  usePathname: () => "/",
}));

// Links are plain anchors here; navigation itself is covered by the browser tests.
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  type Props = { href: string; children?: import("react").ReactNode };
  return {
    default: ({ href, children, ...rest }: Props) => createElement("a", { href, ...rest }, children),
  };
});
