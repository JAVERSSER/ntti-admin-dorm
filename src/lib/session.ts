/** An admin is signed out this long after signing in, whatever they are doing. */
export const SESSION_MAX_AGE_MS = 2 * 60 * 60 * 1000;

/** Supabase's login cookies: sb-<ref>-auth-token, and its chunks (.0, .1 …). */
export function isAuthCookie(name: string): boolean {
  return name.startsWith("sb-") && name.includes("-auth-token");
}

/**
 * When this login began, in ms. Read from the token's `amr` claim, whose timestamps
 * are set at sign-in and kept when the token is refreshed. null if the token has none.
 */
export function signedInAt(claims: { amr?: unknown } | null | undefined): number | null {
  if (!Array.isArray(claims?.amr)) return null;
  const times = claims.amr
    .map((e) => (typeof e === "object" && e && "timestamp" in e ? Number(e.timestamp) : NaN))
    .filter(Number.isFinite);
  return times.length ? Math.min(...times) * 1000 : null;
}

/** When this login ends (ms), or null if unknown. */
export function sessionExpiresAt(claims: { amr?: unknown } | null | undefined): number | null {
  const at = signedInAt(claims);
  return at === null ? null : at + SESSION_MAX_AGE_MS;
}
