import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

function resolveKey(version: string): Buffer {
  const envName = `ENCRYPTION_KEY_${version.toUpperCase()}`;
  const hexKey = process.env[envName];
  if (!hexKey || !/^[0-9a-fA-F]{64}$/.test(hexKey)) {
    throw new Error(
      `Missing or invalid ${envName}. Provide a 64-character hex string (32 bytes).`,
    );
  }
  return Buffer.from(hexKey, 'hex');
}

export interface EncryptedPayload {
  ciphertext: string;
  keyVersion: string;
}

/**
 * Encrypts sensitive strings (LinkedIn OAuth tokens, BYOK AI keys) using AES-256-GCM.
 * Output format: base64(iv):base64(authTag):base64(encryptedData)
 */
export function encryptSecret(plaintext: string, keyVersion?: string): EncryptedPayload {
  const version = keyVersion ?? process.env.CURRENT_ENCRYPTION_KEY_VERSION ?? 'v1';
  const key = resolveKey(version);
  const iv = randomBytes(IV_LENGTH);

  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    ciphertext: `${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`,
    keyVersion: version,
  };
}

/**
 * Decrypts a secret produced by encryptSecret using its stored key version.
 */
export function decryptSecret(ciphertext: string, keyVersion: string): string {
  const parts = ciphertext.split(':');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted secret payload.');
  }

  const [ivB64, authTagB64, dataB64] = parts;
  if (!ivB64 || !authTagB64 || !dataB64) {
    throw new Error('Incomplete encrypted secret payload.');
  }

  const key = resolveKey(keyVersion);
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(authTagB64, 'base64');
  const data = Buffer.from(dataB64, 'base64');

  const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });
  decipher.setAuthTag(authTag);

  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

export function generateOAuthState(): { rawState: string; stateHash: string } {
  const rawState = randomBytes(32).toString('base64url');
  return { rawState, stateHash: hashSha256(rawState) };
}

export function hashSha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function deterministicJitterSeconds(seed: string, maxSeconds = 240): number {
  const digest = hashSha256(seed);
  const num = Number.parseInt(digest.slice(0, 8), 16);
  return num % Math.max(1, maxSeconds);
}
