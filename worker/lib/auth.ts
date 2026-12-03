const encoder = new TextEncoder();

/** Compare deux chaînes sans fuite de timing (empreintes SHA-256 de même longueur). */
async function safeEqual(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b)),
  ]);
  const va = new Uint8Array(ha);
  const vb = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < va.length; i++) diff |= va[i]! ^ vb[i]!;
  return diff === 0;
}

/** Vrai si la requête porte `Authorization: Bearer <jeton>` égal au jeton attendu. */
export async function isAuthorized(request: Request, expectedToken: string): Promise<boolean> {
  const header = request.headers.get("Authorization") ?? "";
  const match = /^Bearer (.+)$/.exec(header);
  if (!match) return false;
  return safeEqual(match[1]!, expectedToken);
}
