import { Theme } from "@radix-ui/themes"
import { createRoot } from "react-dom/client"
import { HashRouter } from "react-router-dom"

import { WalletRouter } from "~app/router"
import { ThemeProvider } from "~components/theme-provider"
import "~styles/globals.css"

// Browser preview of the wallet UI. Mirrors the popup shell (Radix Theme +
// theme provider) and uses HashRouter so it works as static files.
createRoot(document.getElementById("root")!).render(
  <ThemeProvider
    attribute="class"
    defaultTheme="system"
    enableSystem
    disableTransitionOnChange>
    <Theme accentColor="gray" appearance="inherit" grayColor="sand" radius="large">
      <HashRouter>
        <WalletRouter />
      </HashRouter>
    </Theme>
  </ThemeProvider>
)
