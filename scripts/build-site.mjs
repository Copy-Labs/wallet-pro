/**
 * Builds the public GitHub Pages site:
 *   site/index.html    - small landing page
 *   site/privacy.html  - rendered from PRIVACY_POLICY.md (single source of truth)
 *   site/terms.html    - rendered from TERMS_OF_SERVICE.md
 *
 * Run with: node scripts/build-site.mjs
 */
import fs from "node:fs"
import path from "node:path"

const OUT_DIR = path.resolve("site")

function escapeHtml(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}

function inline(text) {
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/`(.+?)`/g, "<code>$1</code>")
    .replace(/\[(.+?)\]\((https?:[^)]+)\)/g, '<a href="$2">$1</a>')
}

function markdownToHtml(markdown) {
  const lines = markdown.split(/\r?\n/)
  const out = []
  let paragraph = []
  let inList = false

  const flushParagraph = () => {
    if (paragraph.length) {
      out.push(`<p>${inline(paragraph.join(" "))}</p>`)
      paragraph = []
    }
  }
  const closeList = () => {
    if (inList) {
      out.push("</ul>")
      inList = false
    }
  }

  for (const line of lines) {
    const heading = line.match(/^(#{1,3})\s+(.*)$/)
    if (heading) {
      flushParagraph()
      closeList()
      const level = heading[1].length
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`)
      continue
    }

    if (/^- /.test(line)) {
      flushParagraph()
      if (!inList) {
        out.push("<ul>")
        inList = true
      }
      out.push(`<li>${inline(line.slice(2))}</li>`)
      continue
    }

    if (line.trim() === "") {
      flushParagraph()
      closeList()
      continue
    }

    if (line.startsWith(">")) {
      flushParagraph()
      closeList()
      out.push(`<blockquote>${inline(line.replace(/^>\s?/, ""))}</blockquote>`)
      continue
    }

    closeList()
    paragraph.push(line.trim())
  }

  flushParagraph()
  closeList()
  return out.join("\n")
}

const page = (title, body) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title}</title>
    <style>
      :root { color-scheme: light dark; --bg:#fff; --fg:#111; --muted:#666; --border:#e5e5e5; --accent:#2f8f46; }
      @media (prefers-color-scheme: dark) { :root { --bg:#0d0d0d; --fg:#f5f5f5; --muted:#a3a3a3; --border:#262626; --accent:#46a758; } }
      * { box-sizing: border-box; }
      body { margin:0; background:var(--bg); color:var(--fg); font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif; line-height:1.65; }
      main { max-width: 720px; margin: 0 auto; padding: 48px 24px 96px; }
      header { border-bottom:1px solid var(--border); margin-bottom:32px; padding-bottom:16px; }
      header a { color:var(--fg); text-decoration:none; font-weight:600; }
      h1 { letter-spacing:-0.02em; line-height:1.2; }
      h2 { margin-top:32px; letter-spacing:-0.01em; }
      h3 { margin-top:24px; }
      a { color:var(--accent); }
      code { background:var(--border); padding:2px 5px; border-radius:5px; font-size:0.9em; }
      ul { padding-left:20px; }
      li { margin:6px 0; }
      blockquote { margin:16px 0; padding-left:14px; border-left:3px solid var(--border); color:var(--muted); }
      footer { margin-top:48px; border-top:1px solid var(--border); padding-top:16px; color:var(--muted); font-size:14px; }
    </style>
  </head>
  <body>
    <main>
      <header><a href="./index.html">Wallet Pro</a></header>
      ${body}
      <footer>Wallet Pro - an open Ethereum wallet for developers and testers.</footer>
    </main>
  </body>
</html>
`

fs.mkdirSync(OUT_DIR, { recursive: true })

const docs = [
  { source: "PRIVACY_POLICY.md", output: "privacy.html", title: "Wallet Pro Privacy Policy" },
  { source: "TERMS_OF_SERVICE.md", output: "terms.html", title: "Wallet Pro Terms of Service" }
]

for (const doc of docs) {
  const markdown = fs.readFileSync(path.resolve(doc.source), "utf8")
  fs.writeFileSync(path.join(OUT_DIR, doc.output), page(doc.title, markdownToHtml(markdown)))
}

fs.writeFileSync(
  path.join(OUT_DIR, "index.html"),
  page(
    "Wallet Pro",
    `<h1>Wallet Pro</h1>
     <p>An open Ethereum wallet for developers and testers.</p>
     <ul>
       <li><a href="./privacy.html">Privacy policy</a></li>
       <li><a href="./terms.html">Terms of service</a></li>
       <li><a href="https://github.com/Copy-Labs/wallet-pro">Source code</a></li>
       <li><a href="https://github.com/Copy-Labs/wallet-pro/issues">Report an issue</a></li>
     </ul>`
  )
)

console.log("wrote site/index.html, site/privacy.html and site/terms.html")
