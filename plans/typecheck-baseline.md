# Typecheck Baseline

> **Resolved:** the baseline has been burned down to **0 errors**. This file is kept as the historical record of what was wrong; `pnpm typecheck` now passes and is blocking in CI.

Captured on `main` before Phase 0 tooling. These are **pre-existing** errors, not caused by the remediation work. They are burned down opportunistically as later phases touch each file; files touched by a phase must be left clean.

Regenerate with: `pnpm typecheck`

## Summary by file

| File | Errors |
| --- | ---: |
| `src/app/pages/send.tsx` | 8 |
| `src/services/security.ts` | 6 |
| `src/components/wallet/accounts-tab.tsx` | 6 |
| `src/components/AccountBalance.tsx` | 6 |
| `src/services/connectedDApps.ts` | 5 |
| `src/components/ProfileDropdown.tsx` | 5 |
| `src/services/tokenDetection.ts` | 4 |
| `src/config/gasManager.ts` | 4 |
| `src/app/components/navigation.tsx` | 4 |
| `src/tabs/test-gas-sponsorship.tsx` | 3 |
| `src/components/wallet/transactions-tab.tsx` | 3 |
| `src/components/PrivateRoute.tsx` | 3 |
| `src/services/swap.ts` | 2 |
| `src/services/recovery.ts` | 2 |
| `src/polyfills.ts` | 2 |
| `src/components/UINetworkSelection.tsx` | 2 |
| `src/utils/test-gas-sponsorship.ts` | 1 |
| `src/utils/index.ts` | 1 |
| `src/tabs/onboarding.tsx` | 1 |
| `src/services/transactionStatusMonitor.ts` | 1 |
| `src/services/balance.ts` | 1 |
| `src/popup.tsx` | 1 |
| `src/page-provider/index.ts` | 1 |
| `src/components/ui/toast.tsx` | 1 |
| `src/components/TestRPCReliabilityUsingEthers.tsx` | 1 |
| `src/components/TestRPCReliabilityMinimalUsingEthers.tsx` | 1 |
| `src/components/TestRPCReliabilityManual.tsx` | 1 |
| `src/components/QRCode/QRCodeScanner.tsx` | 1 |
| `src/components/CustomChainItem.tsx` | 1 |
| `src/components/CreateAccountDialog.tsx` | 1 |
| `src/components/ChainListExplorer.tsx` | 1 |
| `src/components/ChainListDetails.tsx` | 1 |
| `src/app/pages/swap.tsx` | 1 |
| `src/app/pages/settings/test-transactions.tsx` | 1 |
| `src/app/pages/settings/accounts.tsx` | 1 |
| `src/app/pages/send-select.tsx` | 1 |
| `src/app/pages/chainlist-details.tsx` | 1 |

## First error per file

- `src/app/components/navigation.tsx(6,9): error TS2300: Duplicate identifier 'useNetworkType'.`
- `src/app/pages/chainlist-details.tsx(44,36): error TS2349: This expression is not callable.`
- `src/app/pages/send-select.tsx(130,69): error TS2322: Type '{ address: `0x${string}`; showSymbol: boolean; }' is not assignable to type 'IntrinsicAttributes & AccountBalanceProps'.`
- `src/app/pages/send.tsx(92,73): error TS2345: Argument of type 'number' is not assignable to parameter of type '11155111 | 84532 | 421614 | 998 | 11155420 | 80002 | 80008 | 11011 | 1946 | 1301 | 999999999'.`
- `src/app/pages/settings/accounts.tsx(97,55): error TS2554: Expected 1 arguments, but got 2.`
- `src/app/pages/settings/test-transactions.tsx(252,60): error TS2345: Argument of type 'string' is not assignable to parameter of type 'SetStateAction<RpcProviderType>'.`
- `src/app/pages/swap.tsx(251,45): error TS2345: Argument of type '{ type: any; data: any; chainId: any; signature: { type: string; data: string; }; }' is not assignable to parameter of type 'SendCrossChainPreparedCallsRequest'.`
- `src/components/AccountBalance.tsx(37,25): error TS2322: Type 'number' is not assignable to type '11155111'.`
- `src/components/ChainListDetails.tsx(49,36): error TS2349: This expression is not callable.`
- `src/components/ChainListExplorer.tsx(163,8): error TS2349: This expression is not callable.`
- `src/components/CreateAccountDialog.tsx(52,66): error TS2554: Expected 1 arguments, but got 2.`
- `src/components/CustomChainItem.tsx(34,36): error TS2349: This expression is not callable.`
- `src/components/PrivateRoute.tsx(2,17): error TS2724: '"react-router-dom"' has no exported member named 'Redirect'. Did you mean 'redirect'?`
- `src/components/ProfileDropdown.tsx(6,8): error TS2307: Cannot find module '@clerk/chrome-extension' or its corresponding type declarations.`
- `src/components/QRCode/QRCodeScanner.tsx(4,35): error TS2307: Cannot find module '@yudiel/react-qr-scanner' or its corresponding type declarations.`
- `src/components/TestRPCReliabilityManual.tsx(1,24): error TS2307: Cannot find module 'ethers' or its corresponding type declarations.`
- `src/components/TestRPCReliabilityMinimalUsingEthers.tsx(2,24): error TS2307: Cannot find module 'ethers' or its corresponding type declarations.`
- `src/components/TestRPCReliabilityUsingEthers.tsx(1,24): error TS2307: Cannot find module 'ethers' or its corresponding type declarations.`
- `src/components/ui/toast.tsx(79,42): error TS2322: Type '{ children: Element[]; direction: "column"; gap: "1"; flex: string; }' is not assignable to type 'IntrinsicAttributes & (FlexProps & RefAttributes<HTMLDivElement>)'.`
- `src/components/UINetworkSelection.tsx(18,20): error TS2304: Cannot find name 'Chain'.`
- `src/components/wallet/accounts-tab.tsx(57,13): error TS2322: Type 'number' is not assignable to type '11155111'.`
- `src/components/wallet/transactions-tab.tsx(212,73): error TS2339: Property 'enabled' does not exist on type 'Promise<{ enabled: boolean; status: "active" | "inactive" | "not-configured"; message: string; icon: string; }>'.`
- `src/config/gasManager.ts(47,46): error TS2339: Property 'get' does not exist on type 'typeof import("/Users/blessed/WebstormProjects/wallet-pro/node_modules/.pnpm/@plasmohq+storage@1.15.0_react@19.2.0/node_modules/@plasmohq/storage/dist/index")'.`
- `src/page-provider/index.ts(27,5): error TS2717: Subsequent property declarations must have the same type.  Property 'ethereum' must be of type 'EthereumProvider', but here has type 'EthereumProvider'.`
- `src/polyfills.ts(3,18): error TS2339: Property 'isNaN' does not exist on type 'Math'.`
- `src/popup.tsx(149,69): error TS2322: Type '{ api_host: string; defaults: string; }' is not assignable to type 'Partial<PostHogConfig>'.`
- `src/services/balance.ts(198,51): error TS2345: Argument of type '{ address: `0x${string}`; abi: readonly [{ readonly inputs: readonly [{ readonly name: "account"; readonly type: "address"; }]; readonly name: "balanceOf"; readonly outputs: readonly [{ readonly name: ""; readonly type: "uint256"; }]; readonly stateMutability: "view"; readonly type: "function"; }]; functionName: "ba...' is not assignable to parameter of type 'ReadContractParameters<readonly [{ readonly inputs: readonly [{ readonly name: "account"; readonly type: "address"; }]; readonly name: "balanceOf"; readonly outputs: readonly [{ readonly name: ""; readonly type: "uint256"; }]; readonly stateMutability: "view"; readonly type: "function"; }], "balanceOf", readonly [.....'.`
- `src/services/connectedDApps.ts(6,10): error TS2459: Module '"~services/wallet"' declares 'getStoredAccounts' locally, but it is not exported.`
- `src/services/recovery.ts(122,46): error TS2345: Argument of type 'unknown' is not assignable to parameter of type 'string'.`
- `src/services/security.ts(75,35): error TS2345: Argument of type 'unknown' is not assignable to parameter of type 'string'.`
- `src/services/swap.ts(241,3): error TS2322: Type 'unknown' is not assignable to type 'string'.`
- `src/services/tokenDetection.ts(100,27): error TS2345: Argument of type '{ address: `0x${string}`; abi: readonly [{ readonly inputs: readonly []; readonly name: "name"; readonly outputs: readonly [{ readonly name: ""; readonly type: "string"; }]; readonly stateMutability: "view"; readonly type: "function"; }, { ...; }, { ...; }, { ...; }]; functionName: "name"; }' is not assignable to parameter of type 'ReadContractParameters<readonly [{ readonly inputs: readonly []; readonly name: "name"; readonly outputs: readonly [{ readonly name: ""; readonly type: "string"; }]; readonly stateMutability: "view"; readonly type: "function"; }, { readonly inputs: readonly []; readonly name: "symbol"; readonly outputs: readonly [.....'.`
- `src/services/transactionStatusMonitor.ts(72,46): error TS2339: Property 'hash' does not exist on type 'string'.`
- `src/tabs/onboarding.tsx(70,47): error TS2554: Expected 1 arguments, but got 2.`
- `src/tabs/test-gas-sponsorship.tsx(173,49): error TS2339: Property 'enabled' does not exist on type 'Promise<{ enabled: boolean; status: "active" | "inactive" | "not-configured"; message: string; icon: string; }>'.`
- `src/utils/index.ts(168,49): error TS2355: A function whose declared type is neither 'undefined', 'void', nor 'any' must return a value.`
- `src/utils/test-gas-sponsorship.ts(152,38): error TS2339: Property 'estimateGas' does not exist on type 'SmartWalletClient<`0x${string}`>'.`

## Raw output

```
src/app/components/navigation.tsx(6,9): error TS2300: Duplicate identifier 'useNetworkType'.
src/app/components/navigation.tsx(7,9): error TS2300: Duplicate identifier 'E_NetworkType'.
src/app/components/navigation.tsx(10,9): error TS2300: Duplicate identifier 'useNetworkType'.
src/app/components/navigation.tsx(11,9): error TS2300: Duplicate identifier 'E_NetworkType'.
src/app/pages/chainlist-details.tsx(44,36): error TS2349: This expression is not callable.
  Type 'ChainData' has no call signatures.
src/app/pages/send-select.tsx(130,69): error TS2322: Type '{ address: `0x${string}`; showSymbol: boolean; }' is not assignable to type 'IntrinsicAttributes & AccountBalanceProps'.
  Property 'showSymbol' does not exist on type 'IntrinsicAttributes & AccountBalanceProps'.
src/app/pages/send.tsx(92,73): error TS2345: Argument of type 'number' is not assignable to parameter of type '11155111 | 84532 | 421614 | 998 | 11155420 | 80002 | 80008 | 11011 | 1946 | 1301 | 999999999'.
src/app/pages/send.tsx(110,13): error TS2322: Type 'number' is not assignable to type '11155111'.
src/app/pages/send.tsx(111,13): error TS2322: Type 'string' is not assignable to type '"Sepolia"'.
src/app/pages/send.tsx(112,13): error TS2322: Type '{ name: string; symbol: string; decimals: number; }' is not assignable to type '{ readonly name: "Sepolia Ether"; readonly symbol: "ETH"; readonly decimals: 18; }'.
src/app/pages/send.tsx(114,33): error TS2322: Type 'string' is not assignable to type '"https://11155111.rpc.thirdweb.com"'.
src/app/pages/send.tsx(117,13): error TS2322: Type '{ default: { name: "Explorer"; url: string; }; }' is not assignable to type '{ readonly default: { readonly name: "Etherscan"; readonly url: "https://sepolia.etherscan.io"; readonly apiUrl: "https://api-sepolia.etherscan.io/api"; }; }'.
  Types of property 'default' are incompatible.
    Property 'apiUrl' is missing in type '{ name: "Explorer"; url: string; }' but required in type '{ readonly name: "Etherscan"; readonly url: "https://sepolia.etherscan.io"; readonly apiUrl: "https://api-sepolia.etherscan.io/api"; }'.
src/app/pages/send.tsx(123,11): error TS2322: Type 'Chain | { blockExplorers: { readonly default: { readonly name: "Etherscan"; readonly url: "https://sepolia.etherscan.io"; readonly apiUrl: "https://api-sepolia.etherscan.io/api"; }; }; ... 13 more ...; serializers?: ChainSerializers<...>; }' is not assignable to type '{ blockExplorers: { readonly default: { readonly name: "Etherscan"; readonly url: "https://sepolia.etherscan.io"; readonly apiUrl: "https://api-sepolia.etherscan.io/api"; }; }; blockTime?: number; ... 12 more ...; serializers?: ChainSerializers<...>; }'.
  Type 'Chain' is not assignable to type '{ blockExplorers: { readonly default: { readonly name: "Etherscan"; readonly url: "https://sepolia.etherscan.io"; readonly apiUrl: "https://api-sepolia.etherscan.io/api"; }; }; blockTime?: number; ... 12 more ...; serializers?: ChainSerializers<...>; }'.
src/app/pages/send.tsx(173,52): error TS2345: Argument of type 'string' is not assignable to parameter of type '`0x${string}`'.
src/app/pages/settings/accounts.tsx(97,55): error TS2554: Expected 1 arguments, but got 2.
src/app/pages/settings/test-transactions.tsx(252,60): error TS2345: Argument of type 'string' is not assignable to parameter of type 'SetStateAction<RpcProviderType>'.
src/app/pages/swap.tsx(251,45): error TS2345: Argument of type '{ type: any; data: any; chainId: any; signature: { type: string; data: string; }; }' is not assignable to parameter of type 'SendCrossChainPreparedCallsRequest'.
  Property 'callId' is missing in type '{ type: any; data: any; chainId: any; signature: { type: string; data: string; }; }' but required in type 'SendCrossChainPreparedCallsRequest'.
src/components/AccountBalance.tsx(37,25): error TS2322: Type 'number' is not assignable to type '11155111'.
src/components/AccountBalance.tsx(38,25): error TS2322: Type 'string' is not assignable to type '"Sepolia"'.
src/components/AccountBalance.tsx(39,25): error TS2322: Type '{ name: string; symbol: string; decimals: number; }' is not assignable to type '{ readonly name: "Sepolia Ether"; readonly symbol: "ETH"; readonly decimals: 18; }'.
  Types of property 'name' are incompatible.
    Type 'string' is not assignable to type '"Sepolia Ether"'.
src/components/AccountBalance.tsx(41,47): error TS2322: Type 'string' is not assignable to type '"https://11155111.rpc.thirdweb.com"'.
src/components/AccountBalance.tsx(44,25): error TS2322: Type '{ default: { name: "Explorer"; url: string; }; }' is not assignable to type '{ readonly default: { readonly name: "Etherscan"; readonly url: "https://sepolia.etherscan.io"; readonly apiUrl: "https://api-sepolia.etherscan.io/api"; }; }'.
  Types of property 'default' are incompatible.
    Property 'apiUrl' is missing in type '{ name: "Explorer"; url: string; }' but required in type '{ readonly name: "Etherscan"; readonly url: "https://sepolia.etherscan.io"; readonly apiUrl: "https://api-sepolia.etherscan.io/api"; }'.
src/components/AccountBalance.tsx(50,21): error TS2322: Type 'Chain | { blockExplorers: { readonly default: { readonly name: "Etherscan"; readonly url: "https://sepolia.etherscan.io"; readonly apiUrl: "https://api-sepolia.etherscan.io/api"; }; }; ... 13 more ...; serializers?: ChainSerializers<...>; }' is not assignable to type '{ blockExplorers: { readonly default: { readonly name: "Etherscan"; readonly url: "https://sepolia.etherscan.io"; readonly apiUrl: "https://api-sepolia.etherscan.io/api"; }; }; blockTime?: number; ... 12 more ...; serializers?: ChainSerializers<...>; }'.
  Type 'Chain' is not assignable to type '{ blockExplorers: { readonly default: { readonly name: "Etherscan"; readonly url: "https://sepolia.etherscan.io"; readonly apiUrl: "https://api-sepolia.etherscan.io/api"; }; }; blockTime?: number; ... 12 more ...; serializers?: ChainSerializers<...>; }'.
    The types of 'blockExplorers.default.name' are incompatible between these types.
      Type 'string' is not assignable to type '"Etherscan"'.
src/components/ChainListDetails.tsx(49,36): error TS2349: This expression is not callable.
  Type 'ChainData' has no call signatures.
src/components/ChainListExplorer.tsx(163,8): error TS2349: This expression is not callable.
  Type 'ChainData' has no call signatures.
src/components/CreateAccountDialog.tsx(52,66): error TS2554: Expected 1 arguments, but got 2.
src/components/CustomChainItem.tsx(34,36): error TS2349: This expression is not callable.
  Type 'ChainData' has no call signatures.
src/components/PrivateRoute.tsx(2,17): error TS2724: '"react-router-dom"' has no exported member named 'Redirect'. Did you mean 'redirect'?
src/components/PrivateRoute.tsx(3,27): error TS2307: Cannot find module 'ui/utils' or its corresponding type declarations.
src/components/PrivateRoute.tsx(27,27): error TS2322: Type '{ render: () => Element; }' is not assignable to type 'IntrinsicAttributes & RouteProps'.
  Property 'render' does not exist on type 'IntrinsicAttributes & RouteProps'.
src/components/ProfileDropdown.tsx(6,8): error TS2307: Cannot find module '@clerk/chrome-extension' or its corresponding type declarations.
src/components/ProfileDropdown.tsx(9,16): error TS2305: Module '"react-router-dom"' has no exported member 'useHistory'.
src/components/ProfileDropdown.tsx(11,50): error TS2307: Cannot find module 'ui/utils' or its corresponding type declarations.
src/components/ProfileDropdown.tsx(60,10): error TS2578: Unused '@ts-expect-error' directive.
src/components/ProfileDropdown.tsx(77,10): error TS2578: Unused '@ts-expect-error' directive.
src/components/QRCode/QRCodeScanner.tsx(4,35): error TS2307: Cannot find module '@yudiel/react-qr-scanner' or its corresponding type declarations.
src/components/TestRPCReliabilityManual.tsx(1,24): error TS2307: Cannot find module 'ethers' or its corresponding type declarations.
src/components/TestRPCReliabilityMinimalUsingEthers.tsx(2,24): error TS2307: Cannot find module 'ethers' or its corresponding type declarations.
src/components/TestRPCReliabilityUsingEthers.tsx(1,24): error TS2307: Cannot find module 'ethers' or its corresponding type declarations.
src/components/ui/toast.tsx(79,42): error TS2322: Type '{ children: Element[]; direction: "column"; gap: "1"; flex: string; }' is not assignable to type 'IntrinsicAttributes & (FlexProps & RefAttributes<HTMLDivElement>)'.
  Property 'flex' does not exist on type 'IntrinsicAttributes & (FlexProps & RefAttributes<HTMLDivElement>)'.
src/components/UINetworkSelection.tsx(18,20): error TS2304: Cannot find name 'Chain'.
src/components/UINetworkSelection.tsx(19,16): error TS2304: Cannot find name 'E_NetworkType'.
src/components/wallet/accounts-tab.tsx(57,13): error TS2322: Type 'number' is not assignable to type '11155111'.
src/components/wallet/accounts-tab.tsx(58,13): error TS2322: Type 'string' is not assignable to type '"Sepolia"'.
src/components/wallet/accounts-tab.tsx(59,13): error TS2322: Type '{ name: string; symbol: string; decimals: number; }' is not assignable to type '{ readonly name: "Sepolia Ether"; readonly symbol: "ETH"; readonly decimals: 18; }'.
src/components/wallet/accounts-tab.tsx(61,33): error TS2322: Type 'string' is not assignable to type '"https://11155111.rpc.thirdweb.com"'.
src/components/wallet/accounts-tab.tsx(64,13): error TS2322: Type '{ default: { name: "Explorer"; url: string; }; }' is not assignable to type '{ readonly default: { readonly name: "Etherscan"; readonly url: "https://sepolia.etherscan.io"; readonly apiUrl: "https://api-sepolia.etherscan.io/api"; }; }'.
  Types of property 'default' are incompatible.
    Property 'apiUrl' is missing in type '{ name: "Explorer"; url: string; }' but required in type '{ readonly name: "Etherscan"; readonly url: "https://sepolia.etherscan.io"; readonly apiUrl: "https://api-sepolia.etherscan.io/api"; }'.
src/components/wallet/accounts-tab.tsx(70,11): error TS2322: Type 'Chain | { blockExplorers: { readonly default: { readonly name: "Etherscan"; readonly url: "https://sepolia.etherscan.io"; readonly apiUrl: "https://api-sepolia.etherscan.io/api"; }; }; ... 13 more ...; serializers?: ChainSerializers<...>; }' is not assignable to type '{ blockExplorers: { readonly default: { readonly name: "Etherscan"; readonly url: "https://sepolia.etherscan.io"; readonly apiUrl: "https://api-sepolia.etherscan.io/api"; }; }; blockTime?: number; ... 12 more ...; serializers?: ChainSerializers<...>; }'.
  Type 'Chain' is not assignable to type '{ blockExplorers: { readonly default: { readonly name: "Etherscan"; readonly url: "https://sepolia.etherscan.io"; readonly apiUrl: "https://api-sepolia.etherscan.io/api"; }; }; blockTime?: number; ... 12 more ...; serializers?: ChainSerializers<...>; }'.
src/components/wallet/transactions-tab.tsx(212,73): error TS2339: Property 'enabled' does not exist on type 'Promise<{ enabled: boolean; status: "active" | "inactive" | "not-configured"; message: string; icon: string; }>'.
src/components/wallet/transactions-tab.tsx(286,37): error TS2339: Property 'enabled' does not exist on type 'Promise<{ enabled: boolean; status: "active" | "inactive" | "not-configured"; message: string; icon: string; }>'.
src/components/wallet/transactions-tab.tsx(297,37): error TS2339: Property 'enabled' does not exist on type 'Promise<{ enabled: boolean; status: "active" | "inactive" | "not-configured"; message: string; icon: string; }>'.
src/config/gasManager.ts(47,46): error TS2339: Property 'get' does not exist on type 'typeof import("/Users/blessed/WebstormProjects/wallet-pro/node_modules/.pnpm/@plasmohq+storage@1.15.0_react@19.2.0/node_modules/@plasmohq/storage/dist/index")'.
src/config/gasManager.ts(48,45): error TS2339: Property 'get' does not exist on type 'typeof import("/Users/blessed/WebstormProjects/wallet-pro/node_modules/.pnpm/@plasmohq+storage@1.15.0_react@19.2.0/node_modules/@plasmohq/storage/dist/index")'.
src/config/gasManager.ts(81,46): error TS2339: Property 'set' does not exist on type 'typeof import("/Users/blessed/WebstormProjects/wallet-pro/node_modules/.pnpm/@plasmohq+storage@1.15.0_react@19.2.0/node_modules/@plasmohq/storage/dist/index")'.
src/config/gasManager.ts(82,31): error TS2339: Property 'set' does not exist on type 'typeof import("/Users/blessed/WebstormProjects/wallet-pro/node_modules/.pnpm/@plasmohq+storage@1.15.0_react@19.2.0/node_modules/@plasmohq/storage/dist/index")'.
src/page-provider/index.ts(27,5): error TS2717: Subsequent property declarations must have the same type.  Property 'ethereum' must be of type 'EthereumProvider', but here has type 'EthereumProvider'.
src/polyfills.ts(3,18): error TS2339: Property 'isNaN' does not exist on type 'Math'.
src/polyfills.ts(4,8): error TS2339: Property 'isNaN' does not exist on type 'Math'.
src/popup.tsx(149,69): error TS2322: Type '{ api_host: string; defaults: string; }' is not assignable to type 'Partial<PostHogConfig>'.
  Types of property 'defaults' are incompatible.
    Type 'string' is not assignable to type 'ConfigDefaults'.
src/services/balance.ts(198,51): error TS2345: Argument of type '{ address: `0x${string}`; abi: readonly [{ readonly inputs: readonly [{ readonly name: "account"; readonly type: "address"; }]; readonly name: "balanceOf"; readonly outputs: readonly [{ readonly name: ""; readonly type: "uint256"; }]; readonly stateMutability: "view"; readonly type: "function"; }]; functionName: "ba...' is not assignable to parameter of type 'ReadContractParameters<readonly [{ readonly inputs: readonly [{ readonly name: "account"; readonly type: "address"; }]; readonly name: "balanceOf"; readonly outputs: readonly [{ readonly name: ""; readonly type: "uint256"; }]; readonly stateMutability: "view"; readonly type: "function"; }], "balanceOf", readonly [.....'.
  Type '{ address: `0x${string}`; abi: readonly [{ readonly inputs: readonly [{ readonly name: "account"; readonly type: "address"; }]; readonly name: "balanceOf"; readonly outputs: readonly [{ readonly name: ""; readonly type: "uint256"; }]; readonly stateMutability: "view"; readonly type: "function"; }]; functionName: "ba...' is not assignable to type '{ blockNumber?: bigint; authorizationList: any; account?: `0x${string}` | Account; blockOverrides?: BlockOverrides<bigint, number>; blockTag?: BlockTag; factory?: `0x${string}`; factoryData?: `0x${string}`; stateOverride?: StateOverride; } & { ...; } & { ...; } & { ...; }'.
    Property 'authorizationList' is missing in type '{ address: `0x${string}`; abi: readonly [{ readonly inputs: readonly [{ readonly name: "account"; readonly type: "address"; }]; readonly name: "balanceOf"; readonly outputs: readonly [{ readonly name: ""; readonly type: "uint256"; }]; readonly stateMutability: "view"; readonly type: "function"; }]; functionName: "ba...' but required in type '{ blockNumber?: bigint; authorizationList: any; account?: `0x${string}` | Account; blockOverrides?: BlockOverrides<bigint, number>; blockTag?: BlockTag; factory?: `0x${string}`; factoryData?: `0x${string}`; stateOverride?: StateOverride; }'.
src/services/connectedDApps.ts(6,10): error TS2459: Module '"~services/wallet"' declares 'getStoredAccounts' locally, but it is not exported.
src/services/connectedDApps.ts(21,5): error TS2740: Type '{}' is missing the following properties from type 'ConnectedDApp[]': length, pop, push, concat, and 35 more.
src/services/connectedDApps.ts(189,27): error TS2339: Property 'accounts' does not exist on type 'unknown'.
src/services/connectedDApps.ts(193,28): error TS2339: Property 'accounts' does not exist on type 'unknown'.
src/services/connectedDApps.ts(194,31): error TS2339: Property 'timestamp' does not exist on type 'unknown'.
src/services/recovery.ts(122,46): error TS2345: Argument of type 'unknown' is not assignable to parameter of type 'string'.
src/services/recovery.ts(144,3): error TS2322: Type 'unknown' is not assignable to type 'number'.
src/services/security.ts(75,35): error TS2345: Argument of type 'unknown' is not assignable to parameter of type 'string'.
src/services/security.ts(171,3): error TS2322: Type 'unknown' is not assignable to type 'number'.
src/services/security.ts(206,46): error TS2363: The right-hand side of an arithmetic operation must be of type 'any', 'number', 'bigint' or an enum type.
src/services/security.ts(208,7): error TS2365: Operator '>' cannot be applied to types 'number' and 'unknown'.
src/services/security.ts(230,5): error TS2322: Type 'unknown' is not assignable to type 'number'.
src/services/security.ts(231,5): error TS2322: Type 'unknown' is not assignable to type 'number'.
src/services/swap.ts(241,3): error TS2322: Type 'unknown' is not assignable to type 'string'.
src/services/swap.ts(321,19): error TS2345: Argument of type 'unknown' is not assignable to parameter of type 'string'.
src/services/tokenDetection.ts(100,27): error TS2345: Argument of type '{ address: `0x${string}`; abi: readonly [{ readonly inputs: readonly []; readonly name: "name"; readonly outputs: readonly [{ readonly name: ""; readonly type: "string"; }]; readonly stateMutability: "view"; readonly type: "function"; }, { ...; }, { ...; }, { ...; }]; functionName: "name"; }' is not assignable to parameter of type 'ReadContractParameters<readonly [{ readonly inputs: readonly []; readonly name: "name"; readonly outputs: readonly [{ readonly name: ""; readonly type: "string"; }]; readonly stateMutability: "view"; readonly type: "function"; }, { readonly inputs: readonly []; readonly name: "symbol"; readonly outputs: readonly [.....'.
  Type '{ address: `0x${string}`; abi: readonly [{ readonly inputs: readonly []; readonly name: "name"; readonly outputs: readonly [{ readonly name: ""; readonly type: "string"; }]; readonly stateMutability: "view"; readonly type: "function"; }, { ...; }, { ...; }, { ...; }]; functionName: "name"; }' is not assignable to type '{ blockNumber?: bigint; authorizationList: any; account?: `0x${string}` | Account; blockOverrides?: BlockOverrides<bigint, number>; blockTag?: BlockTag; factory?: `0x${string}`; factoryData?: `0x${string}`; stateOverride?: StateOverride; } & { ...; } & { ...; }'.
    Property 'authorizationList' is missing in type '{ address: `0x${string}`; abi: readonly [{ readonly inputs: readonly []; readonly name: "name"; readonly outputs: readonly [{ readonly name: ""; readonly type: "string"; }]; readonly stateMutability: "view"; readonly type: "function"; }, { ...; }, { ...; }, { ...; }]; functionName: "name"; }' but required in type '{ blockNumber?: bigint; authorizationList: any; account?: `0x${string}` | Account; blockOverrides?: BlockOverrides<bigint, number>; blockTag?: BlockTag; factory?: `0x${string}`; factoryData?: `0x${string}`; stateOverride?: StateOverride; }'.
src/services/tokenDetection.ts(105,27): error TS2345: Argument of type '{ address: `0x${string}`; abi: readonly [{ readonly inputs: readonly []; readonly name: "name"; readonly outputs: readonly [{ readonly name: ""; readonly type: "string"; }]; readonly stateMutability: "view"; readonly type: "function"; }, { ...; }, { ...; }, { ...; }]; functionName: "symbol"; }' is not assignable to parameter of type 'ReadContractParameters<readonly [{ readonly inputs: readonly []; readonly name: "name"; readonly outputs: readonly [{ readonly name: ""; readonly type: "string"; }]; readonly stateMutability: "view"; readonly type: "function"; }, { readonly inputs: readonly []; readonly name: "symbol"; readonly outputs: readonly [.....'.
  Type '{ address: `0x${string}`; abi: readonly [{ readonly inputs: readonly []; readonly name: "name"; readonly outputs: readonly [{ readonly name: ""; readonly type: "string"; }]; readonly stateMutability: "view"; readonly type: "function"; }, { ...; }, { ...; }, { ...; }]; functionName: "symbol"; }' is not assignable to type '{ blockNumber?: bigint; authorizationList: any; account?: `0x${string}` | Account; blockOverrides?: BlockOverrides<bigint, number>; blockTag?: BlockTag; factory?: `0x${string}`; factoryData?: `0x${string}`; stateOverride?: StateOverride; } & { ...; } & { ...; }'.
    Property 'authorizationList' is missing in type '{ address: `0x${string}`; abi: readonly [{ readonly inputs: readonly []; readonly name: "name"; readonly outputs: readonly [{ readonly name: ""; readonly type: "string"; }]; readonly stateMutability: "view"; readonly type: "function"; }, { ...; }, { ...; }, { ...; }]; functionName: "symbol"; }' but required in type '{ blockNumber?: bigint; authorizationList: any; account?: `0x${string}` | Account; blockOverrides?: BlockOverrides<bigint, number>; blockTag?: BlockTag; factory?: `0x${string}`; factoryData?: `0x${string}`; stateOverride?: StateOverride; }'.
src/services/tokenDetection.ts(110,27): error TS2345: Argument of type '{ address: `0x${string}`; abi: readonly [{ readonly inputs: readonly []; readonly name: "name"; readonly outputs: readonly [{ readonly name: ""; readonly type: "string"; }]; readonly stateMutability: "view"; readonly type: "function"; }, { ...; }, { ...; }, { ...; }]; functionName: "decimals"; }' is not assignable to parameter of type 'ReadContractParameters<readonly [{ readonly inputs: readonly []; readonly name: "name"; readonly outputs: readonly [{ readonly name: ""; readonly type: "string"; }]; readonly stateMutability: "view"; readonly type: "function"; }, { readonly inputs: readonly []; readonly name: "symbol"; readonly outputs: readonly [.....'.
  Type '{ address: `0x${string}`; abi: readonly [{ readonly inputs: readonly []; readonly name: "name"; readonly outputs: readonly [{ readonly name: ""; readonly type: "string"; }]; readonly stateMutability: "view"; readonly type: "function"; }, { ...; }, { ...; }, { ...; }]; functionName: "decimals"; }' is not assignable to type '{ blockNumber?: bigint; authorizationList: any; account?: `0x${string}` | Account; blockOverrides?: BlockOverrides<bigint, number>; blockTag?: BlockTag; factory?: `0x${string}`; factoryData?: `0x${string}`; stateOverride?: StateOverride; } & { ...; } & { ...; }'.
    Property 'authorizationList' is missing in type '{ address: `0x${string}`; abi: readonly [{ readonly inputs: readonly []; readonly name: "name"; readonly outputs: readonly [{ readonly name: ""; readonly type: "string"; }]; readonly stateMutability: "view"; readonly type: "function"; }, { ...; }, { ...; }, { ...; }]; functionName: "decimals"; }' but required in type '{ blockNumber?: bigint; authorizationList: any; account?: `0x${string}` | Account; blockOverrides?: BlockOverrides<bigint, number>; blockTag?: BlockTag; factory?: `0x${string}`; factoryData?: `0x${string}`; stateOverride?: StateOverride; }'.
src/services/tokenDetection.ts(115,27): error TS2345: Argument of type '{ address: `0x${string}`; abi: readonly [{ readonly inputs: readonly []; readonly name: "name"; readonly outputs: readonly [{ readonly name: ""; readonly type: "string"; }]; readonly stateMutability: "view"; readonly type: "function"; }, { ...; }, { ...; }, { ...; }]; functionName: "totalSupply"; }' is not assignable to parameter of type 'ReadContractParameters<readonly [{ readonly inputs: readonly []; readonly name: "name"; readonly outputs: readonly [{ readonly name: ""; readonly type: "string"; }]; readonly stateMutability: "view"; readonly type: "function"; }, { readonly inputs: readonly []; readonly name: "symbol"; readonly outputs: readonly [.....'.
  Type '{ address: `0x${string}`; abi: readonly [{ readonly inputs: readonly []; readonly name: "name"; readonly outputs: readonly [{ readonly name: ""; readonly type: "string"; }]; readonly stateMutability: "view"; readonly type: "function"; }, { ...; }, { ...; }, { ...; }]; functionName: "totalSupply"; }' is not assignable to type '{ blockNumber?: bigint; authorizationList: any; account?: `0x${string}` | Account; blockOverrides?: BlockOverrides<bigint, number>; blockTag?: BlockTag; factory?: `0x${string}`; factoryData?: `0x${string}`; stateOverride?: StateOverride; } & { ...; } & { ...; }'.
    Property 'authorizationList' is missing in type '{ address: `0x${string}`; abi: readonly [{ readonly inputs: readonly []; readonly name: "name"; readonly outputs: readonly [{ readonly name: ""; readonly type: "string"; }]; readonly stateMutability: "view"; readonly type: "function"; }, { ...; }, { ...; }, { ...; }]; functionName: "totalSupply"; }' but required in type '{ blockNumber?: bigint; authorizationList: any; account?: `0x${string}` | Account; blockOverrides?: BlockOverrides<bigint, number>; blockTag?: BlockTag; factory?: `0x${string}`; factoryData?: `0x${string}`; stateOverride?: StateOverride; }'.
src/services/transactionStatusMonitor.ts(72,46): error TS2339: Property 'hash' does not exist on type 'string'.
src/tabs/onboarding.tsx(70,47): error TS2554: Expected 1 arguments, but got 2.
src/tabs/test-gas-sponsorship.tsx(173,49): error TS2339: Property 'enabled' does not exist on type 'Promise<{ enabled: boolean; status: "active" | "inactive" | "not-configured"; message: string; icon: string; }>'.
src/tabs/test-gas-sponsorship.tsx(176,43): error TS2339: Property 'icon' does not exist on type 'Promise<{ enabled: boolean; status: "active" | "inactive" | "not-configured"; message: string; icon: string; }>'.
src/tabs/test-gas-sponsorship.tsx(176,71): error TS2339: Property 'message' does not exist on type 'Promise<{ enabled: boolean; status: "active" | "inactive" | "not-configured"; message: string; icon: string; }>'.
src/utils/index.ts(168,49): error TS2355: A function whose declared type is neither 'undefined', 'void', nor 'any' must return a value.
src/utils/test-gas-sponsorship.ts(152,38): error TS2339: Property 'estimateGas' does not exist on type 'SmartWalletClient<`0x${string}`>'.
```

## Related build baseline

`pnpm build:plasmo` succeeds after fixing the tsconfig `extends` resolution (see Phase 0 in `plans/remediation-checklist.md`).

`pnpm build:next` currently fails type-checking at `src/app/components/navigation.tsx:6` (`Duplicate identifier 'useNetworkType'`). This is one of the pre-existing errors above; the Next build will keep failing on the next one until the typecheck baseline is burned down.
