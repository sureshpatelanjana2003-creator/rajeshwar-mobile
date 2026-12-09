import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const KEY_LENGTH = 64;

/**
 * Hash a password using Node.js native memory-hard scrypt with a 16-byte random salt.
 * Format: scrypt$<hex_salt>$<hex_derived_key>
 */
export async function hashPassword(plainText: string): Promise<string> {
  if (!plainText || plainText.length < 6) {
    throw new Error('Password must be at least 6 characters');
  }
  const salt = randomBytes(16).toString('hex');
  const derived = (await scryptAsync(plainText, salt, KEY_LENGTH)) as Buffer;
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

export async function verifyPassword(plainText: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, expectedHex] = parts;
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const derivedBuf = (await scryptAsync(plainText, salt, expectedBuf.length)) as Buffer;
  if (derivedBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(derivedBuf, expectedBuf);
}
