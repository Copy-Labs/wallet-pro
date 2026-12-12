// The existing provider injection runs on import.
import "~contents/inpage"

export default defineContentScript({
  matches: ["<all_urls>"],
  world: "MAIN",
  runAt: "document_start",
  main() {}
})