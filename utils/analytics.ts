/**
 * Env-gated analytics scaffold (GA4 + Meta Pixel).
 *
 * Nothing loads unless BOTH hold:
 *   1. a valid ID is configured (NUXT_PUBLIC_GA4_ID / NUXT_PUBLIC_META_PIXEL_ID), and
 *   2. the visitor has granted consent (cookie `kf_analytics_consent=granted`).
 *
 * There is deliberately no consent banner yet and no ID is hardcoded, so
 * out of the box this is a complete no-op. Before Kamil enables either ID
 * in production, a consent banner must set the cookie (and the privacy
 * policy copy revisited) — see the Batch 3 frontend report.
 */

export const ANALYTICS_CONSENT_COOKIE = 'kf_analytics_consent'

export interface AnalyticsConfig {
  ga4Id?: string
  metaPixelId?: string
  consentGranted: boolean
}

/** GA4 measurement IDs look like G-XXXXXXXXXX. */
export function validGa4Id(value: unknown): string | undefined {
  return typeof value === 'string' && /^G-[A-Z0-9]{4,}$/i.test(value.trim())
    ? value.trim().toUpperCase()
    : undefined
}

/** Meta Pixel IDs are numeric (15–16 digits today; accept 5+ to be safe). */
export function validMetaPixelId(value: unknown): string | undefined {
  return typeof value === 'string' && /^\d{5,}$/.test(value.trim()) ? value.trim() : undefined
}

export function analyticsConfig(input: {
  ga4Id?: unknown
  metaPixelId?: unknown
  consentCookie?: unknown
}): AnalyticsConfig {
  return {
    ga4Id: validGa4Id(input.ga4Id),
    metaPixelId: validMetaPixelId(input.metaPixelId),
    consentGranted: input.consentCookie === 'granted',
  }
}

/** Scripts may load only with consent and at least one valid ID. */
export function analyticsEnabled(config: AnalyticsConfig): boolean {
  return config.consentGranted && Boolean(config.ga4Id || config.metaPixelId)
}
