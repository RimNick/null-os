import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';

/**
 * DEVELOPER GRANT (0.3.22). The official NULL server signs a short grant for the developer's own signed-in account
 * (DEVELOPER_ACCOUNTS + DEV_GRANT_KEY on the server). The desktop program checks the signature against the public key
 * built into the app (DEV_GRANT_PUBLIC_KEY) before it shows the Developer tab or opens any real-trading function, so a
 * player-hosted server cannot hand out grants: only the holder of the private key can.
 *
 * Honest limit: anyone can modify their own copy of the program. What protects the developer is that exchange keys are
 * stored only on the developer's own PC, encrypted, and never leave it; an unlocked tab on someone else's PC has no keys.
 */
export const DEV_GRANT_PUBLIC_KEY = 'MCowBQYDK2VwAyEAVkeqF+djzlkOkkXlhHWdKSdRxRnLap/QW6oE1rttL48=';

export type DevGrant = { v: 1; sub: string; callsign: string; iat: number; exp: number; scope: 'dev-trading' };

const b64u = (b: Buffer) => b.toString('base64url');

/** Server side: sign a grant. `privateKeyB64` is the PKCS#8 DER key, base64 (DEV_GRANT_KEY). */
export function signGrant(privateKeyB64: string, accountId: string, callsign: string, now = Date.now(), days = 30): string {
  const key = createPrivateKey({ key: Buffer.from(privateKeyB64, 'base64'), format: 'der', type: 'pkcs8' });
  const g: DevGrant = { v: 1, sub: accountId, callsign, iat: now, exp: now + days * 86_400_000, scope: 'dev-trading' };
  const body = b64u(Buffer.from(JSON.stringify(g)));
  return `${body}.${b64u(sign(null, Buffer.from(body), key))}`;
}

/** Program side: the grant if its signature, scope and dates are good, else null. Never throws. */
export function verifyGrant(token: unknown, now = Date.now(), publicKeyB64 = DEV_GRANT_PUBLIC_KEY): DevGrant | null {
  try {
    if (typeof token !== 'string' || token.length > 2000) return null;
    const [body, sig, extra] = token.split('.');
    if (!body || !sig || extra !== undefined) return null;
    const key = createPublicKey({ key: Buffer.from(publicKeyB64, 'base64'), format: 'der', type: 'spki' });
    if (!verify(null, Buffer.from(body), key, Buffer.from(sig, 'base64url'))) return null;
    const g = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as DevGrant;
    if (g.v !== 1 || g.scope !== 'dev-trading' || typeof g.sub !== 'string' || !(g.exp > now) || !(g.iat <= now + 300_000)) return null;
    return g;
  } catch { return null; }
}

/** Server side: is this account listed in DEVELOPER_ACCOUNTS (account ids or emails, comma separated)? */
export function isDeveloper(list: string[], account: { id: string; email: string }): boolean {
  const email = account.email.trim().toLowerCase();
  return list.some((x) => x === account.id || (x.includes('@') && x.toLowerCase() === email));
}
