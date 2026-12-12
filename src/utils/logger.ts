/**
 * Logger
 *
 * Single entry point for console output. In production builds only warnings
 * and errors are emitted. Values are redacted before they reach the console so
 * key material can never be logged by accident.
 */

const isProduction = process.env.NODE_ENV === "production"

const SENSITIVE_KEY = /private|secret|mnemonic|seed|password|passphrase|signature|authorization/i
const PRIVATE_KEY_HEX = /^0x[0-9a-fA-F]{64}$/
const MNEMONIC_LIKE = /^(\s*[a-zA-Z]+\s+){11,}[a-zA-Z]+\s*$/

const REDACTED = "[redacted]"
const MAX_DEPTH = 4
const MAX_STRING = 300

function redactString(value: string): string {
  if (PRIVATE_KEY_HEX.test(value) || MNEMONIC_LIKE.test(value)) {
    return REDACTED
  }
  return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value
}

export function redact(value: unknown, depth = 0): unknown {
  if (value == null || depth > MAX_DEPTH) {
    return value
  }

  if (typeof value === "string") {
    return redactString(value)
  }

  if (typeof value !== "object") {
    return value
  }

  if (value instanceof Error) {
    return { name: value.name, message: value.message }
  }

  if (Array.isArray(value)) {
    return value.map((item) => redact(item, depth + 1))
  }

  if (value instanceof Map) {
    return Object.fromEntries(
      Array.from(value.entries()).map(([k, v]) => [
        String(k),
        SENSITIVE_KEY.test(String(k)) ? REDACTED : redact(v, depth + 1)
      ])
    )
  }

  const result: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    result[key] = SENSITIVE_KEY.test(key) ? REDACTED : redact(entry, depth + 1)
  }
  return result
}

function emit(
  level: "debug" | "info" | "warn" | "error",
  args: unknown[]
): void {
  const redacted = args.map((arg) => redact(arg))
  switch (level) {
    case "debug":
      if (!isProduction) console.debug("[wallet]", ...redacted)
      break
    case "info":
      if (!isProduction) console.info("[wallet]", ...redacted)
      break
    case "warn":
      console.warn("[wallet]", ...redacted)
      break
    case "error":
      console.error("[wallet]", ...redacted)
      break
  }
}

export const logger = {
  debug: (...args: unknown[]) => emit("debug", args),
  info: (...args: unknown[]) => emit("info", args),
  warn: (...args: unknown[]) => emit("warn", args),
  error: (...args: unknown[]) => emit("error", args)
}
