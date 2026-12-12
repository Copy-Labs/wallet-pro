// The existing bridge initialization runs on import.
import "~contents/bridge"

export default defineContentScript({
  matches: ["<all_urls>"],
  runAt: "document_start",
  main() {}
})