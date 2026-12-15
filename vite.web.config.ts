import path from "node:path"

import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

/**
 * Web targets (served separately from the extension):
 *   /          -> landing page
 *   /app.html  -> wallet UI preview (same React Router pages as the popup)
 */
export default defineConfig({
  root: path.resolve(__dirname, "web"),
  plugins: [react()],
  resolve: {
    alias: [
      // The codebase uses both `~/x` and `~x` forms of the tsconfig `~*` alias.
      { find: /^~\/?/, replacement: `${path.resolve(__dirname, "src")}/` },
      // The wallet UI expects extension APIs; the preview provides a shim.
      {
        find: "webextension-polyfill",
        replacement: path.resolve(__dirname, "web/src/browserMock.ts")
      }
    ]
  },
  css: {
    // Reuse the project's postcss/tailwind config.
    postcss: __dirname
  },
  define: {
    // Some wallet dependencies reference Node's `global` in browser code.
    global: "globalThis"
  },
  build: {
    outDir: path.resolve(__dirname, "web/dist"),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        landing: path.resolve(__dirname, "web/index.html"),
        app: path.resolve(__dirname, "web/app.html"),
        passkey: path.resolve(__dirname, "web/passkey.html")
      }
    }
  }
})
