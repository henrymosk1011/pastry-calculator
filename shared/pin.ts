// PIN hashing, shared by the Worker (to check a PIN) and scripts/set-pin.ts (to make the hash).
// The hash looks like: pbkdf2-sha256:ITERATIONS:SALT_HEX:HASH_HEX

export const PIN_ITERATIONS = 100_000;
const SCHEME = 'pbkdf2-sha256';

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

async function derive(pin: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    key,
    256,
  );
  return new Uint8Array(bits);
}

export function isSixDigits(pin: string): boolean {
  return /^\d{6}$/.test(pin);
}

export async function hashPin(pin: string, iterations = PIN_ITERATIONS): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(pin, salt, iterations);
  return [SCHEME, iterations, toHex(salt), toHex(hash)].join(':');
}

export async function checkPin(pin: string, stored: string): Promise<boolean> {
  const [scheme, iterationsText, saltHex, hashHex] = stored.trim().split(':');
  const iterations = Number(iterationsText);
  if (scheme !== SCHEME || !Number.isInteger(iterations) || iterations < 1 || !saltHex || !hashHex) return false;
  const expected = fromHex(hashHex);
  const actual = await derive(pin, fromHex(saltHex), iterations);
  if (actual.length !== expected.length) return false;
  // Compare every byte, so the time taken says nothing about where they differ.
  let difference = 0;
  for (let i = 0; i < actual.length; i++) difference |= actual[i] ^ expected[i];
  return difference === 0;
}
