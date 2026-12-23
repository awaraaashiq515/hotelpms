/**
 * Several short tokens (captcha answer, sign-up code, guest and rider portals, KYC scan) are signed
 * with the same key as the login session. A valid signature alone therefore does not prove a login:
 * only a token that names a user AND that user's role is one. Used by the API and by src/proxy.ts.
 */
export function isLoginPayload(p: any): boolean {
  return !!p && typeof p.id === 'string' && p.id !== '' && typeof p.role === 'string' && p.role !== '' && !p.purpose && !p.kind && !p.type;
}
