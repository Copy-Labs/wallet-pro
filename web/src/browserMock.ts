/**
 * Browser shim for the wallet preview.
 *
 * The wallet UI runs inside an extension in production. When previewed as a
 * normal web page we provide the small subset of `webextension-polyfill` it
 * touches, backed by localStorage.
 */

type AreaName = "local" | "sync" | "session"

function createArea(name: AreaName) {
  const prefix = `walletpro:${name}:`

  const readAll = (): Record<string, unknown> => {
    const out: Record<string, unknown> = {}
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key?.startsWith(prefix)) continue
      try {
        out[key.slice(prefix.length)] = JSON.parse(localStorage.getItem(key)!)
      } catch {
        out[key.slice(prefix.length)] = localStorage.getItem(key)
      }
    }
    return out
  }

  return {
    get: async (keys?: string | string[] | null) => {
      const all = readAll()
      if (keys == null) return all
      const list = Array.isArray(keys) ? keys : [keys]
      return Object.fromEntries(list.filter((k) => k in all).map((k) => [k, all[k]]))
    },
    set: async (items: Record<string, unknown>) => {
      for (const [key, value] of Object.entries(items)) {
        localStorage.setItem(prefix + key, JSON.stringify(value))
      }
    },
    remove: async (keys: string | string[]) => {
      for (const key of Array.isArray(keys) ? keys : [keys]) {
        localStorage.removeItem(prefix + key)
      }
    },
    clear: async () => {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith(prefix)) localStorage.removeItem(key)
      }
    }
  }
}

const listeners: Array<(...args: unknown[]) => void> = []

const mock = {
  storage: {
    local: createArea("local"),
    sync: createArea("sync"),
    session: createArea("session"),
    onChanged: {
      addListener: (listener: (...args: unknown[]) => void) => listeners.push(listener),
      removeListener: (listener: (...args: unknown[]) => void) => {
        const index = listeners.indexOf(listener)
        if (index >= 0) listeners.splice(index, 1)
      }
    }
  },
  runtime: {
    getURL: (path: string) => path,
    sendMessage: async () => undefined,
    onMessage: { addListener: () => {}, removeListener: () => {}, hasListener: () => false },
    connect: () => ({
      postMessage: () => {},
      onMessage: { addListener: () => {} },
      onDisconnect: { addListener: () => {} },
      disconnect: () => {}
    }),
    onConnect: { addListener: () => {} },
    onInstalled: { addListener: () => {} },
    onStartup: { addListener: () => {} },
    lastError: undefined
  },
  tabs: {
    query: async () => [],
    sendMessage: async () => {},
    create: async () => ({}),
    update: async () => ({}),
    remove: async () => {},
    onCreated: { addListener: () => {}, removeListener: () => {} },
    onUpdated: { addListener: () => {}, removeListener: () => {} },
    onRemoved: { addListener: () => {}, removeListener: () => {} }
  },
  windows: {
    create: async () => ({}),
    update: async () => ({}),
    onCreated: { addListener: () => {}, removeListener: () => {} },
    onRemoved: { addListener: () => {}, removeListener: () => {} }
  },
  alarms: { create: () => {}, onAlarm: { addListener: () => {} } },
  permissions: { request: async () => true, contains: async () => true }
}

// Pages call `chrome.*` directly in a few places. Provide it without
// `runtime.getManifest`, so getEnhancedUiType() still detects a non-extension
// context and uses the web layout.
if (typeof (globalThis as any).chrome === "undefined") {
  ;(globalThis as any).chrome = {
    runtime: {
      getURL: (path: string) => path,
      sendMessage: async () => undefined,
      onMessage: { addListener: () => {}, removeListener: () => {} },
      connect: () => ({
        postMessage: () => {},
        onMessage: { addListener: () => {} },
        onDisconnect: { addListener: () => {} },
        disconnect: () => {}
      }),
      lastError: undefined
    },
    tabs: { create: async () => ({}), query: async () => [], sendMessage: async () => {} },
    storage: mock.storage,
    alarms: mock.alarms
  }
}

export default mock
