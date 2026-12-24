/**
 * Where to send the customer after sign-in / registration.
 *
 * Only same-site paths are honoured: absolute URLs, protocol-relative
 * `//host` values, backslash tricks and control characters all fall back
 * to the account page, so a crafted `/login?redirect=…` link can never
 * bounce a freshly signed-in customer off-site. Login/register targets
 * also fall back, to avoid a pointless loop back to the form.
 */
export function safeRedirectPath(value: unknown, fallback = '/account'): string {
  if (typeof value !== 'string') return fallback
  const path = value.trim()
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return fallback
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(path)) return fallback
  const pathname = path.split(/[?#]/)[0]
  if (pathname === '/login' || pathname === '/register') return fallback
  return path
}
