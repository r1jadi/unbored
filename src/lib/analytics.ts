/**
 * Product analytics (PostHog).
 *
 * Browser-only: PostHog is initialised after hydration and never during SSR.
 * The project key is a *public* ingestion key (`phc_...`), designed to ship in
 * the bundle like the Supabase publishable key. Without it every function here
 * is a no-op, so local development and tests send nothing.
 *
 * Page views are captured automatically on client-side navigation
 * (`defaults` turns on `capture_pageview: "history_change"`). Identity follows
 * the auth session: a signed-in user is identified by their account id only —
 * never by email — and signing out resets the anonymous id.
 *
 * Consent comes first (`lib/consent.ts`): PostHog sets cookies, so it starts
 * only once the visitor accepts analytics in the cookie pop-up, and stops
 * capturing the moment they withdraw it.
 */

import type { PostHog } from "posthog-js";

import { publicConfig } from "./config";
import { getConsent } from "./consent";

const { key, host } = publicConfig.posthog;

/**
 * The library itself is loaded only once a visitor has accepted analytics. It is
 * almost half of what every page would otherwise download, and a visitor who picks
 * "Essentials only" never needs it. Calls made while it loads wait for it, in order.
 */
let client: Promise<PostHog | null> | null = null;

function withClient(run: (posthog: PostHog) => void): void {
  void client?.then((posthog) => {
    if (posthog) run(posthog);
  });
}

export function isAnalyticsEnabled(): boolean {
  return key !== "" && typeof window !== "undefined" && import.meta.env?.MODE !== "test";
}

export function initAnalytics(): void {
  if (client || !isAnalyticsEnabled() || !getConsent()?.analytics) return;
  client = import("posthog-js").then(
    ({ default: posthog }) => {
      posthog.init(key, {
        api_host: host,
        defaults: "2026-08-30",
        person_profiles: "identified_only",
        // Inputs can hold passwords, emails and usernames; recordings never see them.
        session_recording: { maskAllInputs: true },
      });
      return posthog;
    },
    // A blocked or failed download leaves analytics off; nothing else depends on it.
    () => null,
  );
}

/** Follows a change of mind: starts analytics on consent, stops it on withdrawal. */
export function applyAnalyticsConsent(allowed: boolean): void {
  if (allowed) {
    if (client) withClient((posthog) => posthog.opt_in_capturing());
    else initAnalytics();
    return;
  }
  withClient((posthog) => {
    posthog.opt_out_capturing();
    posthog.reset();
  });
}

/** Ties subsequent events to an account. Call with the user id, never an email. */
export function identifyUser(userId: string, properties?: Record<string, unknown>): void {
  withClient((posthog) => {
    if (posthog.get_distinct_id() === userId) return;
    posthog.identify(userId, properties);
  });
}

/** Starts a fresh anonymous identity, e.g. after sign-out. */
export function resetAnalytics(): void {
  withClient((posthog) => posthog.reset());
}

export function track(event: string, properties?: Record<string, unknown>): void {
  withClient((posthog) => posthog.capture(event, properties));
}
