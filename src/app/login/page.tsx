import Image from "next/image";
import { LoginForm } from "./login-form";
import { getT } from "@/i18n/server";
import { PrefsControls } from "@/i18n/prefs";


const ERRORS: Record<string, string> = {
  unauthorized: "Your session has expired or you do not have administrator access.",
  expired: "You were signed out automatically after 8 hours. Please sign in again.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : undefined;
  const error = typeof sp.error === "string" ? ERRORS[sp.error] : undefined;
  const t = await getT();

  return (
    <div className="relative flex min-h-screen items-center justify-center px-4 py-12">
      <div className="absolute right-3 top-3">
        <PrefsControls />
      </div>
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <Image src="/logo.png" alt="" unoptimized width={72} height={72} className="rounded-full" priority />
          <h1 className="mt-4 text-xl font-semibold text-slate-900">{t("Dormitory Administration")}</h1>
          <p className="mt-1 text-sm text-slate-500">{t("Sign in to manage dormitory payments")}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-surface p-6 shadow-sm">
          <LoginForm next={next} initialError={error} />
        </div>
        <p className="mt-6 text-center text-xs text-slate-400">{t("Authorized administrators only. All actions are logged.")}</p>
      </div>
    </div>
  );
}
