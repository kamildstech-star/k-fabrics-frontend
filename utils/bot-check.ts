/**
 * Guest-checkout bot check (frontend half).
 *
 * Three fields ride along with every order submission (POST /orders):
 *   - `website`         honeypot — humans never see or fill it; bots do.
 *   - `form_started_at` unix seconds when the checkout form opened, so the
 *                       backend can spot impossibly fast submissions.
 *   - `captcha_token`   token from the CAPTCHA widget, or '' when CAPTCHA
 *                       is not configured (the normal launch state).
 *
 * CAPTCHA is env-gated: without NUXT_PUBLIC_CAPTCHA_SITE_KEY no widget is
 * rendered, no third-party script loads, and checkout works exactly as
 * before. No site key is ever hardcoded or invented here.
 *
 * When the backend's velocity/blocklist guard refuses an order it returns
 * one generic rejection — HTTP 422 with `errors.checkout[0]` (Batch 4
 * backend contract), whatever check actually fired. `checkoutGuardError`
 * maps that (and the older 429/code/honeypot shapes) to a
 * customer-friendly message that never reveals a block/velocity/bot
 * decision and points the customer at WhatsApp instead.
 */

export const CAPTCHA_PROVIDERS = ['turnstile', 'hcaptcha', 'recaptcha'] as const
export type CaptchaProvider = (typeof CAPTCHA_PROVIDERS)[number]

export interface CaptchaConfig {
  enabled: boolean
  provider: CaptchaProvider
  siteKey: string
}

/** Site keys are opaque provider tokens; reject blanks/whitespace junk. */
export function validCaptchaSiteKey(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return /^[A-Za-z0-9_-]{8,200}$/.test(trimmed) ? trimmed : undefined
}

export function captchaConfig(input: { provider?: unknown; siteKey?: unknown }): CaptchaConfig {
  const provider = typeof input.provider === 'string'
    && (CAPTCHA_PROVIDERS as readonly string[]).includes(input.provider.trim().toLowerCase())
    ? input.provider.trim().toLowerCase() as CaptchaProvider
    : 'turnstile'
  const siteKey = validCaptchaSiteKey(input.siteKey)
  return { enabled: Boolean(siteKey), provider, siteKey: siteKey ?? '' }
}

/** Explicit-render script URL per provider (loaded only on checkout). */
export function captchaScriptUrl(provider: CaptchaProvider, language: 'en' | 'ur' = 'en'): string {
  switch (provider) {
    case 'hcaptcha':
      return `https://js.hcaptcha.com/1/api.js?render=explicit&hl=${language}`
    case 'recaptcha':
      return `https://www.google.com/recaptcha/api.js?render=explicit&hl=${language}`
    default:
      return 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
  }
}

export interface BotCheckFields {
  website: string
  form_started_at: string
  captcha_token: string
}

/**
 * The exact three payload fields. Always present (empty string when there
 * is nothing to send) so the backend contract is stable whether CAPTCHA
 * is configured or not.
 */
export function botCheckFields(input: {
  honeypot?: unknown
  formStartedAt?: unknown
  captchaToken?: unknown
}): BotCheckFields {
  const started = Number(input.formStartedAt)
  return {
    website: typeof input.honeypot === 'string' ? input.honeypot : '',
    form_started_at: Number.isInteger(started) && started > 0 ? String(started) : '',
    captcha_token: typeof input.captchaToken === 'string' ? input.captchaToken.trim() : '',
  }
}

// ---------------------------------------------------------------------------
// Guard-error mapping (velocity / blocklist / honeypot / timing / captcha)
// ---------------------------------------------------------------------------

/** Shown for velocity/blocklist/honeypot/timing refusals. Reveals nothing. */
export const checkoutGuardCopy =
  'We could not place your order online right now. Please wait a little while and try again, or message us on WhatsApp and we will happily place it for you.'

/** Shown when the CAPTCHA itself failed/expired — safe to say so. */
export const captchaFailedCopy =
  'The verification check did not go through. Please complete it again and place your order, or message us on WhatsApp and we will help.'

type ApiFailure = {
  status?: number
  statusCode?: number
  data?: {
    message?: string
    code?: string
    error_code?: string
    errors?: Record<string, string[]>
  }
}

const GUARD_CODES = new Set([
  'checkout_blocked',
  'checkout_guard',
  'velocity_limit',
  'velocity_exceeded',
  'too_many_orders',
  'too_many_attempts',
  'rate_limited',
  'blocked',
  'blocklisted',
  'bot_check_failed',
  'honeypot',
  'form_too_fast',
])

const CAPTCHA_CODES = new Set([
  'captcha_failed',
  'captcha_required',
  'captcha_invalid',
  'captcha_expired',
])

/**
 * Classify a checkout failure:
 *   'captcha' — verification widget problem; ask the customer to redo it.
 *   'guard'   — velocity/blocklist/honeypot/timing refusal; show the
 *               generic friendly copy, never the backend's reason.
 *   null      — ordinary error; existing handling applies.
 */
export function checkoutGuardError(error: unknown): 'captcha' | 'guard' | null {
  const failure = error as ApiFailure | undefined
  const status = failure?.statusCode || failure?.status
  const code = String(failure?.data?.code || failure?.data?.error_code || '').trim().toLowerCase()
  const errors = failure?.data?.errors ?? {}

  if (CAPTCHA_CODES.has(code) || errors.captcha_token?.length) return 'captcha'
  if (GUARD_CODES.has(code)) return 'guard'
  // The backend's generic guard rejection (honeypot, timing, velocity and
  // blocklist all collapse into this one shape): 422 + errors.checkout.
  // Show the friendly copy + WhatsApp button, never the backend's reason.
  if (errors.checkout?.length) return 'guard'
  if (errors.website?.length || errors.form_started_at?.length) return 'guard'
  // A bare 429 on order placement is the velocity guard (or a throttle);
  // either way the friendly "wait / WhatsApp" copy is the right answer.
  if (status === 429) return 'guard'
  return null
}
