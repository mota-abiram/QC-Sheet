// Signed, short-lived OAuth `state`: only this server can make one, and it
// does so only for a verified admin. Format: gbp.<expiry ms>.<HMAC-SHA256>

const TTL_MS = 10 * 60 * 1000;

async function hmac(secret: string, text: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(text)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function signState(secret: string, now = Date.now()): Promise<string> {
  const body = `gbp.${now + TTL_MS}`;
  return `${body}.${await hmac(secret, body)}`;
}

export async function verifyState(secret: string, state: string, now = Date.now()): Promise<boolean> {
  const [kind, expiry, sig, extra] = state.split(".");
  if (kind !== "gbp" || !sig || extra !== undefined || !(Number(expiry) > now)) return false;
  return sig === (await hmac(secret, `${kind}.${expiry}`));
}
