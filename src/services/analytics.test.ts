// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from "vitest"

const store = vi.hoisted(() => ({ data: {} as Record<string, unknown> }))

vi.mock("~utils/storageArea", () => ({
  WalletStorage: class {
    async get(key: string) {
      return store.data[key]
    }
    async set(key: string, value: unknown) {
      store.data[key] = value
    }
  }
}))

vi.mock("posthog-js", () => ({
  default: {
    init: vi.fn(),
    capture: vi.fn(),
    opt_in_capturing: vi.fn(),
    opt_out_capturing: vi.fn(),
    reset: vi.fn()
  }
}))

async function loadModule() {
  return import("~services/analytics")
}

async function loadPosthog() {
  return (await import("posthog-js")).default as unknown as {
    init: ReturnType<typeof vi.fn>
    capture: ReturnType<typeof vi.fn>
    opt_in_capturing: ReturnType<typeof vi.fn>
    opt_out_capturing: ReturnType<typeof vi.fn>
    reset: ReturnType<typeof vi.fn>
  }
}

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  store.data = {}
  vi.stubEnv("WXT_POSTHOG_KEY", "test-key")
  vi.stubEnv("WXT_POSTHOG_HOST", "http://localhost")
})

describe("analytics consent", () => {
  it("captures nothing without consent", async () => {
    const { captureAnalytics } = await loadModule()
    const posthog = await loadPosthog()

    captureAnalytics("event")
    expect(posthog.init).not.toHaveBeenCalled()
    expect(posthog.capture).not.toHaveBeenCalled()
  })

  it("initializes and captures after opting in", async () => {
    const { captureAnalytics, setAnalyticsConsent } = await loadModule()
    const posthog = await loadPosthog()

    await setAnalyticsConsent(true)
    expect(posthog.init).toHaveBeenCalledOnce()

    captureAnalytics("event", { a: 1 })
    expect(posthog.capture).toHaveBeenCalledWith("event", { a: 1 })
  })

  it("persists and reloads the choice", async () => {
    const analytics = await loadModule()
    await analytics.setAnalyticsConsent(true)
    expect(store.data.analytics_consent).toBe(true)

    vi.resetModules()
    const reloaded = await loadModule()
    await expect(reloaded.loadAnalyticsConsent()).resolves.toBe(true)
  })

  it("opts out and stops capturing when disabled", async () => {
    const { captureAnalytics, setAnalyticsConsent } = await loadModule()
    const posthog = await loadPosthog()

    await setAnalyticsConsent(true)
    await setAnalyticsConsent(false)

    expect(posthog.opt_out_capturing).toHaveBeenCalled()
    expect(posthog.reset).toHaveBeenCalled()

    captureAnalytics("event")
    expect(posthog.capture).not.toHaveBeenCalled()
  })

  it("does not initialize without an API key", async () => {
    vi.stubEnv("WXT_POSTHOG_KEY", "")
    const { setAnalyticsConsent } = await loadModule()
    const posthog = await loadPosthog()

    await setAnalyticsConsent(true)
    expect(posthog.init).not.toHaveBeenCalled()
  })
})
