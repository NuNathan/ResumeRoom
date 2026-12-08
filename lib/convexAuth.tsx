import type { ReactNode } from "react";
import { getFunctionName } from "convex/server";
import { setupConvexAuthNextjs } from "@convex-dev/auth/ssr/nextjs";
// Not a public entry point of the package, so it's imported by path. See ConvexAuthServerProvider.
import { ConvexAuthNextjsProvider } from "../node_modules/@convex-dev/auth/dist/ssr/nextjs/client.js";
import { api } from "@/convex/_generated/api";

const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL!;

export const { convexAuthNextjsProxy, nextjsProxyRedirect, convexAuthNextjsAccessToken, isAuthenticatedNextjs } =
  setupConvexAuthNextjs({
    convexUrl,
    refreshSession: api.auth.refreshSession,
    isAuthenticated: api.auth.isAuthenticated,
  });

/**
 * Reads the session token from the cookie and hands it to the client provider, so the
 * Convex client starts out signed in.
 *
 * Same as the package's `ConvexAuthNextjsServerProvider`, except that one loads the
 * client provider with a dynamic `import()`. Next's dev-time instant-navigation check
 * can't load a client component that way ("module factory is not available"), so every
 * page reported "Could not validate `instant`". A static import works.
 * Recheck when upgrading @convex-dev/auth past 2.1.0.
 */
export async function ConvexAuthServerProvider({ children }: { children: ReactNode }) {
  const initialToken = await convexAuthNextjsAccessToken();
  return (
    <ConvexAuthNextjsProvider
      convexUrl={convexUrl}
      initialToken={initialToken}
      isAuthenticatedFunctionName={getFunctionName(api.auth.isAuthenticated)}
    >
      {children}
    </ConvexAuthNextjsProvider>
  );
}
