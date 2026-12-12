import { Routes, Route } from "react-router-dom"

// Import page components
import { AccountsPage } from "./pages/accounts"
import { ImportPage } from "./pages/import"
import { SendSelectPage } from "./pages/send-select"
import { SendDetailsPage } from "./pages/send"
import { ReceivePage } from "./pages/receive"
import { TransactionsPage } from "./pages/transactions"
import { NetworksPage } from "./pages/networks"
import { SettingsPage } from "./pages/settings"
import { TokensPage } from "./pages/tokens"
import { NFTsPage } from "./pages/nfts"
import { SwapPage } from "./pages/swap"

// Import custom network page components
import { CustomNetworksPage } from "./pages/custom-networks"
import { AddCustomNetworkPage } from "./pages/add-custom-network"
import { EditCustomNetworkPage } from "./pages/edit-custom-network"
import { ChainListExplorer } from "~/components/ChainListExplorer"

// Nested settings pages
import { SettingsAboutPage } from "./pages/settings/about"
import { SettingsPrivacyPage } from "./pages/settings/privacy"
import { SettingsAccountsPage } from "./pages/settings/accounts"
import { SettingsGasPage } from "./pages/settings/gas"
import { SettingsLogsPage } from "./pages/settings/logs"
import { AccountInspectorPage } from "./pages/settings/account-inspector"
import { SettingsPreferencesPage } from "./pages/settings/preferences"
import {SettingsThemesPage} from "~app/pages/settings/themes";
import { ConnectedAppsPage } from "~app/pages/settings/connected-apps";
import { SettingsTestTransactionsPage } from "./pages/settings/test-transactions";
import {HomePage} from "~app/pages/home";
import ChainListExplorerDetailsPage from "~components/ChainListDetails";
import Empty from "~components/Empty";
import EmptyPage from "~app/pages/empty";

export function WalletRouter() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/accounts" element={<AccountsPage />} />
      <Route path="/accounts/import" element={<ImportPage />} />
      <Route path="/tokens" element={<TokensPage />} />
      <Route path="/nfts" element={<NFTsPage />} />
      <Route path="/swap" element={<SwapPage />} />
      <Route path="/send" element={<SendSelectPage />} />
      <Route path="/send/details" element={<SendDetailsPage />} />
      <Route path="/receive" element={<ReceivePage />} />
      <Route path="/transactions" element={<TransactionsPage />} />
      <Route path="/networks" element={<NetworksPage />} />

      {/* Custom network nested routes */}
      <Route path="/networks/custom" element={<CustomNetworksPage />} />
      <Route path="/networks/add" element={<AddCustomNetworkPage />} />
      <Route path="/networks/edit/:id" element={<EditCustomNetworkPage />} />

      {/* ChainList routes */}
      <Route path="/networks/chainlist" element={<ChainListExplorer />} />
      {/*<Route path="/networks/chainlist/:chainId" element={<ChainListDetailsPage />} />*/}
      <Route path="/networks/chainlist/:chainId" element={<ChainListExplorerDetailsPage />} />

      {/* Main settings page */}
      <Route path="/settings" element={<SettingsPage />} />

      {/* Nested settings pages */}
      <Route path="/settings/accounts" element={<SettingsAccountsPage />} />
      <Route path="/settings/privacy" element={<SettingsPrivacyPage />} />
      <Route path="/settings/gas" element={<SettingsGasPage />} />
      <Route path="/settings/logs" element={<SettingsLogsPage />} />
      <Route path="/settings/inspector" element={<AccountInspectorPage />} />
      <Route path="/settings/preferences" element={<SettingsPreferencesPage />} />
      <Route path="/settings/themes" element={<SettingsThemesPage />} />
      <Route path="/settings/connected-apps" element={<ConnectedAppsPage />} />
      <Route path="/settings/test-transactions" element={<SettingsTestTransactionsPage />} />
      <Route path="/settings/about" element={<SettingsAboutPage />} />

      {/* Catch-all route for unmatched paths */}
      <Route path="*" element={<EmptyPage />} />
    </Routes>
  )
}
