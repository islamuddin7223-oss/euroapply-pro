import { scrypt, randomBytes, timingSafeEqual, createHash, createHmac } from 'node:crypto';
const derive = (p: string, s: Buffer) => new Promise<Buffer>((ok, no) =>
  scrypt(p, s, 64, (e, k) => (e ? no(e) : ok(k))));
export const hashPassword = async (p: string) => {
  const s = randomBytes(16);
  return `${s.toString('hex')}:${(await derive(p, s)).toString('hex')}`;
};
export const verifyPassword = async (p: string, stored: string) => {
  const [s, k] = stored.split(':');
  return timingSafeEqual(await derive(p, Buffer.from(s, 'hex')), Buffer.from(k, 'hex'));
};
export const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');
export const sign = (secret: string, ts: string, nonce: string, body: string) =>
  createHmac('sha256', secret).update(`${ts}.${nonce}.${body}`).digest('hex');
export function validSignature(secret: string, ts: string, nonce: string, body: string, sig: string) {
  if (secret.length < 32 || !nonce || !(Math.abs(Date.now() - Number(ts)) < 300_000)) return false;
  const a = Buffer.from(sign(secret, ts, nonce, body)), b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}
