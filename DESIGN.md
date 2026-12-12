# DESIGN.md

The design language for **Wallet Pro** — a browser-extension Ethereum wallet for developers and testers. This document covers the product UI (popup, tabs, approval windows), the web app, and a full spec for the marketing landing page.

---

## 1. Audience and positioning

| | |
| --- | --- |
| **Primary users** | Web3 developers, testers and learners who need a wallet they can inspect and experiment with |
| **Secondary users** | Curious newcomers on testnets |
| **Not yet** | Mainstream custodial-scale users (no audit, testnet-first) |
| **Product promise** | "A modern wallet that works — built for devs, learning, experimenting and testing" |

Design should feel **trustworthy and technical, never flashy at the expense of clarity**. When a choice is between "looks cool" and "the user understands what they're signing", clarity wins.

---

## 2. Brand

### 2.1 Identity

- **Name:** Wallet Pro
- **Wordmark:** "Wallet" in medium weight + "Pro" in semibold, same color. No gradient inside the wordmark.
- **Short name (manifest, store listing):** Wallet Pro
- **Personality:** precise, calm, candid, developer-friendly.
- **Tagline options (landing page):** "Your wallet, in the open." / "A wallet built for builders." / "Test, learn, ship."

### 2.2 The UI is the brand

The interface itself is Wallet Pro's brand: Inter, the neutral sand/gray surfaces, the grass accent, 10px radii, the 375×600 popup rhythm. Treat it as a fixed asset.

- Tooling migrations (e.g. Plasmo → WXT) must be **visually 1:1**; see `plans/wxt-migration.md` §0.
- UI changes are deliberate design decisions, reviewed against this document, never a side effect of a refactor.
- Never edit `src/styles/globals.css`, `tailwind.config.js`, `components.json` or `src/components/ui/*` as part of an infrastructure change.

### 2.3 Voice

- Say what happens: "Wallet is locked. Unlock to continue." not "Oops!".
- Never blame the user; name the fix.
- Testnet/experimental status is stated plainly, not buried.
- Avoid meme-coin hype language.

### 2.4 Logo and icon

Assets live in `assets/` (`icon16/32/48/128/256/512/1024.png`).

- Rounded-square app icon, safe area ≥ 12% padding on every side.
- Clear space around the mark: 25% of the icon height.
- Do: use the icon on neutral backgrounds. Don't: recolor it, add shadows, stretch it, or place text inside the icon.

---

## 3. Design principles

1. **Clarity before cleverness.** Every screen answers "where am I, what is this, what happens if I tap?".
2. **Security is a visual language.** Destructive or irreversible actions look different, require an explicit confirm, and never hide the details (address, chain, value).
3. **Show the network.** Chain, account and connection status are always visible when they can change the outcome of an action.
4. **Density with breathing room.** Developer-grade information (raw data, logs, hashes) is available but secondary; primary actions stay uncluttered.
5. **Local-first honesty.** No fake social proof, no invented numbers. The landing page says what the product is.

---

## 4. Foundations

### 4.1 Color

The palette is **neutral-first with a single living accent**. Base surfaces come from Radix Themes in the `sand`/`gray` families; the brand accent is **Radix `grass`** (green), already used across components (`grass7`, `grass10`, `grass11`, `grassA5`, …).

| Role | Token | Light | Dark | Usage |
| --- | --- | --- | --- | --- |
| App background | `--background` | `0 0% 100%` | `0 0% 3.9%` | Page canvas |
| Foreground | `--foreground` | `0 0% 3.9%` | `0 0% 98%` | Primary text |
| Surface / card | `--card` | `0 0% 100%` | `0 0% 3.9%` | Cards, sheets |
| Muted | `--muted` | `0 0% 96.1%` | `0 0% 14.9%` | Secondary surfaces |
| Muted text | `--muted-foreground` | `0 0% 45.1%` | `0 0% 63.9%` | Captions, labels |
| Border | `--border` | `0 0% 89.8%` | `0 0% 14.9%` | Dividers, inputs |
| Brand | `grass9` | green-9 | green-9-dark | Primary actions, links, focus |
| Brand subtle | `grassA3` / `grassA5` | | | Selected states, chips |
| Danger | `red9` | | | Destructive actions, errors |
| Warning | `amber9` | | | Testnet banners, caution |
| Info | `iris9` | | | Neutral informational callouts |

Rules:

- **One accent per view.** Grass marks the primary action and the active state; everything else is neutral.
- Never use color alone to carry meaning (pair with icon + text).
- Testnet/mainnet distinction must be textual as well as colored.
- Text on grass uses `grass12`/white depending on the Radix step contrast pairing; verify ≥ 4.5:1.

### 4.2 Typography

- **Family:** Inter (loaded in `src/styles/globals.css`), weights 400 / 500 / 700.
- **Monospace:** system mono for addresses, hashes, chain ids, logs.
- **Scale** (Radix Themes sizes, 16px root):

| Role | Size | Weight | Example |
| --- | --- | --- | --- |
| Display (landing only) | 56–72px / 1.05 | 700 | "Your wallet, in the open." |
| Page title | 24–28px | 700 | "Networks" |
| Section title | 18–20px | 600 | "Connected apps" |
| Body | 14px | 400 | descriptions |
| Label | 12–13px | 500 | form labels |
| Caption | 11–12px | 400 | timestamps, hints |
| Mono | 12–13px | 400 | `0x2c75…5c23` |

- Truncate addresses to `0x1234…abcd` with a copy button beside them.
- Line length on the landing page: 60–70 characters.

### 4.3 Spacing and layout

- Base unit: **4px**. Use 4/8/12/16/24/32/48/64.
- **Popup:** fixed `375px` wide, `min-height: 600px` (real constraint in the codebase). Design within it; never assume more width.
- **Tab pages / approval window:** `420 × 600` window, responsive down to 360px.
- **Web app:** max content width `1200px`, 24px gutters on desktop, 16px on mobile.
- Everything that scrolls does so vertically; no horizontal scroll at 320px.

### 4.4 Radius, borders and elevation

- Global radius token `--radius: 0.65rem` (~10px). Radix Themes uses `radius="large"`.
- Pills and chips: fully rounded. Inputs: 10px. Cards: 12–16px.
- Borders are 1px `--border`. Prefer a border over a shadow for structure.
- Elevation (light theme): `0 1px 2px rgb(0 0 0 / 0.06)`, hover `0 4px 16px rgb(0 0 0 / 0.08)`. Dark theme uses borders and surface steps instead of heavy shadows.

### 4.5 Iconography

- **Library:** Lucide (`lucide-react`), 1.5px stroke.
- Sizes: 16px inline, 20px in buttons, 24px in feature cards.
- Icons are always paired with text except in `aria-label`ed icon buttons.
- Chain logos via `src/components/icons/ChainIcon.tsx`; fall back to a neutral monogram when a logo is missing.

### 4.6 Motion

| Interaction | Duration | Easing |
| --- | --- | --- |
| Hover/press feedback | 120–150ms | `ease-out` |
| Enter (dialog, sheet, toast) | 180–220ms | `cubic-bezier(0.16, 1, 0.3, 1)` |
| Exit | 120–160ms | `ease-in` |
| Page transition | 200ms | opacity + 4px translate |

- Animate only `transform` and `opacity`.
- Respect `prefers-reduced-motion: reduce` (disable transforms, keep instant state changes).
- Loading uses skeletons or spinners, never layout-shifting placeholders.

---

## 5. Components

Existing primitives live in `src/components/ui/` (shadcn "new-york", Radix).

### 5.1 Buttons

| Variant | Use | Look |
| --- | --- | --- |
| Primary | One per view | Grass background, light text |
| Secondary / outline | Alternative actions | Neutral surface, border |
| Ghost | Toolbar icons, back | Transparent, hover surface |
| Destructive | Delete, reset, revoke | Red, always followed by confirm |

Sizes: `sm` 32px, `md` 40px, `lg` 48px height. States: default, hover, active (`scale(0.98)`), focus-visible (2px grass ring + 2px offset), disabled (50% opacity, no pointer), loading (spinner replaces label, width preserved).

### 5.2 Inputs and forms

- Label above the field, 8px gap; helper text below in caption style.
- Field height 40px, 10px radius, 1px border; focus ring matches buttons.
- Errors replace helper text, in red, with an icon; the field border turns red.
- Password fields have a show/hide toggle; strength meters use three states (weak/medium/strong) with text, not color alone.
- One primary action per form; secondary actions are ghost/outline.

### 5.2 Cards and lists

- Account rows: avatar/monogram • name + truncated address • balance on the right.
- Token rows: icon • symbol + name • balance + fiat value.
- Network rows: chain icon • name • status dot (online/offline/checking) with text.
- Empty states: a 24px icon, one sentence, one action. Never a blank screen.

### 5.3 Dialogs, sheets and toasts

- Dialogs for confirmations and high-stakes actions; sheets (Vaul) for mobile-style selection.
- Destructive dialogs name the object and the consequence: "Delete account 'Trading'? Funds are only recoverable with its backup."
- Toasts (Sonner): max 2 visible, 4s, `richColors`, close button. Success is grass, error is red, never both at once.

### 5.4 Tabs

- Underline indicator for page-level tabs; segmented control for filters.
- Active tab uses foreground text + grass indicator; inactive uses muted text.

### 5.5 Specialized

- **QR code** (`qrcode.react`): receive screen, always on a white quiet zone, with copy + download.
- **Numeric keypad** (`CustomNumericKeypad`): amount entry, 56px keys, haptic-like press state.
- **Network selector:** searchable list, testnet badge, "Add network" at the bottom.
- **Approval card:** origin • requested method • decoded fields (to, value, chain) • fee estimate • Reject / Approve. Approve is primary; Reject is outline. The origin is shown in full, and the transaction target is never truncated past recognition.

---

## 6. Extension-specific patterns

| Surface | Pattern |
| --- | --- |
| Onboarding | One decision per screen; progress dots; "Back" always available except on step 1 |
| Password setup | Strength feedback inline; confirm field; explain *why* a password is needed |
| Seed backup | Words numbered in a grid; "I've written it down" gate; verify screen with shuffled words |
| Unlock | Single field, Enter submits, clear error on wrong password, lockout messaging |
| Approval window | Never auto-focus Approve; show full origin; Reject is always visible |
| Auto-lock | Surface the remaining state clearly ("Locked after 5 minutes idle") in settings |
| Network context | A colored + labelled banner for testnets; never show a testnet transaction as if it were mainnet |

Security UX rules:

1. Never display a private key or mnemonic by default; require an explicit reveal with a confirmation.
2. Destructive actions require typing or checking a confirmation, never a single tap.
3. Show the full recipient address on transaction confirmation, with a copy affordance.
4. A locked wallet never silently performs a privileged action.

---

## 7. Accessibility

- WCAG 2.2 AA target: 4.5:1 for body text, 3:1 for large text and UI boundaries.
- Full keyboard operation; visible focus everywhere; logical tab order; Enter/Escape behave as expected in dialogs.
- Icon-only buttons have `aria-label`; status changes announce via `aria-live="polite"`.
- Touch targets ≥ 44×44px in the extension, ≥ 24px minimum spacing.
- Respect `prefers-reduced-motion`, `prefers-color-scheme`.
- Zoom to 200% without loss of content; no text in images.

---

## 8. Content guidelines

- Sentence case for labels and headings.
- Buttons are verbs: "Send", "Approve", "Connect", "Back up".
- Errors: what happened + what to do next.
- Numbers: group thousands, show fiat with currency symbol, show token decimals as returned by the contract but truncate display to 6 significant digits.
- Addresses: full value in the confirmation dialog, truncated elsewhere.
- Never use "simple", "just" or "obviously".

---

## 9. Theming implementation

- **Dark mode:** `next-themes`, class strategy (`darkMode: "class"` in `tailwind.config.js`), default `system`, `disableTransitionOnChange`.
- **Radix Themes** wraps the app (`<Theme accentColor="gray" grayColor="sand" radius="large">` today); the brand accent can be switched to `grass` once the neutral surfaces are finalized. Keep one accent decision per surface.
- **Tailwind** carries layout utilities and Radix color scales; semantic CSS variables (`--background`, `--foreground`, …) live in `src/styles/globals.css` and should be preferred over raw hex values in new components.
- No hard-coded hex colors in components; use tokens.

---

## 10. Landing page

A marketing page for the extension, implemented in the Next.js app (`src/app`) as its own route, using the same tokens. Goal: explain the product in 10 seconds, prove it's real in 30, and convert a developer into an install.

### 10.1 Goals

1. Communicate *what it is* in one line.
2. Show the product (real screenshots/mockups, not abstract blobs).
3. Enumerate every major feature without becoming a wall of text.
4. Address trust (open source, testnet focus, local keys).
5. One primary CTA repeated 3–4 times.

### 10.2 Page structure (top to bottom)

1. **Top navigation** (sticky, blurred backdrop)
   - Left: logo + "Wallet Pro".
   - Center (desktop): Features · Security · How it works · FAQ.
   - Right: GitHub icon link · "Add to browser" primary button.
   - Mobile: logo + hamburger; menu is a full-width sheet.

2. **Hero**
   - Left column: badge ("Browser extension · Open source"), H1, subheadline, two CTAs ("Add to Chrome" primary, "View on GitHub" ghost), small caption ("Free · No account required · Testnet-ready").
   - Right column: a layered extension mockup (popup screenshot floating over a blurred dApp background), with a subtle grass glow behind it.
   - Optional micro-detail: a one-line terminal-style strip `window.ethereum → Wallet Pro` to speak to developers.
   - Background: near-black (`#0D0D0D`, matching `html` background) in dark mode, warm off-white in light, with a faint grid or radial grass gradient (≤ 8% opacity).

3. **Chain/standards strip**: "EIP-1193 · EIP-6963 · EIP-7702 · ERC-4337" plus a row of supported chain marks in monochrome. Small, muted, one line.

4. **Feature grid** (the "all features" section) — 6–9 cards, 3 columns desktop / 2 tablet / 1 mobile. Each card: 24px Lucide icon in a grass-tinted rounded square, 3–5 word title, one sentence, optional "Learn more" link.
   - Smart accounts (EIP-7702)
   - Gas sponsorship
   - Multi-wallet discovery (EIP-6963)
   - Custom networks
   - Token & NFT manager
   - Send & track transactions
   - Connected apps control
   - Seed-phrase backup
   - Auto-lock & encrypted vault

5. **Three deep-dive rows** (alternating image/text, 96px vertical rhythm)
   - **Connect to anything.** Provider injection, approval windows, per-app permissions. Visual: dApp connect approval screenshot.
   - **Keys stay yours.** Encrypted vault, auto-lock, no plaintext keys. Visual: unlock/security screenshot + a small diagram (password → wrapped key → session).
   - **Built for smart accounts.** EIP-7702 + sponsored gas + fallback. Visual: transaction confirmation with fee row.

6. **How it works** (3 numbered steps)
   1. Install the extension.
   2. Create or import a wallet.
   3. Connect a dApp and start testing.
   - Each step: number in a large muted numeral, title, one sentence. A connecting line on desktop.

7. **Screenshots gallery**: 4–5 popup screens in device-like frames, horizontally scrollable on mobile with snap points; captions under each.

8. **Security section**: dark panel, short headline ("Local-first by design"), 3 bullet points with shield/key/lock icons (encrypted at rest, auto-lock, no plaintext key storage), and a link to the privacy policy. Explicitly state the not-audited status in a muted footnote.

9. **Developer section**: two columns. Left: headline "Open the hood." + copy. Right: a code block styled as a terminal showing the repo commands (`pnpm install`, `pnpm dev`, `pnpm test`). GitHub star CTA.

10. **FAQ** (accordion, 5–6 items):
    - Is it free? / Does it work on mainnet? / Where are my keys stored? / Which chains are supported? / Is it audited? / How do I report a bug?

11. **Final CTA band**: grass-tinted gradient, big headline ("Start testing in minutes."), one button, one line of reassurance.

12. **Footer**: logo, tagline, columns (Product, Developers, Legal), copyright, GitHub/X links, "Built for testnets" note.

### 10.3 Hero copy deck

- **Badge:** Browser extension · Open source
- **H1:** Your wallet, in the open.
- **Sub:** A modern Ethereum wallet for developers and testers. Inspect every request, sponsor gas, and connect to any dApp.
- **Primary CTA:** Add to Chrome
- **Secondary CTA:** View on GitHub
- **Reassurance:** Free · No account required · Encrypted local keys

Alternative H1s: "A wallet you can read." / "Test the chain, not your patience."

### 10.4 Visual direction

- **Mood:** dark, calm, technical; one green accent; generous whitespace; crisp 1px borders.
- **Backgrounds:** near-black base with a single soft radial grass glow per section (never more than one). Light mode: warm white (`sand1`) with faint gray grids.
- **Imagery:** real UI screenshots in browser-chrome frames (rounded 16px, 1px border, soft shadow). No stock photos, no 3D blobs, no AI gradients.
- **Cards:** `surface + 1px border + radius 16 + hover lift 2px`, icon in a 40px grass-tinted square.
- **Type:** display 64/1.05 compressed tracking (-2%), body 16/1.6.
- **Grid:** 12-column, 1200px max, 24px gutters; asymmetric hero (7/5 split).
- **Depth:** borders first, shadows second.

### 10.5 Motion

- On load: hero text fades/slides 8px up, 80ms stagger; mockup fades in 120ms later.
- Scroll reveals: `IntersectionObserver`, 12px translate + opacity, 250ms, once per element.
- Feature cards: 40ms stagger within a row.
- Hover: cards lift 2px, buttons darken/brighten one step.
- All disabled under `prefers-reduced-motion`.

### 10.6 Responsive behavior

| Breakpoint | Layout |
| --- | --- |
| ≥ 1024px | 12-col grid, hero 7/5, 3-col features, alternating rows |
| 768–1023px | 8-col, hero stacked (text then mockup), 2-col features |
| < 768px | Single column, 16px gutters, sticky bottom CTA bar, horizontal snap gallery, 44px targets |

### 10.7 Accessibility and performance

- Semantic landmarks (`header/nav/main/section/footer`), one `h1`, ordered headings.
- All CTA links have discernible names; decorative mockups use empty `alt`.
- Contrast AA in both themes; focus rings visible on every interactive element.
- LCP ≤ 2.5s: hero text is real text (not an image); screenshots are `<img loading="lazy">` with explicit dimensions below the fold.
- No layout shift: reserve space for mockups and fonts (`font-display: swap`).
- SEO: title "Wallet Pro — an open Ethereum wallet for builders", description from the hero sub, Open Graph image (1200×630) with wordmark + popup.

### 10.8 Implementation notes

- Entry: `web/index.html` (Vite). The wallet preview stays at `web/app.html`; keep the wallet routes untouched.
- Reuse `src/components/ui/*`, Radix Themes and existing Lucide icons; add landing-only components under `src/app/components/landing/`.
- Sections as small components: `Hero`, `FeatureGrid`, `DeepDive`, `HowItWorks`, `Gallery`, `Security`, `Developer`, `Faq`, `FinalCta`, `Footer`.
- Data-driven feature list (array of `{ icon, title, body }`) so copy is easy to edit.
- Screenshots: capture from the built extension at 375×600 (2× for retina) and store under `assets/landing/`.
- Use `grass` only for CTAs, active nav, and icon tiles; keep the rest neutral.

### 10.9 Landing page checklist

- [ ] Hero communicates the product in one line without scrolling
- [ ] Every major feature appears exactly once
- [ ] Real screenshots, correctly sized, no blurry upscales
- [ ] Primary CTA appears in nav, hero, and final band
- [ ] Works at 320px, 768px, 1440px
- [ ] Dark and light both look intentional
- [ ] Reduced motion respected
- [ ] Lighthouse: performance ≥ 90, accessibility 100, best practices ≥ 95, SEO 100
- [ ] No placeholder lorem ipsum, no invented testimonials

---

## 11. Design QA checklist (product UI)

- [ ] All states designed: empty, loading, error, success, disabled, long content
- [ ] Addresses truncated with copy; full address on confirmations
- [ ] Destructive actions have explicit confirmation
- [ ] Keyboard-only pass through the main flows
- [ ] Dark/light parity screenshot review
- [ ] Text at 200% zoom has no clipping
- [ ] Every icon-only control has an accessible name
- [ ] No hard-coded colors; tokens only

---

## 12. Open questions

- Should the extension accent move from Radix `gray` to `grass` globally, or stay neutral with grass used only for actions?
- Illustration style for empty states (icon-only vs. small spot illustrations)?
- Landing page primary CTA: Chrome Web Store link vs. GitHub release? (Depends on publishing.)
- Do we need a separate marketing domain, or is the Next.js app in this repo the only home?
