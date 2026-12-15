/**
 * Passkey registration ceremony page.
 *
 * Extension pages cannot be a WebAuthn relying party (their origin host is
 * the extension id, not a registrable domain), so credential creation runs
 * here on the wallet's web origin. The extension opens this page in a new
 * tab with a single-use `nonce`; on success the public key material is
 * posted back to the opener, which validates the nonce before trusting it.
 * Only public values cross this boundary - the private key never leaves
 * the authenticator.
 */

const params = new URLSearchParams(window.location.search)
const nonce = params.get("nonce") ?? ""
const rpId = params.get("rpId") || window.location.hostname

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  let binary = ""
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

const root = document.getElementById("root")!
root.innerHTML = `
  <main style="font-family: system-ui, sans-serif; max-width: 420px; margin: 48px auto; padding: 24px;">
    <h1 style="font-size: 20px;">Create a passkey for Wallet Pro</h1>
    <p style="color: #555;">
      Your device will ask you to confirm. The passkey stays on your device;
      only its public key is shared with your wallet.
    </p>
    <button id="create" style="padding: 10px 18px; font-size: 15px; cursor: pointer;">
      Create passkey
    </button>
    <p id="status" style="color: #555; white-space: pre-wrap;"></p>
    <textarea id="fallback" rows="6" style="width: 100%; display: none;" readonly></textarea>
  </main>
`

const statusEl = document.getElementById("status")!
const fallback = document.getElementById("fallback") as HTMLTextAreaElement
const button = document.getElementById("create") as HTMLButtonElement

function report(payload: Record<string, unknown>) {
  // Show the payload as a manual fallback (e.g. when there is no opener).
  fallback.style.display = "block"
  fallback.value = JSON.stringify(payload)
  if (window.opener && !window.opener.closed) {
    window.opener.postMessage(payload, "*")
  }
}

button.addEventListener("click", async () => {
  button.disabled = true
  statusEl.textContent = "Waiting for your device…"
  try {
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rp: { name: "Wallet Pro", id: rpId },
        user: {
          id: crypto.getRandomValues(new Uint8Array(16)),
          name: "wallet-pro-user",
          displayName: "Wallet Pro user"
        },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }],
        attestation: "direct",
        authenticatorSelection: {
          residentKey: "required",
          userVerification: "required"
        },
        timeout: 120_000
      }
    })) as PublicKeyCredential | null
    if (!cred) throw new Error("Credential creation was cancelled")

    const response = cred.response as AuthenticatorAttestationResponse
    const withPublicKey = (obj: unknown) =>
      (obj as { getPublicKey?: () => ArrayBuffer | null }).getPublicKey?.() ?? null
    const spki = withPublicKey(response) ?? withPublicKey(cred)
    if (!spki) throw new Error("Authenticator returned no public key")

    report({
      type: "walletpro-passkey-registration",
      nonce,
      credentialId: cred.id,
      publicKeySpkiBase64: toBase64(spki)
    })
    statusEl.textContent = "Passkey created - you can close this tab."
  } catch (error) {
    const message = error instanceof Error ? error.message : "Passkey creation failed"
    report({
      type: "walletpro-passkey-registration",
      nonce,
      error: message
    })
    statusEl.textContent = `Failed: ${message}`
    button.disabled = false
  }
})
