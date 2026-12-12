import { createRoot } from "react-dom/client"

import "./landing.css"

function Landing() {
  return (
    <main className="landing">
      <header className="nav">
        <span className="brand">Wallet Pro</span>
        <a className="nav-cta" href="/app.html">Open wallet preview</a>
      </header>

      <section className="hero">
        <span className="badge">Browser extension · Open source</span>
        <h1>Your wallet, in the open.</h1>
        <p>
          A modern Ethereum wallet for developers and testers. Inspect every request,
          sponsor gas, and connect to any dApp.
        </p>
        <div className="actions">
          <a className="primary" href="#features">Explore features</a>
          <a className="ghost" href="/app.html">Try the preview</a>
        </div>
      </section>

      <section id="features" className="features">
        <h2>Built for builders</h2>
        <ul>
          <li><strong>Smart accounts</strong> EIP-7702 delegation and gas sponsorship.</li>
          <li><strong>Any network</strong> Built-in chains and custom networks.</li>
          <li><strong>Encrypted vault</strong> Keys encrypted at rest, auto-lock built in.</li>
          <li><strong>dApp ready</strong> EIP-1193 provider and EIP-6963 discovery.</li>
        </ul>
      </section>

      <footer className="footer">
        <span>Wallet Pro · Testnet-ready developer wallet</span>
      </footer>
    </main>
  )
}

createRoot(document.getElementById("root")!).render(<Landing />)
