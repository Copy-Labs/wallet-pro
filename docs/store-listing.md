# Chrome Web Store Listing

Copy, permission justifications and data-use answers for the Wallet Pro submission. Edit here first, then paste into the dashboard.

> **Before submitting:** bump the version (`0.0.1` → `0.1.0`), remove `file://*/*` from `host_permissions` unless it is genuinely needed in the store build, and publish the privacy policy at a public URL.

---

## 1. Metadata

| Field | Value |
| --- | --- |
| Name | **Wallet Pro** |
| Short name | Wallet Pro |
| Category | Developer Tools |
| Language | English |
| Version | 0.1.0 (release build) |
| Website | https://copy-labs.github.io/wallet-pro/ |
| Support URL | https://github.com/Copy-Labs/wallet-pro/issues |
| Privacy policy URL | https://copy-labs.github.io/wallet-pro/privacy.html |

### Short description (≤ 132 chars)

> An open-source Ethereum wallet for developers and testers: smart accounts, gas sponsorship, dApp-ready.

(103 characters)

### Detailed description

```
Wallet Pro is a modern Ethereum wallet built for developers, testers and learners who want to understand and experiment with web3 - without risking real funds.

It is a real wallet, not a demo: it injects a standard provider, signs messages and transactions, and manages accounts, networks and tokens. It is testnet-first and experimental, so use it for learning and testing rather than for storing significant funds.

WHAT YOU CAN DO
- Connect to any dApp through a standard injected provider (EIP-1193) and multi-wallet discovery (EIP-6963).
- Create accounts, or import them from a private key or seed phrase, with backup and verification flows.
- Use smart accounts with EIP-7702 delegation and gas sponsorship.
- Add custom networks or switch between built-in chains, and browse Chainlist.
- Track tokens, NFTs and transaction history; send ETH and swap tokens.
- Review and revoke connected apps, with an approval window for every request.
- Protect everything with an encrypted key vault and automatic idle lock.

SECURITY
Private keys are encrypted at rest and never leave your device in plaintext. Wallet Pro never asks for your key to browse the web.

TESTNET-FIRST
Mainnet is opt-in. Wallet Pro is aimed at development and experimentation.

Wallet Pro is experimental software and has not been independently audited. Please use it on testnets and keep meaningful funds in a wallet you trust.
```

---

## 2. Single purpose

> Wallet Pro is an Ethereum wallet: it lets the user manage accounts, connect to dApps through a standard provider, and sign and send transactions.

---

## 3. Permission justifications

Paste each one into the dashboard's per-permission box.

| Permission | Justification |
| --- | --- |
| **storage** | Stores the user's accounts (keys encrypted), settings, custom networks, tokens and connected-app records locally in the browser. Nothing is stored on a Wallet Pro server. |
| **unlimitedStorage** | Wallet data - transaction history, token lists, cached chain data and encrypted account records - can exceed the default storage quota over time. |
| **activeTab** | Lets the wallet talk to the dApp in the tab the user is actively connecting from, without persistent access to every tab. |
| **scripting** | Required to inject the Ethereum provider (`window.ethereum`) into the page's MAIN world so dApps can detect and connect to the wallet (Manifest V3 cannot inject MAIN-world scripts without it). |
| **alarms** | Schedules the idle auto-lock check and periodic background maintenance. It keeps working when the service worker is suspended. |
| **Host permissions (`http://*/*`, `https://*/*`)** | The provider must be available on any dApp the user chooses to visit, and the wallet must be able to send JSON-RPC requests to the RPC endpoint of the network the user selects (including custom networks they add). Host access is not used to read page content for any other purpose. |
| **Host permissions (`file://*/*`)** | Used only for local development dApps. **Recommended: remove this from the store build.** |

---

## 4. Data use answers

Fill the dashboard questionnaire as follows (verify against current definitions in the dashboard).

| Question | Answer |
| --- | --- |
| Does the item collect user data? | Yes - but only the categories below |
| **User activity** (analytics) | Collected **only if the user opts in** (PostHog; off by default). Event names are UI-level, not addresses or content. |
| **Website content** | Not collected. The wallet does not read page content; it only injects the provider and processes JSON-RPC requests. |
| **Personally identifiable information** | Not collected by Wallet Pro. The RPC provider sees IP addresses as part of serving requests. |
| **Financial and payment information** | Wallet addresses and transaction data are processed locally and sent to the RPC provider to execute the user's requests. Not sold, not stored on a server. |
| **Authentication information** | The wallet password is never transmitted; it derives a local key. |
| **Personal communications / location / health** | No. |
| **Is data sold to third parties?** | No. |
| **Is data used or transferred for purposes unrelated to the item's core functionality?** | No. |
| **Is data used or transferred for creditworthiness or lending?** | No. |
| Third-party services | Alchemy / Ankr / Infura (RPC, required), PostHog (analytics, opt-in), CoinGecko (prices), BlockScout (explorer data) |

Also confirm in the dashboard:

- [ ] Limited Use compliance statement
- [ ] Remote code: **No** - all code ships in the extension bundle
- [ ] Privacy policy URL is public and matches the answers above

---

## 5. Privacy policy checklist

The page is generated from `PRIVACY_POLICY.md` (`pnpm site:build`) and deployed by
`.github/workflows/pages.yml` to GitHub Pages (repo Settings -> Pages -> Source:
GitHub Actions). Expected URL: `https://copy-labs.github.io/wallet-pro/privacy.html`.

- [x] Hosted at a public URL (GitHub Pages) (enable Pages and confirm the URL)
- [ ] Names every third party: Alchemy, Ankr, Infura, PostHog, CoinGecko, BlockScout
- [ ] States analytics is opt-in and off by default
- [ ] States no sale of data
- [ ] States local storage of accounts and keys (encrypted)
- [ ] Matches the data-use answers above exactly

---

## 6. Screenshots (1280×800 or 640×400)

Capture from the production build in a clean profile with testnet data.

| # | Screen | Caption |
| --- | --- | --- |
| 1 | Home / account overview | Your accounts and balances at a glance |
| 2 | Send flow | Send ETH with a clear confirmation |
| 3 | Networks | Built-in chains and custom networks |
| 4 | Approval window | Every dApp request needs your approval |
| 5 | Settings / security | Encrypted vault, auto-lock and connected apps |

Rules: no real keys or seed words visible, no personal data, consistent theme (light or dark, pick one for the set), no overlapping browser chrome except an optional frame.

---

## 7. Promo assets

- [ ] Icon 128×128 - `assets/icon128.png` is ready
- [ ] Small promo tile 440×280 - wordmark + tagline + popup mockup on the brand background
- [ ] (Optional) Marquee 1400×560

---

## 8. Pre-submission copy check

- [ ] Name ≤ 45 chars, description ≤ 132 chars
- [ ] No "Fastest", "Best", "#1" or unverifiable claims
- [ ] No mention of unauthorised brands or trademarked names
- [ ] Testnet/experimental status is stated in the detail description
- [ ] "Not audited" disclaimer present
