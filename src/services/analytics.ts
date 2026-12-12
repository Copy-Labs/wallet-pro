/**
 * Analytics
 *
 * PostHog is opt-in. Nothing is initialized or captured until the user turns
 * analytics on in Settings, and the choice is persisted locally.
 */

import posthog from "posthog-js"

import { WalletStorage } from "~utils/storageArea"

const CONSENT_KEY = "analytics_consent"

let consent = false
let initialized = false

function apiKey(): string | undefined {
  return import.meta.env.WXT_POSTHOG_KEY
}

function initAnalytics(): void {
  if (initialized || !consent || !apiKey()) return

  posthog.init(apiKey(), {
    api_host: import.meta.env.WXT_POSTHOG_HOST,
    defaults: "2025-05-24" as const,
    capture_pageview: false,
    autocapture: false
  })
  initialized = true
}

/** Read the persisted choice. Call once when the UI boots. */
export async function loadAnalyticsConsent(): Promise<boolean> {
  consent = (await new WalletStorage("local").get<boolean>(CONSENT_KEY)) === true
  if (consent) initAnalytics()
  return consent
}

export function getAnalyticsConsent(): boolean {
  return consent
}

/** Persist and apply the user's choice. */
export async function setAnalyticsConsent(enabled: boolean): Promise<void> {
  consent = enabled
  await new WalletStorage("local").set(CONSENT_KEY, enabled)

  if (enabled) {
    initAnalytics()
    if (initialized) posthog.opt_in_capturing()
  } else if (initialized) {
    posthog.opt_out_capturing()
    posthog.reset()
  }
}

/** Capture an event only when the user has opted in. */
export function captureAnalytics(
  event: string,
  properties?: Record<string, unknown>
): void {
  if (!consent || !initialized) return
  posthog.capture(event, properties)
}
