import { convexAuthNextjsProxy, nextjsProxyRedirect } from "@/lib/convexAuth";

/** Pages only signed-in people can open. */
const APP = /^\/(library|resumes|account)(\/|$)/;
/** Pages for signing in; signed-in people go to their library instead. */
const SIGN_IN = /^\/(sign-in|create-account)$/;

// The email-link landing pages (/validate-email, /reset-password) stay open to everyone:
// the person opening them isn't signed in yet.
export default convexAuthNextjsProxy(async (request, { isAuthenticated }) => {
  const path = request.nextUrl.pathname;
  if (APP.test(path) && !(await isAuthenticated())) return nextjsProxyRedirect(request, "/sign-in");
  if (SIGN_IN.test(path) && (await isAuthenticated())) return nextjsProxyRedirect(request, "/library");
  // The home page has nothing of its own, so it never renders (a redirect() there trips Next's `instant` check).
  if (path === "/") return nextjsProxyRedirect(request, (await isAuthenticated()) ? "/library" : "/sign-in");
});

export const config = {
  // Everything except the auth routes (they set their own cookies), Next internals and static files.
  matcher: ["/((?!auth/|_next/|.*\\..*).*)"],
};
