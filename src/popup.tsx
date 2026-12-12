import { logger } from "~utils/logger"
import { useEffect, useState } from "react"
import { HashRouter } from "react-router-dom"
import {Flex, Heading, Spinner, Theme} from "@radix-ui/themes"

import { ThemeProvider } from "~components/theme-provider"
import { WalletRouter } from "~app/router"
import { lockWallet, isWalletLocked, isWalletInitialized } from "~services/security"
import { hasSeedPhrase } from "~services/recovery"
import { getAllAccounts } from "~services/wallet"
import { initializeStorageSync } from "~store/storage-sync"
import { setupBackgroundBridge } from "~store/background-bridge"
import { useUIStore } from "~store/ui-store"

import "~styles/globals.css"
import {Toaster} from "sonner";
import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
import {cn} from "~lib/utils";
import {getEnhancedUiType} from "~utils";
import {ErrorBoundary} from "~components/common/ErrorBoundary";
import { loadAnalyticsConsent } from "~services/analytics";

// Create a client
const queryClient = new QueryClient()
const enhancedUiType = getEnhancedUiType();

function IndexPopup() {
  const [hasBackup, setHasBackup] = useState(false)
  const [isSecure, setIsSecure] = useState(false)
  const [loading, setLoading] = useState(true)
  const [shouldRedirect, setShouldRedirect] = useState<string | null>(null)
  const { setWalletLocked } = useUIStore()

  useEffect(() => {
    checkSecurity()
    // Initialize storage sync for UI state management
    initializeStorageSync()
    // Setup background script bridge
    setupBackgroundBridge()
    // Analytics is opt-in; this only initializes it if consent was given
    loadAnalyticsConsent()
  }, [])

  const checkSecurity = async () => {
    try {
      logger.debug('[Popup] Checking security status...')

      // Check if wallet is initialized with password
      const initialized = await isWalletInitialized()
      logger.debug('[Popup] Initialized:', initialized)

      if (!initialized) {
        // First time user - needs to set up password
        logger.debug('[Popup] Redirecting to setup-password')
        setShouldRedirect('setup-password.html')
        return
      }

      // Check if locked (should redirect if locked)
      const locked = await isWalletLocked()
      logger.debug('[Popup] Locked:', locked)

      // Update store with lock status (will be false if we get here)
      setWalletLocked(locked)

      if (locked) {
        logger.debug('[Popup] Redirecting to unlock')
        setShouldRedirect('unlock.html')
        return
      }

      // Check if user has any accounts
      const accounts = await getAllAccounts()
      logger.debug('[Popup] Accounts:', accounts.length)

      if (accounts.length === 0) {
        // No accounts - needs onboarding
        logger.debug('[Popup] Redirecting to onboarding')
        setShouldRedirect('onboarding.html')
        return
      }

      // Check security status
      const backup = await hasSeedPhrase()
      logger.debug('[Popup] Has backup:', backup)

      setIsSecure(initialized)
      setHasBackup(backup)
      setLoading(false)
      logger.debug('[Popup] Ready to show wallet')
    } catch (error) {
      logger.error('[Popup] Failed to check security:', error)
      // On error, assume first time setup
      setShouldRedirect('setup-password.html')
    }
  }

  // Handle redirects
  useEffect(() => {
    if (shouldRedirect) {
      logger.debug('[Popup] Redirecting to:', shouldRedirect)
      const fullUrl = chrome.runtime.getURL(shouldRedirect)
      logger.debug('[Popup] Full URL:', fullUrl)

      // Open in new tab and close popup
      chrome.tabs.create({ url: fullUrl }, () => {
        if (chrome.runtime.lastError) {
          logger.error('[Popup] Failed to create tab:', chrome.runtime.lastError)
        } else {
          logger.debug('[Popup] Tab created successfully')
          window.close()
        }
      })
    }
  }, [shouldRedirect])

  // Show loading screen while checking
  if (loading || shouldRedirect) {
    return (
      <ThemeProvider
        attribute="class"
        defaultTheme="system"
        enableSystem
        disableTransitionOnChange>
        <Theme accentColor="gray" className="min-h-[600px] w-[375px]" radius="large">
          <Flex direction={'column'} align={'center'} justify={'center'} p={'4'}>
            <Spinner size={'3'} />
            <Heading>Loading...</Heading>
          </Flex>
        </Theme>
      </ThemeProvider>
    )
  }

  const handleLock = async () => {
    try {
      await lockWallet()
      // Update store that wallet is now locked
      setWalletLocked(true)
      window.location.href = '/unlock.html'
    } catch (error) {
      logger.error('Failed to lock wallet:', error)
    }
  }

  return (
      <QueryClientProvider client={queryClient}>
        <ErrorBoundary>
          <ThemeProvider
            attribute="class"
            defaultTheme="system"
            enableSystem
            disableTransitionOnChange>
            <Theme
              accentColor="gray"
              appearance={'inherit'}
              grayColor="sand"
              className={cn("min-h-[600px]", enhancedUiType.isPopup ? 'w-[375px]' : 'max-w-[100%]')}
              radius="large"
            >
              <Toaster
                visibleToasts={2}
                richColors={true}
                duration={4000}
                closeButton={true}
              />
              <HashRouter>
                <WalletRouter />
              </HashRouter>
            </Theme>
          </ThemeProvider>
        </ErrorBoundary>
      </QueryClientProvider>
  )
}

export default IndexPopup
