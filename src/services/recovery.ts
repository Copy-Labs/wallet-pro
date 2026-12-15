/**
 * Recovery Service
 * Handles seed phrase generation, backup, and account recovery
 */

import { generateMnemonic, mnemonicToSeedSync, validateMnemonic } from 'bip39'
import { HDKey } from '@scure/bip32'
import { privateKeyToAccount } from 'viem/accounts'
import browser from 'webextension-polyfill'
import { encryptWithPassword, decryptWithPassword } from './encryption'
import { encryptString, decryptString } from './keyVault'
import type { EncryptedKey, WalletAccount } from '~/types/account'
import { logger } from '~utils/logger'
import '~utils/bufferPolyfill'

// Storage keys
const STORAGE_KEYS = {
  ENCRYPTED_MNEMONIC: 'recovery_encrypted_mnemonic',
  HAS_BACKUP: 'recovery_has_backup',
  BACKUP_TIMESTAMP: 'recovery_backup_timestamp'
}

// BIP-44 derivation path for Ethereum
// m/44'/60'/0'/0/index
const ETHEREUM_DERIVATION_PATH = "m/44'/60'/0'/0"

/**
 * Generate a new BIP-39 mnemonic (12 words)
 */
export function generateSeedPhrase(): string {
  return generateMnemonic(128) // 128 bits = 12 words
}

/**
 * Validate a seed phrase
 */
export function validateSeedPhrase(mnemonic: string): boolean {
  return validateMnemonic(mnemonic)
}

/**
 * Derive private key from seed phrase at specific index
 */
export function derivePrivateKeyFromSeed(mnemonic: string, index: number = 0): string {
  if (!validateMnemonic(mnemonic)) {
    throw new Error('Invalid seed phrase')
  }

  // Convert mnemonic to seed
  const seed = mnemonicToSeedSync(mnemonic)

  // Create HD key from seed
  const hdKey = HDKey.fromMasterSeed(new Uint8Array(seed))

  // Derive key at path
  const path = `${ETHEREUM_DERIVATION_PATH}/${index}`
  const derivedKey = hdKey.derive(path)

  if (!derivedKey.privateKey) {
    throw new Error('Failed to derive private key')
  }

  // Convert to hex string
  return '0x' + Array.from(derivedKey.privateKey).map((b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Derive multiple accounts from seed phrase
 */
export function deriveAccountsFromSeed(
  mnemonic: string,
  count: number = 1,
  startIndex: number = 0
): Array<{ privateKey: string; address: string; index: number }> {
  const accounts = []

  for (let i = 0; i < count; i++) {
    const index = startIndex + i
    const privateKey = derivePrivateKeyFromSeed(mnemonic, index)
    const account = privateKeyToAccount(privateKey as `0x${string}`)

    accounts.push({
      privateKey,
      address: account.address,
      index
    })
  }

  return accounts
}

/**
 * Decode the stored mnemonic payload. New backups are vault-encrypted
 * (`{ version: 2, ciphertext }`); older ones are the base64 blob produced by
 * `encryptWithPassword`.
 */
function parseStoredMnemonic(stored: unknown): EncryptedKey | string {
  if (typeof stored !== 'string') {
    throw new Error('No seed phrase found')
  }
  try {
    const parsed = JSON.parse(stored)
    if (parsed && parsed.version === 2 && typeof parsed.ciphertext === 'string') {
      return parsed as EncryptedKey
    }
  } catch {
    // legacy base64 payload, not JSON
  }
  return stored
}

/**
 * Save the seed phrase encrypted with the wallet vault key.
 * The vault must be unlocked (i.e. the wallet is unlocked).
 */
export async function saveSeedPhrase(mnemonic: string, _password?: string): Promise<void> {
  if (!validateMnemonic(mnemonic)) {
    throw new Error('Invalid seed phrase')
  }

  const encrypted = await encryptString(mnemonic)

  await browser.storage.local.set({
    [STORAGE_KEYS.ENCRYPTED_MNEMONIC]: JSON.stringify(encrypted),
    [STORAGE_KEYS.HAS_BACKUP]: true,
    [STORAGE_KEYS.BACKUP_TIMESTAMP]: Date.now()
  })

  logger.debug('[Recovery] Seed phrase saved and encrypted')
}

/**
 * Retrieve and decrypt the seed phrase.
 *
 * The password is only needed for legacy backups; they are re-encrypted with
 * the vault key on first read.
 */
export async function getSeedPhrase(password?: string): Promise<string> {
  const result = await browser.storage.local.get(STORAGE_KEYS.ENCRYPTED_MNEMONIC)
  const stored = result[STORAGE_KEYS.ENCRYPTED_MNEMONIC]

  if (!stored) {
    throw new Error('No seed phrase found')
  }

  const payload = parseStoredMnemonic(stored)

  let mnemonic: string
  if (typeof payload === 'string') {
    if (!password) {
      throw new Error('Password required to decrypt legacy seed backup')
    }
    mnemonic = await decryptWithPassword(payload, password)
    if (validateMnemonic(mnemonic)) {
      // Migrate to the vault while we have the plaintext
      await saveSeedPhrase(mnemonic)
    }
  } else {
    mnemonic = await decryptString(payload)
  }

  if (!validateMnemonic(mnemonic)) {
    throw new Error('Decrypted seed phrase is invalid')
  }

  return mnemonic
}

/**
 * Check if seed phrase backup exists
 */
export async function hasSeedPhrase(): Promise<boolean> {
  const result = await browser.storage.local.get(STORAGE_KEYS.HAS_BACKUP)
  return result[STORAGE_KEYS.HAS_BACKUP] === true
}

/**
 * Get backup timestamp
 */
export async function getBackupTimestamp(): Promise<number | null> {
  const result = await browser.storage.local.get(STORAGE_KEYS.BACKUP_TIMESTAMP)
  return (result[STORAGE_KEYS.BACKUP_TIMESTAMP] as number | undefined) || null
}

/**
 * Export account data (encrypted)
 *
 * Deliberately password-based rather than vault-based: the backup must be
 * portable to a fresh install, where no vault key exists yet. It contains the
 * wrapped vault key itself, so restoring it restores the whole vault.
 */
export async function exportAccountData(password: string): Promise<string> {
  // Get all data from storage
  const allData = await browser.storage.local.get(null)

  // Create export object
  const exportData = {
    version: '1.0',
    timestamp: Date.now(),
    data: allData
  }

  // Encrypt export data
  const encrypted = await encryptWithPassword(JSON.stringify(exportData), password)

  return encrypted
}

/**
 * Import account data (encrypted)
 */
export async function importAccountData(encryptedData: string, password: string): Promise<void> {
  try {
    // Decrypt data
    const decrypted = await decryptWithPassword(encryptedData, password)
    const importData = JSON.parse(decrypted)

    // Validate format
    if (!importData.version || !importData.data) {
      throw new Error('Invalid backup format')
    }

    // Clear existing data
    await browser.storage.local.clear()

    // Import data
    await browser.storage.local.set(importData.data)

    logger.debug('[Recovery] Account data imported successfully')
  } catch (error) {
    logger.error('[Recovery] Import failed:', error)
    throw new Error('Failed to import account data - incorrect password or corrupted file')
  }
}

/**
 * Create backup file
 */
export function createBackupFile(encryptedData: string): Blob {
  const backupData = {
    name: 'Wallet Pro Backup',
    version: '1.0',
    timestamp: Date.now(),
    data: encryptedData
  }

  return new Blob([JSON.stringify(backupData, null, 2)], {
    type: 'application/json'
  })
}

/**
 * Parse backup file
 */
export async function parseBackupFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()

    reader.onload = (e) => {
      try {
        const content = e.target?.result as string
        const backup = JSON.parse(content)

        if (!backup.data) {
          reject(new Error('Invalid backup file format'))
          return
        }

        resolve(backup.data)
      } catch (error) {
        reject(new Error('Failed to parse backup file'))
      }
    }

    reader.onerror = () => {
      reject(new Error('Failed to read backup file'))
    }

    reader.readAsText(file)
  })
}

/**
 * Recover accounts from seed phrase
 */
export async function recoverFromSeedPhrase(
  mnemonic: string,
  password: string,
  accountCount: number = 1
): Promise<void> {
  if (!validateMnemonic(mnemonic)) {
    throw new Error('Invalid seed phrase')
  }

  // Save seed phrase
  await saveSeedPhrase(mnemonic, password)

  logger.debug('[Recovery] Accounts recovered from seed phrase')
}

/**
 * Delete seed phrase (dangerous!)
 */
export async function deleteSeedPhrase(): Promise<void> {
  await browser.storage.local.remove([
    STORAGE_KEYS.ENCRYPTED_MNEMONIC,
    STORAGE_KEYS.HAS_BACKUP,
    STORAGE_KEYS.BACKUP_TIMESTAMP
  ])

  logger.debug('[Recovery] Seed phrase deleted')
}

