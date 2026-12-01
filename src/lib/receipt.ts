import "server-only";
import { createHmac } from "node:crypto";

/**
 * A link to a payment's receipt image on the student payment app (USER_APP_URL), signed
 * exactly like the user app signs it (user/src/lib/receipt.ts: HMAC with the shared
 * Supabase service role key), so only someone given the link can open it.
 * Null when USER_APP_URL or SUPABASE_SERVICE_ROLE_KEY is not set in the admin app.
 */
export function receiptLink(reference: string): string | null {
  const base = process.env.USER_APP_URL?.trim().replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return null;
  const sig = createHmac("sha256", key).update(`receipt:${reference}`).digest("base64url").slice(0, 32);
  return `${base}/receipt/${encodeURIComponent(reference)}?sig=${sig}`;
}
