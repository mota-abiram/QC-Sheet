const MIN_KEY_LENGTH = 32;

/**
 * True only for `Authorization: Bearer <INTEGRATION_API_KEY>`. A signed-in user's token is not
 * enough here (unlike _shared/sync-auth.ts). Fails closed when the key is unset or short.
 */
export function isAuthorized(authorization: string | null, key: string | undefined): boolean {
  if (!key || key.length < MIN_KEY_LENGTH || !authorization) return false;
  const expected = new TextEncoder().encode(`Bearer ${key}`);
  const actual = new TextEncoder().encode(authorization);
  let difference = expected.length ^ actual.length;
  for (let i = 0; i < expected.length; i++) difference |= expected[i] ^ (actual[i] ?? 0);
  return difference === 0;
}
