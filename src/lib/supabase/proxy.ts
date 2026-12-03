import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { publicEnv } from "@/lib/env";
import { isAuthCookie, sessionExpiresAt } from "@/lib/session";
import { retryingFetch } from "./retry-fetch";

const PUBLIC_PATHS = ["/login"];

/** Refreshes the Supabase session cookie and gates admin routes. */
export async function updateSession(request: NextRequest) {
  // Scheduled jobs carry no login; the route checks CRON_SECRET itself.
  if (request.nextUrl.pathname.startsWith("/api/cron/")) return NextResponse.next({ request });

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    publicEnv.supabaseUrl(),
    publicEnv.supabasePublishableKey(),
    {
      global: { fetch: retryingFetch },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
          Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
        },
      },
    },
  );

  // Validates the JWT (do not trust getSession() on the server).
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC_PATHS.some((p) => path === p || path.startsWith(`${p}/`));

  // A valid login still ends 8 hours after the admin signed in.
  const expiresAt = sessionExpiresAt(claims);
  const expired = Boolean(claims?.sub) && expiresAt !== null && Date.now() >= expiresAt;
  const isAuthenticated = Boolean(claims?.sub) && !expired;

  // On /login itself the old cookies are left alone: signing in replaces them.
  if (expired && !isPublic) {
    await revokeSession(supabase);
    const res = path.startsWith("/api/")
      ? NextResponse.json({ error: "Unauthorized" }, { status: 401 })
      : NextResponse.redirect(loginUrl(request, path, "expired"));
    for (const c of request.cookies.getAll()) if (isAuthCookie(c.name)) res.cookies.delete(c.name);
    return res;
  }

  if (!isAuthenticated && !isPublic) {
    if (path.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.redirect(loginUrl(request, path));
  }

  if (isAuthenticated && path === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/overview";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}

function loginUrl(request: NextRequest, path: string, error?: "expired") {
  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  if (error) url.searchParams.set("error", error);
  if (path !== "/") url.searchParams.set("next", path);
  return url;
}

/** Ends the session at Supabase too, so its refresh token can't be used again. Best effort. */
async function revokeSession(supabase: { auth: { getSession(): Promise<{ data: { session: { access_token: string } | null } }> } }) {
  const { data } = await supabase.auth.getSession(); // reads the cookie, no network call
  const token = data.session?.access_token;
  if (!token) return;
  await fetch(`${publicEnv.supabaseUrl()}/auth/v1/logout?scope=local`, {
    method: "POST",
    headers: { apikey: publicEnv.supabasePublishableKey(), Authorization: `Bearer ${token}` },
  }).catch(() => {});
}
