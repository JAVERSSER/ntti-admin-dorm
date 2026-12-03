import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Kantumruy_Pro } from "next/font/google";
import { ToastProvider } from "@/components/ui/toast";
import { THEME_COLORS, THEME_SCRIPT } from "@/i18n/core";
import { LEGACY_POLYFILLS } from "@/lib/legacy-polyfills";
import { I18nProvider } from "@/i18n/client";
import { getLang, getT, getTheme } from "@/i18n/server";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
// Khmer letters: Geist has none, so the browser falls through to this font for them.
const khmer = Kantumruy_Pro({ variable: "--font-khmer", subsets: ["khmer"], display: "swap" });

// Tab title in the admin's language (the layout already reads the language and theme cookies).
export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t("Dormitory Admin"),
    description: t("Dormitory payment management for administrators."),
    robots: { index: false, follow: false },
    icons: { icon: "/logo.png" },
  };
}

// Same phone setup as the user app: fit the screen width, browser bar in the header colour.
export async function generateViewport(): Promise<Viewport> {
  return {
    // Browser bar in the same colour as the header, light or dark (the theme toggle updates it too).
    themeColor: THEME_COLORS[await getTheme()],
    width: "device-width",
    initialScale: 1,
    // Android Chrome: the on-screen keyboard shrinks the page, so a pop-up's Save button stays above it.
    interactiveWidget: "resizes-content",
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const [lang, theme] = await Promise.all([getLang(), getTheme()]);
  return (
    // The theme script adds class="dark" before the page is drawn, so React must not complain about it.
    <html lang={lang} data-theme={theme} className={`${geistSans.variable} ${geistMono.variable} ${khmer.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: LEGACY_POLYFILLS }} />
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full bg-slate-50 text-slate-900">
        <I18nProvider lang={lang} theme={theme}>
          <ToastProvider>{children}</ToastProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
