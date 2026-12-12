import React from 'react'
import {Card, Flex, Heading, Text, ScrollArea, Separator} from "@radix-ui/themes"
import { BottomNavigation } from "~app/components/navigation"
import {PageBody, PageContainer, PageHeader, PageHeading} from "~components/PageContainer";

// Privacy Policy content - edit the markdown file and copy content here when updating
const privacyPolicyMarkdown = `# Privacy Policy for Wallet Pro

**Last Updated: December 12, 2026**

## Introduction

Wallet Pro ("we," "our," or "us") is committed to protecting your privacy. This Privacy Policy explains how we collect, use, disclose, and safeguard your information when you use our browser extension wallet application ("Service"). By using Wallet Pro, you agree to the collection and use of information in accordance with this policy.

## Information We Collect

### Information You Provide Directly

- **Account Information**: When you create or import accounts, we store account names, addresses, and creation timestamps locally on your device.
- **Private Keys**: Encrypted private keys are stored locally using your password for protection.
- **Network Preferences**: Your selected networks, custom network configurations, and network usage preferences.

### Information Collected Automatically

- **Transaction Data**: We collect and store transaction history, including amounts, recipients, timestamps, gas usage, and blockchain confirmations. This data is fetched from public blockchain networks and stored locally.
- **Network Analytics**: Usage statistics for different blockchain networks, including connection times, success rates, and performance metrics.
- **Application Usage**: Basic usage patterns to improve the application experience.

### Information from Third-Party Services

- **Blockchain Data**: Transaction and balance information from public blockchain explorers (BlockScout, Alchemy) and RPC providers (Alchemy, Ankr, Infura).
- **Price Data**: Cryptocurrency price information from CoinGecko for balance calculations and transaction cost estimates.
- **Analytics Data**: Anonymous usage events through PostHog, **only if you opt in** (off by default).

## How We Use Your Information

### Core Wallet Functionality
- **Transaction Processing**: To send, receive, and track cryptocurrency transactions.
- **Account Management**: To create, import, and manage your wallet accounts.
- **Balance Tracking**: To display accurate account balances across multiple networks.
- **Security Features**: To implement password protection, auto-lock, and secure key storage.

### Service Improvement
- **Performance Optimization**: To improve application speed and reliability.
- **Network Intelligence**: To provide optimal network recommendations and gas price alerts.
- **User Experience**: To enhance the interface and add features based on usage patterns.

### Analytics and Research
- **Usage Analytics**: To understand how users interact with the application, only when you have opted in.
- **Error Tracking**: To identify and fix application issues.
- **Feature Development**: To prioritize new features based on user needs.

## Information Sharing and Disclosure

### We Do Not Sell Your Data
We do not sell, trade, or otherwise transfer your personal information to third parties for marketing purposes.

### Blockchain Transparency
- **Public Transactions**: All cryptocurrency transactions are recorded on public blockchains and are inherently transparent. Transaction details (amounts, addresses, timestamps) are publicly visible on blockchain explorers.
- **Address Information**: Wallet addresses are pseudonymous but publicly visible when used for transactions.

### Third-Party Service Providers
We may share information with trusted third-party service providers who assist us in operating our Service:

- **Alchemy**: For RPC services, smart account infrastructure, and gas sponsorship.
- **Cloudflare**: For hosting the stateless RPC proxy that forwards requests to the blockchain providers.
- **BlockScout**: For blockchain transaction data and verification.
- **CoinGecko**: For cryptocurrency price information.
- **Ankr and Infura**: For additional RPC provider services.
- **PostHog**: For analytics, only if you opt in.

These providers are contractually obligated to maintain the confidentiality and security of your data.

### Legal Requirements
We may disclose your information if required by law, legal process, or government request, or to protect our rights, property, or safety, or that of our users.

## Data Storage and Security

### Local Storage Only
- **No Cloud Storage**: All sensitive data (private keys, transaction history) is stored locally on your device only.
- **Browser Storage**: We use browser extension storage APIs for data persistence.
- **No Wallet Data Storage on Servers**: We do not store your wallet data on servers. Requests to blockchain providers pass through a stateless RPC proxy (hosted on Cloudflare) that forwards them; the proxy does not store wallet data.

### Encryption and Security Measures
- **Password Protection**: Private keys are encrypted using your password with industry-standard encryption.
- **Auto-Lock**: Automatic wallet locking after periods of inactivity.
- **Secure Key Generation**: Private keys are generated using cryptographically secure random number generators.

### Data Retention
- **Local Control**: You have full control over data retention. Data remains on your device until you delete it.
- **Transaction History**: Stored locally and can be cleared through application settings.
- **Account Data**: Persists until you delete accounts or uninstall the extension.

## Your Rights and Choices

### Data Access and Control
- **View Data**: You can view all stored data through the application's interface.
- **Export Data**: Export your accounts, transaction history, and settings.
- **Delete Data**: Delete accounts, clear transaction history, or reset the wallet entirely.

### Privacy Controls
- **Analytics Opt-in**: Analytics is off by default; enable or disable it any time in Settings > Preferences.
- **Network Permissions**: Control which networks and services the wallet can access.
- **Auto-lock Settings**: Configure automatic locking behavior.

### Account Deletion
- **Complete Removal**: Uninstalling the extension removes all locally stored data.
- **Blockchain Data**: Public blockchain transactions cannot be deleted but become pseudonymous.

## Third-Party Services

### Analytics (PostHog)
- **Opt-in Tracking**: Analytics is off by default and only runs after you enable it.
- **Data Collected**: UI-level usage events (for example, which page was opened). No wallet addresses, keys, or page content.
- **Opt-out**: Turn it off any time in Settings > Preferences.

### Blockchain Services
- **Public Networks**: We interact with public blockchain networks which are decentralized and transparent.
- **RPC Providers**: We use multiple RPC providers for redundancy and performance.
- **Gas Sponsorship**: Transactions under $1 may be gas-sponsored through Alchemy's infrastructure.

## Children's Privacy

Wallet Pro is not intended for children under 13. We do not knowingly collect personal information from children under 13. If you are a parent or guardian and believe your child has provided us with personal information, please contact us.

## International Data Transfers

As a browser extension that operates locally on your device, your data primarily resides on your local machine. When we interact with international services (blockchain networks, RPC providers), data may be transferred internationally as part of normal blockchain operations.

## Changes to This Privacy Policy

We may update this Privacy Policy from time to time. We will notify you of any changes by posting the new Privacy Policy on this page and updating the "Last Updated" date. You are advised to review this Privacy Policy periodically for any changes.

## Contact Us

If you have any questions about this Privacy Policy, please contact us:

- **Email**: walletpro.tree@gmail.com
- **Project Repository**: https://github.com/Copy-Labs/wallet-pro

## Compliance and Legal Basis

### GDPR Compliance (European Users)
- **Legal Basis**: Processing is necessary for the performance of our contract with you and based on your consent.
- **Data Subject Rights**: You have the right to access, rectify, erase, restrict processing, data portability, and object to processing.
- **Data Protection Officer**: Contact us for GDPR-related inquiries.

### CCPA Compliance (California Users)
- **Personal Information**: We collect information that may be considered personal information under CCPA.
- **Your Rights**: You have the right to know what personal information we collect, delete it, and opt-out of sale (though we do not sell data).
- **Non-Discrimination**: We will not discriminate against you for exercising your CCPA rights.

## Disclaimer

This Privacy Policy does not constitute legal advice. Cryptocurrency transactions carry inherent risks, and you should consult with qualified professionals for legal, tax, or financial advice related to cryptocurrency usage.

---

**Effective Date**: December 12, 2026

By using Wallet Pro, you acknowledge that you have read and understood this Privacy Policy.
`

// Simple markdown processor for privacy policy
function parseMarkdownToJSX(markdown: string) {
  const lines = markdown.split('\n');
  const elements: React.ReactElement[] = [];
  let currentListItems: string[] = [];
  let inList = false;

  const flushList = () => {
    if (currentListItems.length > 0) {
      elements.push(
        <ul key={`list-${elements.length}`} className="list-disc list-inside space-y-3">
          {currentListItems.map((item, idx) => (
            <li key={idx} className="text-sm">
              <Text size="2">{parseInlineMarkdown(item)}</Text>
            </li>
          ))}
        </ul>
      );
      currentListItems = [];
      inList = false;
    }
  };

  const parseInlineMarkdown = (text: string): React.ReactElement | string => {
    // Handle bold text **text**
    const boldRegex = /\*\*(.*?)\*\*/g;
    const parts = [];
    let lastIndex = 0;
    let match;

    while ((match = boldRegex.exec(text)) !== null) {
      // Add text before the match
      if (match.index > lastIndex) {
        parts.push(text.slice(lastIndex, match.index));
      }
      // Add the bold text
      parts.push(
        <Text key={`bold-${match.index}`} weight="bold">
          {match[1]}
        </Text>
      );
      lastIndex = match.index + match[0].length;
    }

    // Add remaining text
    if (lastIndex < text.length) {
      parts.push(text.slice(lastIndex));
    }

    // If no bold text found, return original text
    if (parts.length === 0) return text;

    // If only one part and it's a string, return it
    if (parts.length === 1 && typeof parts[0] === 'string') return parts[0];

    return <>{parts}</>;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    // Skip empty lines (but flush lists first)
    if (!line) {
      flushList();
      continue;
    }

    // Headers
    if (line.startsWith('# ')) {
      flushList();
      elements.push(
        <Heading key={`h1-${i}`} size="5">
          {parseInlineMarkdown(line.substring(2))}
        </Heading>
      );
    } else if (line.startsWith('## ')) {
      flushList();
      elements.push(
        <Heading key={`h2-${i}`} size="4">
          {parseInlineMarkdown(line.substring(3))}
        </Heading>
      );
    } else if (line.startsWith('### ')) {
      flushList();
      elements.push(
        <Heading key={`h3-${i}`} size="3">
          {parseInlineMarkdown(line.substring(4))}
        </Heading>
      );
    }
    // Horizontal rules
    else if (line.match(/^---+$/)) {
      flushList();
      elements.push(
        <Separator key={`hr-${i}`} className="my-6" size={'4'} />
      );
    }
    // List items
    else if (line.startsWith('- ')) {
      if (!inList) {
        flushList(); // Flush any previous content
        inList = true;
      }
      currentListItems.push(line.substring(2));
    }
    // Regular paragraphs
    else {
      flushList();
      elements.push(
        <Text as={'div'} key={`p-${i}`} size="2">
          {parseInlineMarkdown(line)}
        </Text>
      );
    }
  }

  // Flush any remaining list
  flushList();

  return elements;
}

export function SettingsPrivacyPage() {
  // Parse the imported markdown content
  const parsedContent = parseMarkdownToJSX(privacyPolicyMarkdown)

  return (
    <PageContainer>
      <PageHeader>
        <PageHeading>Privacy Policy</PageHeading>
      </PageHeader>

      <PageBody>
        <div className="p-4 space-y-4">
          {parsedContent}
        </div>
      </PageBody>
    </PageContainer>
  )
}
