/**
 * Email-verification contract — the ONE place that knows the backend
 * endpoint shapes. The backend (Batch 3) is being built in parallel, so
 * these follow Laravel's conventional routes and MUST be verified against
 * the finished backend contract before launch:
 *
 *   - Register sends a verification email whose signed link lands on the
 *     frontend `/verify-email` page with query params
 *     `id`, `hash`, `expires`, `signature` (Laravel signed URL parts),
 *     or a single `token` param.
 *   - Verify:  GET  {apiBase}/email/verify/{id}/{hash}?expires=…&signature=…
 *              POST {apiBase}/email/verify  { token }
 *     Success: 2xx, optionally `{ message, user }` or `{ verified: true }`.
 *     Already verified may come back as 2xx or 409/422 saying so.
 *   - Resend:  POST {apiBase}/email/verification-notification  (signed-in,
 *     throttled server-side; 429 when too soon).
 *   - User payload carries `email_verified_at` (ISO string or null).
 *     When the field is absent the frontend stays silent — an older
 *     backend must not produce a false "unverified" banner.
 */

export const EMAIL_VERIFICATION_CONTRACT = {
  verifyPath: (id: string, hash: string) =>
    `/email/verify/${encodeURIComponent(id)}/${encodeURIComponent(hash)}`,
  verifyTokenPath: '/email/verify',
  resendPath: '/email/verification-notification',
  /** Client-side resend cooldown; the server throttle is authoritative. */
  resendCooldownSeconds: 60,
} as const

export interface VerifiableUser {
  email_verified_at?: string | null
  email_verified?: boolean | null
}

/** True only when the API explicitly reports an unverified email. */
export function isEmailUnverified(user: VerifiableUser | null | undefined): boolean {
  if (!user) return false
  if (typeof user.email_verified === 'boolean') return !user.email_verified
  return 'email_verified_at' in user && !user.email_verified_at
}

export function isEmailVerified(user: VerifiableUser | null | undefined): boolean {
  if (!user) return false
  if (typeof user.email_verified === 'boolean') return user.email_verified
  return Boolean(user.email_verified_at)
}

export type VerificationRequest =
  | { kind: 'signed', id: string, hash: string, query: Record<string, string> }
  | { kind: 'token', token: string }
  | { kind: 'missing' }

const firstString = (value: unknown): string | undefined => {
  const candidate = Array.isArray(value) ? value[0] : value
  return typeof candidate === 'string' && candidate.trim() ? candidate.trim() : undefined
}

/** Read a verification link's query params without trusting their shape. */
export function verificationRequestFromQuery(
  query: Record<string, unknown> | null | undefined,
): VerificationRequest {
  if (!query) return { kind: 'missing' }
  const id = firstString(query.id ?? query.user_id)
  const hash = firstString(query.hash)
  if (id && hash && /^\d+$/.test(id) && /^[A-Za-z0-9._-]+$/.test(hash)) {
    const forwarded: Record<string, string> = {}
    for (const key of ['expires', 'signature'] as const) {
      const value = firstString(query[key])
      if (value) forwarded[key] = value
    }
    return { kind: 'signed', id, hash, query: forwarded }
  }
  const token = firstString(query.token)
  if (token) return { kind: 'token', token }
  return { kind: 'missing' }
}

export type VerificationState =
  | 'idle'
  | 'verifying'
  | 'verified'
  | 'already-verified'
  | 'invalid-link'
  | 'expired-link'
  | 'login-required'
  | 'error'

interface ErrorLike {
  statusCode?: number
  status?: number
  data?: { message?: string, verified?: boolean, already_verified?: boolean }
  message?: string
}

const ALREADY = /already (been )?verified/i
const EXPIRED = /expired|signature/i

/** Map a verify response/error onto a UI state, tolerating shape drift. */
export function interpretVerifyResult(
  outcome: { ok: true, body?: unknown } | { ok: false, error: unknown },
): VerificationState {
  if (outcome.ok) {
    const body = (outcome.body ?? {}) as { verified?: boolean, already_verified?: boolean, message?: string, user?: VerifiableUser }
    if (body.already_verified || (body.message && ALREADY.test(body.message))) return 'already-verified'
    return 'verified'
  }
  const error = (outcome.error ?? {}) as ErrorLike
  const status = error.statusCode ?? error.status
  const message = error.data?.message ?? error.message ?? ''
  if (error.data?.already_verified || ALREADY.test(message)) return 'already-verified'
  if (status === 401 || status === 403) return 'login-required'
  if (status === 410 || EXPIRED.test(message)) return 'expired-link'
  if (status === 400 || status === 404 || status === 422) return 'invalid-link'
  return 'error'
}

export type ResendState = 'idle' | 'sending' | 'sent' | 'throttled' | 'error'

export function interpretResendResult(
  outcome: { ok: true } | { ok: false, error: unknown },
): ResendState {
  if (outcome.ok) return 'sent'
  const error = (outcome.error ?? {}) as ErrorLike
  const status = error.statusCode ?? error.status
  if (status === 429) return 'throttled'
  return 'error'
}

/** Seconds left in the client resend cooldown (0 = may resend). */
export function resendCooldownRemaining(
  lastSentAtMs: number | null | undefined,
  nowMs: number,
  cooldownSeconds: number = EMAIL_VERIFICATION_CONTRACT.resendCooldownSeconds,
): number {
  if (!lastSentAtMs) return 0
  const remaining = cooldownSeconds - Math.floor((nowMs - lastSentAtMs) / 1000)
  return remaining > 0 ? remaining : 0
}
