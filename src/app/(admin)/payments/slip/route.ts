import { NextResponse, type NextRequest } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/** How long a signed screenshot link works, and how long the browser may reuse it (a little less). */
const SIGNED_SECONDS = 60 * 60;
const BROWSER_CACHE_SECONDS = 50 * 60;

/**
 * GET /payments/slip?p=<path in "payment-slips"> → the private screenshot, through a short-lived link.
 * The Payments page links every screenshot here instead of signing them all before it can show,
 * so only the screenshots actually shown on screen are signed, when the browser asks for them.
 */
export async function GET(request: NextRequest) {
  const path = request.nextUrl.searchParams.get("p") ?? "";
  if (!path || path.length > 500 || path.includes("..")) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!(await getCurrentAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = await createClient();
  const { data, error } = await supabase.storage.from("payment-slips").createSignedUrl(path, SIGNED_SECONDS);
  if (error || !data?.signedUrl) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const res = NextResponse.redirect(data.signedUrl, 302);
  // Only this admin's browser keeps it; opening the same screenshot again doesn't ask the server.
  res.headers.set("Cache-Control", `private, max-age=${BROWSER_CACHE_SECONDS}`);
  return res;
}
