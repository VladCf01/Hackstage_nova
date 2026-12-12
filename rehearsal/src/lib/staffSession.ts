/**
 * Global staff session cookie: "<userId>.<expiresEpochS>.<hmac>" signed with STAFF_SESSION_SECRET (HMAC-SHA256,
 * base64url). Web Crypto only, so the same code runs in proxy.ts and in route handlers.
 */
export const STAFF_COOKIE = "sz_staff";

/**
 * The Global sign-in is on only when STAFF_SESSION_SECRET is set (.env.local / the host's env). Without it the staff
 * pages stay open as before, so a deploy or a teammate's machine that lacks the secret is not locked out.
 */
export const staffAuthEnabled = () => (process.env.STAFF_SESSION_SECRET ?? "").length >= 16;
export const STAFF_TTL_S = 7 * 24 * 3600;

const enc = new TextEncoder();
const b64url = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function key(): Promise<CryptoKey | null> {
  const secret = process.env.STAFF_SESSION_SECRET;
  if (!secret || secret.length < 16) return null;
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function signStaff(userId: number): Promise<string> {
  const k = await key();
  if (!k) throw new Error("STAFF_SESSION_SECRET is not set");
  const body = `${userId}.${Math.floor(Date.now() / 1000) + STAFF_TTL_S}`;
  return `${body}.${b64url(await crypto.subtle.sign("HMAC", k, enc.encode(body)))}`;
}

/** The staff user id from a cookie value, or null when missing, forged or expired. */
export async function verifyStaff(token: string | undefined | null): Promise<number | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [uid, exp, sig] = parts;
  if (!/^\d+$/.test(uid) || !/^\d+$/.test(exp) || Number(exp) < Date.now() / 1000) return null;
  const k = await key();
  if (!k) return null;
  const expect = b64url(await crypto.subtle.sign("HMAC", k, enc.encode(`${uid}.${exp}`)));
  if (expect.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= expect.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0 ? Number(uid) : null;
}
