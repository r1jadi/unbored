import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useNavigate,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { rootSeo, SITE_NAME } from "../lib/seo";
import { useDocumentTitle } from "@/lib/document-title";
import { AppShell } from "@/components/layout/AppShell";
import { FrameMeter } from "@/components/dev/FrameMeter";
import { SafeAreaDiagnostics } from "@/components/dev/SafeAreaDiagnostics";
import { Toaster } from "@/components/ui/sonner";
import { GuestRunClaimer } from "@/components/game/GuestRunClaimer";
import { useTwoFactorRequired } from "@/lib/auth/security";
import { initializeSession, SESSION_BOOT_SCRIPT, useAuth } from "@/lib/auth/session";
import { feedBootScript } from "@/lib/games/catalog";
import { applyAnalyticsConsent, identifyUser, resetAnalytics } from "@/lib/analytics";
import { useConsent } from "@/lib/consent";
import { ADSENSE_CLIENT, adsAllowedOn, loadAdSense } from "@/lib/ads";
import { CookieConsent } from "@/components/layout/CookieConsent";
import { LogoLoader } from "@/components/layout/Logo";
import { ACCESSIBILITY_BOOT_SCRIPT, restoreAccessibility } from "@/lib/settings/accessibility";
import { NEW_YEAR_BOOT_SCRIPT, restoreNewYearTheme } from "@/lib/settings/new-year";
import { STYLE_NONCE_BOOT_SCRIPT } from "@/lib/csp";
import { currentLanguage, LanguageProvider, t } from "@/lib/settings/language";
import { ThemeProvider } from "@/lib/settings/theme";
import { startPushSync } from "@/lib/notifications/push";
import { startTimeZoneSync } from "@/lib/time-zone-sync";
import { startInstallCapture } from "@/lib/engagement/ask";
import { registerServiceWorker } from "@/lib/service-worker";

// The browser's own install bar would show on arrival; it waits for a third game instead.
if (typeof window !== "undefined") startInstallCapture();

// Full-screen flows rendered without the main navigation.
const BARE = [
  "/admin",
  "/play",
  "/results",
  "/welcome",
  "/onboarding",
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
  "/account-created",
  "/auth/callback",
  "/two-factor",
  "/og-card",
];

/**
 * Supabase falls back to the project's Site URL (the home page) when the
 * `emailRedirectTo` it was given is missing from the redirect allowlist. The
 * confirmation then lands on `/` carrying tokens nobody reads, and the visitor
 * is left signed out. Hand any such landing to `/auth/callback`, which is the
 * one screen that verifies them. Returns true when it navigated away.
 */
function forwardStrayAuthRedirect(): boolean {
  const { pathname, search, hash } = window.location;
  if (pathname.startsWith("/auth/callback")) return false;
  const query = new URLSearchParams(search);
  const fragment = new URLSearchParams(hash.replace(/^#/, ""));
  const carriesAuth =
    fragment.has("access_token") ||
    (fragment.has("error") && fragment.has("error_description")) ||
    query.has("token_hash") ||
    // `?code` alone is too generic to claim on every page; Supabase only ever
    // sends it to the Site URL itself.
    (pathname === "/" && query.has("code"));
  if (!carriesAuth) return false;
  // Fragment errors become query parameters, which is where the callback reads them.
  if (fragment.has("error")) {
    for (const key of ["error", "error_description"]) {
      const value = fragment.get(key);
      if (value !== null) query.set(key, value);
    }
  }
  const nextSearch = query.toString();
  const nextHash = fragment.has("access_token") ? hash : "";
  window.location.replace(`/auth/callback${nextSearch ? `?${nextSearch}` : ""}${nextHash}`);
  return true;
}

// Paths a signed-in visitor may reach while registration is unfinished: the
// screen that completes it, the auth screens that can end or switch the
// session, and the legal documents the sign-up steps reference.
const UNFINISHED_SIGNUP_PATHS = [
  "/signup",
  "/login",
  "/welcome",
  "/onboarding",
  "/verify-email",
  "/forgot-password",
  "/reset-password",
  "/auth",
  "/two-factor",
  "/terms",
  "/privacy",
  "/about",
  "/support",
  "/delete-account",
];

// Where a session that still owes its second step may be: the prompt, a way to leave,
// and the documents that are public anyway.
const TWO_FACTOR_FREE_PATHS = [
  "/two-factor",
  "/login",
  "/auth",
  "/reset-password",
  "/terms",
  "/privacy",
  "/about",
  "/support",
  "/delete-account",
];

function NotFoundComponent() {
  useDocumentTitle(t("Page not found"));
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">{t("Page not found")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("The page you're looking for doesn't exist or has been moved.")}
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {t("Go home")}
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          {t("This page didn't load")}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("Something went wrong on our end. You can try refreshing or head back home.")}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {t("Try again")}
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            {t("Go home")}
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: ({ matches }) => {
    // Canonical URL, `robots` directive and site-level structured data come from
    // the matched pathname, so each route only states its own title/description
    // and private routes are excluded from indexing in exactly one place.
    const page = rootSeo(matches[matches.length - 1]?.pathname ?? "/");
    // A route's own title wins over this one. Only the root matched means no
    // route did, and the 404 page needs a title of its own rather than none.
    const notFound = matches.length <= 1 || matches.some((match) => match.status === "notFound");
    return {
      meta: [
        { charSet: "utf-8" },
        { title: notFound ? t("Page not found — {SITE_NAME}", { SITE_NAME }) : SITE_NAME },
        { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
        { name: "theme-color", content: "#16171b" },
        // Lets AdSense verify the site from the server-rendered page, since the
        // ad script itself only loads after hydration.
        { name: "google-adsense-account", content: ADSENSE_CLIENT },
        { name: "apple-mobile-web-app-capable", content: "yes" },
        { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
        { name: "apple-mobile-web-app-title", content: "Unbored" },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
        ...page.meta,
      ],
      scripts: [
        // First, so libraries that add <style> at load get the CSP nonce.
        { children: STYLE_NONCE_BOOT_SCRIPT },
        { children: ACCESSIBILITY_BOOT_SCRIPT },
        { children: NEW_YEAR_BOOT_SCRIPT },
        { children: SESSION_BOOT_SCRIPT },
        // Starts the feed's first page while the app's code downloads.
        { children: feedBootScript() },
        ...(page.scripts ?? []),
        // Google AdSense is loaded after hydration: see src/lib/ads.ts.
      ],
      links: [
        {
          rel: "stylesheet",
          href: appCss,
        },
        { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
        { rel: "icon", type: "image/png", href: "/favicon.png" },
        { rel: "apple-touch-icon", sizes: "180x180", href: "/apple-touch-icon.png?v=2" },
        { rel: "manifest", href: "/manifest.webmanifest" },
        ...page.links,
      ],
    };
  },
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    // The boot script in `head` adds the accessibility classes before hydration.
    <html lang={currentLanguage()} className="dark" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <ThemeProvider>
          <LanguageProvider>{children}</LanguageProvider>
        </ThemeProvider>
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const path = useRouterState({ select: (st) => st.location.pathname });
  const navigate = useNavigate();
  const bare = BARE.some((p) => path.startsWith(p));
  const auth = useAuth();
  const consent = useConsent();
  const analyticsAllowed = consent?.analytics === true;

  useEffect(() => {
    restoreAccessibility();
    restoreNewYearTheme();
  }, []);

  // Restore a persisted session after hydration, never during SSR: the server
  // render and the first client render must agree (both anonymous), and the
  // restored token is re-validated against the API before it is trusted.
  useEffect(() => {
    if (forwardStrayAuthRedirect()) return;
    void initializeSession();
    registerServiceWorker();
    startPushSync();
    startTimeZoneSync();
  }, []);

  // PostHog identity follows the session: the account id once signed in, a
  // fresh anonymous id after signing out ("restoring" changes nothing yet).
  const analyticsUserId = auth.status === "authenticated" ? auth.session.userId : undefined;
  const analyticsRole = auth.status === "authenticated" ? auth.session.role : undefined;
  // Analytics runs only with the visitor's consent (the cookie pop-up), and
  // follows it when they change their mind in Settings.
  useEffect(() => {
    if (consent === undefined) return;
    applyAnalyticsConsent(analyticsAllowed);
  }, [consent, analyticsAllowed]);
  // Ads load after hydration, never during SSR, and only on content pages: not
  // on game, sign-in, account, error or "not found" screens (see lib/ads.ts).
  // Google asks for ad consent where the law needs it.
  const pageFailed = useRouterState({
    select: (st) => st.matches.some((m) => m.status === "notFound" || m.status === "error"),
  });
  useEffect(() => {
    if (adsAllowedOn(path, pageFailed)) loadAdSense();
  }, [path, pageFailed]);
  useEffect(() => {
    if (auth.status === "restoring" || !analyticsAllowed) return;
    if (analyticsUserId) identifyUser(analyticsUserId, { role: analyticsRole });
    else resetAnalytics();
  }, [auth.status, analyticsUserId, analyticsRole, analyticsAllowed]);

  // A session without a finished registration (see `lib/users/registration`)
  // means the account is not fully created yet, so the app routes to the screen
  // that completes it. The server's answer drives this: `onboarded` is omitted
  // when it could not be read, which must never restart onboarding for anyone.
  const unfinishedSignup = auth.status === "authenticated" && auth.session.onboarded === false;
  const finishingSignup =
    unfinishedSignup && !UNFINISHED_SIGNUP_PATHS.some((p) => path.startsWith(p));

  useEffect(() => {
    if (finishingSignup) void navigate({ to: "/signup", replace: true });
  }, [finishingSignup, navigate]);

  // Two-step verification is enforced by the database; this is only the way to the
  // prompt, so a player isn't left on screens that all refuse them.
  const twoFactorRequired = useTwoFactorRequired();
  const owesCode = twoFactorRequired && !TWO_FACTOR_FREE_PATHS.some((p) => path.startsWith(p));
  useEffect(() => {
    if (owesCode) void navigate({ to: "/two-factor", search: { next: path }, replace: true });
    // `path` is where they were headed at the moment the prompt became due.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owesCode, navigate]);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required somewhere below: nested routes render through <Outlet />.
          Removing it breaks all child routes. */}
      {auth.status === "restoring" ? (
        // A stored session is being checked with the server: show neither the
        // signed-in nor the signed-out screens until that answer arrives.
        <LogoLoader label={t("Restoring your session")} />
      ) : finishingSignup ? (
        // Registration is incomplete: neither the app nor the signed-out
        // screens are the right thing to show for the one tick before the
        // redirect above lands.
        <LogoLoader label={t("Finishing your sign-up")} />
      ) : bare ? (
        <Outlet />
      ) : (
        <AppShell>
          <Outlet />
        </AppShell>
      )}
      {/* A guest run the player asked to keep is saved once they have an account. */}
      <GuestRunClaimer />
      {/* Dev-only safe-area/PWA probe (dead-code-eliminated in production). */}
      {import.meta.env.DEV ? <SafeAreaDiagnostics /> : null}
      <FrameMeter />
      {/* The page draws under the status bar (`viewport-fit=cover`), so the
          toasts sit below the safe area — otherwise they hide behind the notch. */}
      <Toaster
        position="top-center"
        theme="dark"
        offset={{ top: "calc(var(--safe-top) + 24px)" }}
        mobileOffset={{ top: "calc(var(--safe-top) + 12px)" }}
      />
      {/* Asked once per browser, never over a game or the admin dashboard. */}
      {!path.startsWith("/play") && !path.startsWith("/admin") && !path.startsWith("/og-card") && (
        <CookieConsent />
      )}
    </QueryClientProvider>
  );
}
