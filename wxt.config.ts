import path from "node:path"

import { defineConfig } from "wxt"

// WXT runs alongside the Plasmo build during the migration
// (see plans/wxt-migration.md). Output goes to .output/, never over build/.
export default defineConfig({
  srcDir: "src",
  modules: ["@wxt-dev/module-react"],
  manifest: {
    name: "Wallet Pro",
    homepage_url: "https://copy-labs.github.io/wallet-pro/",
    description:
      "This is a modern wallet that works, built for devs, learning, experimenting and testing",
    permissions: ["storage", "unlimitedStorage", "activeTab", "scripting", "alarms"],
    host_permissions: ["http://*/*", "https://*/*", "file://*/*"]
  },
  vite: () => ({
    resolve: {
      // The codebase uses both `~/x` and `~x` forms of the tsconfig `~*` alias.
      alias: [{ find: /^~\/?/, replacement: `${path.resolve("src")}/` }]
    },
    define: {
      // Some wallet dependencies reference Node's `global` in browser code.
      global: "globalThis"
    }
  })
})
