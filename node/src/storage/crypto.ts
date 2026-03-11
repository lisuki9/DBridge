/**
 * Crypto utilities for password encryption/decryption
 * Uses AES-256-GCM for authenticated encryption
 *
 * Format history:
 *   v1 (legacy): iv:authTag:ciphertext  — fixed salt "mcp-mysql-ro-salt-v1"
 *   v2 (current): salt:iv:authTag:ciphertext — random 16-byte salt per encryption
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ALGORITHM = 'aes-256-gcm';
const KEY_LENGTH = 32; // 256 bits
const IV_LENGTH = 16;  // 128 bits
const SALT_LENGTH = 16; // 128 bits random salt
const LEGACY_SALT = 'mcp-mysql-ro-salt-v1'; // Only used for decrypting old data

/**
 * Derive encryption key from master password using a random salt
 */
function deriveKey(masterKey: string, salt: Buffer | string): Buffer {
  return crypto.scryptSync(masterKey, salt, KEY_LENGTH);
}

/**
 * Encrypt plaintext using AES-256-GCM with random salt
 * @param plaintext - Text to encrypt
 * @param masterKey - Master password for key derivation
 * @returns Encrypted string in format: salt:iv:authTag:ciphertext (all hex encoded)
 */
export function encrypt(plaintext: string, masterKey: string): string {
  const salt = crypto.randomBytes(SALT_LENGTH);
  const key = deriveKey(masterKey, salt);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  let encrypted = cipher.update(plaintext, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag();

  return `${salt.toString('hex')}:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
}

/**
 * Decrypt ciphertext using AES-256-GCM
 * Supports both v2 (random salt, 4 parts) and v1 (fixed salt, 3 parts) formats
 * @param encrypted - Encrypted string
 * @param masterKey - Master password for key derivation
 * @returns Decrypted plaintext
 */
export function decrypt(encrypted: string, masterKey: string): string {
  const parts = encrypted.split(':');

  if (parts.length === 4) {
    // v2 format: salt:iv:authTag:ciphertext
    const [saltHex, ivHex, authTagHex, ciphertext] = parts;
    const key = deriveKey(masterKey, Buffer.from(saltHex, 'hex'));
    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');

    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(ciphertext, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  }

  if (parts.length === 3) {
    // v1 legacy format: iv:authTag:ciphertext (fixed salt)
    const [ivHex, authTagHex, ciphertext] = parts;
    const key = deriveKey(masterKey, LEGACY_SALT);
    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');

    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(ciphertext, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  }

  throw new Error('Invalid encrypted format: expected 3 or 4 colon-separated parts');
}

/**
 * Generate a random master key
 * @returns Random 32-byte key as hex string
 */
export function generateMasterKey(): string {
  return crypto.randomBytes(KEY_LENGTH).toString('hex');
}

/**
 * Load master key from file
 * @param keyFilePath - Path to the key file
 * @returns Master key string
 */
export function loadMasterKey(keyFilePath: string): string {
  if (!fs.existsSync(keyFilePath)) {
    throw new Error(`Master key file not found: ${keyFilePath}`);
  }
  return fs.readFileSync(keyFilePath, 'utf8').trim();
}

/**
 * Save master key to file with restricted permissions
 * @param keyFilePath - Path to save the key file
 * @param masterKey - Master key to save
 */
export function saveMasterKey(keyFilePath: string, masterKey: string): void {
  const dir = path.dirname(keyFilePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  fs.writeFileSync(keyFilePath, masterKey, { mode: 0o600 });
}

/**
 * Ensure master key exists, generate if not
 * @param keyFilePath - Path to the key file
 * @returns Master key string
 */
export function ensureMasterKey(keyFilePath: string): string {
  if (fs.existsSync(keyFilePath)) {
    return loadMasterKey(keyFilePath);
  }
  const masterKey = generateMasterKey();
  saveMasterKey(keyFilePath, masterKey);
  return masterKey;
}

/**
 * Hash a string using SHA-256
 * @param input - String to hash
 * @returns Hex-encoded hash
 */
export function hash(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}