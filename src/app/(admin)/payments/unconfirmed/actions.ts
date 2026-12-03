"use server";

import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/auth";
import { runAction } from "@/lib/actions";
import type { ActionResult } from "@/lib/types";
import { getT } from "@/i18n/server";

type RecheckResult = { tranId: string; state: "paid" | "review" | "pending" | "expired" | "failed" | "unknown" | "error" };

/**
 * Ask ABA PayWay about these QRs, through the user payment app (it holds the PayWay keys
 * and the one place that records a payment, so nothing is ever recorded twice).
 * Any QR that was paid is recorded as a payment straight away.
 */
export async function checkWithAba(tranIds: string[]): Promise<ActionResult> {
  return runAction(async () => {
    await assertAdmin();
    const ids = [...new Set(tranIds.filter((id) => typeof id === "string" && /^[A-Z0-9]{1,20}$/.test(id)))].slice(0, 100);
    if (!ids.length) return { ok: false, error: "Nothing to check." };

    const base = process.env.USER_APP_URL?.trim().replace(/\/+$/, "");
    const secret = process.env.ADMIN_RECHECK_SECRET?.trim();
    if (!base || !secret) {
      return { ok: false, error: "Checking with ABA is not set up: add USER_APP_URL and ADMIN_RECHECK_SECRET to the admin app." };
    }

    let results: RecheckResult[];
    try {
      const res = await fetch(`${base}/api/payway/recheck`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${secret}` },
        body: JSON.stringify({ tranIds: ids }),
        cache: "no-store",
        signal: AbortSignal.timeout(58_000),
      });
      if (!res.ok) {
        console.error("[check with aba]", res.status, await res.text().catch(() => ""));
        return { ok: false, error: res.status === 401 ? "The payment app refused the request: check ADMIN_RECHECK_SECRET in both apps." : "Could not reach ABA right now. Please try again in a moment." };
      }
      results = ((await res.json()) as { results?: RecheckResult[] }).results ?? [];
    } catch (e) {
      console.error("[check with aba]", (e as Error).message);
      return { ok: false, error: "Could not reach the payment app. Please try again in a moment." };
    }

    const n = (s: RecheckResult["state"][]) => results.filter((r) => s.includes(r.state)).length;
    const paid = n(["paid"]);
    const review = n(["review"]);
    const notPaid = n(["pending", "expired", "failed", "unknown"]);
    const errors = n(["error"]);

    revalidatePath("/payments", "layout");
    revalidatePath("/residents");
    const t = await getT();
    const parts = [
      paid ? t("{n} paid and recorded", { n: paid }) : null,
      review ? t("{n} paid with a different amount (waiting for review)", { n: review }) : null,
      notPaid ? t("{n} unpaid", { n: notPaid }) : null,
      errors ? t("{n} could not be checked, try again", { n: errors }) : null,
    ].filter(Boolean);
    const message = t("Checked {n} with ABA: {result}.", { n: results.length, result: parts.join(" · ") || t("no answer") });
    return errors && !paid && !review && !notPaid ? { ok: false, error: message } : { ok: true, message };
  });
}
