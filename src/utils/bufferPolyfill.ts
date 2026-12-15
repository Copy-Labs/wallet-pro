/**
 * Node Buffer polyfill for extension pages.
 *
 * Some bundled dependencies (bip39's seed/entropy helpers) reference the
 * Node global `Buffer`, which does not exist in browser extension pages.
 * Importing this module installs the `buffer` package polyfill once, at
 * module evaluation time, before any of those code paths run.
 */
import { Buffer } from "buffer"

if (typeof (globalThis as { Buffer?: unknown }).Buffer === "undefined") {
  ;(globalThis as { Buffer?: unknown }).Buffer = Buffer
}

export {}
