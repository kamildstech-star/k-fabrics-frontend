/**
 * Consent-gated analytics (GA4 + Meta Pixel).
 *
 * Nothing loads unless BOTH hold:
 *   1. a valid ID is configured (NUXT_PUBLIC_GA4_ID / NUXT_PUBLIC_META_PIXEL_ID), and
 *   2. the visitor has granted consent (cookie `kf_analytics_consent=granted`).
 *
 * With no ID configured this is a complete no-op: no banner, no script, no
 * tracking cookie. With IDs configured, the consent banner asks on first
 * visit; declining (or never answering) loads nothing. The choice can be
 * changed later from the footer "Cookie settings" link.
 *
 * Privacy contract: events may only carry non-personal catalog/order
 * aggregates (currency, value, item SKUs/ids, prices, quantities, counts,
 * page path without query). Phone, address, name, email, measurements and
 * the private tracking code must NEVER reach analytics. That is enforced
 * here by an allow-list sanitizer — callers cannot smuggle extra fields in,
 * and the tests prove PII-shaped input is dropped.
 */

export const ANALYTICS_CONSENT_COOKIE = 'kf_analytics_consent'
/** Remember the visitor's choice for ~6 months, then ask again. */
export const ANALYTICS_CONSENT_MAX_AGE = 60 * 60 * 24 * 180

export type AnalyticsConsent = 'granted' | 'denied' | null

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

export function readAnalyticsConsent(value: unknown): AnalyticsConsent {
  return value === 'granted' || value === 'denied' ? value : null
}

export function analyticsConfig(input: {
  ga4Id?: unknown
  metaPixelId?: unknown
  consentCookie?: unknown
}): AnalyticsConfig {
  return {
    ga4Id: validGa4Id(input.ga4Id),
    metaPixelId: validMetaPixelId(input.metaPixelId),
    consentGranted: readAnalyticsConsent(input.consentCookie) === 'granted',
  }
}

/** True when at least one valid ID is configured (banner/footer link show). */
export function analyticsConfigured(config: Pick<AnalyticsConfig, 'ga4Id' | 'metaPixelId'>): boolean {
  return Boolean(config.ga4Id || config.metaPixelId)
}

/** Scripts may load only with consent and at least one valid ID. */
export function analyticsEnabled(config: AnalyticsConfig): boolean {
  return config.consentGranted && analyticsConfigured(config)
}

/**
 * Which third-party scripts may be injected for this config + consent.
 * The plugin loads exactly this list, so "no consent ⇒ no script" and
 * "consent ⇒ load" are unit-testable without a browser.
 */
export function analyticsScripts(config: AnalyticsConfig): Array<'ga4' | 'meta'> {
  if (!analyticsEnabled(config)) return []
  const scripts: Array<'ga4' | 'meta'> = []
  if (config.ga4Id) scripts.push('ga4')
  if (config.metaPixelId) scripts.push('meta')
  return scripts
}

/** Banner shows on first visit only when tracking is actually configured. */
export function shouldShowConsentBanner(input: {
  ga4Id?: unknown
  metaPixelId?: unknown
  consentCookie?: unknown
}): boolean {
  const config = analyticsConfig(input)
  return analyticsConfigured(config) && readAnalyticsConsent(input.consentCookie) === null
}

// ---------------------------------------------------------------------------
// Event payloads (allow-listed, PII-free)
// ---------------------------------------------------------------------------

export const ANALYTICS_EVENTS = [
  'view_item',
  'add_to_cart',
  'begin_checkout',
  'purchase',
  'whatsapp_click',
] as const

export type AnalyticsEventName = (typeof ANALYTICS_EVENTS)[number]

export interface AnalyticsItem {
  item_id: string
  price?: number
  quantity?: number
}

export interface AnalyticsEventParams {
  currency?: string
  value?: number
  items?: AnalyticsItem[]
  item_count?: number
  page_path?: string
  link_location?: string
}

const money = (value: unknown): number | undefined => {
  const amount = Number(value)
  return Number.isFinite(amount) && amount >= 0 ? Math.round(amount * 100) / 100 : undefined
}

const count = (value: unknown): number | undefined => {
  const amount = Number(value)
  return Number.isInteger(amount) && amount > 0 && amount <= 1000 ? amount : undefined
}

/** Item ids are catalog identifiers (slug / SKU / numeric id), never free text. */
const itemId = (value: unknown): string | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(trimmed) ? trimmed : undefined
}

/** Page paths only — query strings (which can carry codes) are stripped. */
const pagePath = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined
  const path = value.split(/[?#]/)[0] ?? ''
  return /^\/[A-Za-z0-9\-._~!$&'()*+,;=:@%/]*$/.test(path) ? path.slice(0, 200) : undefined
}

const linkLocation = (value: unknown): string | undefined =>
  typeof value === 'string' && /^[a-z][a-z0-9_]{0,39}$/.test(value) ? value : undefined

function sanitizeItems(value: unknown): AnalyticsItem[] | undefined {
  if (!Array.isArray(value)) return undefined
  const items: AnalyticsItem[] = []
  for (const entry of value.slice(0, 50)) {
    if (!entry || typeof entry !== 'object') continue
    const record = entry as Record<string, unknown>
    const id = itemId(record.item_id ?? record.sku ?? record.slug ?? record.id)
    if (!id) continue
    const item: AnalyticsItem = { item_id: id }
    const price = money(record.price)
    if (price !== undefined) item.price = price
    const quantity = count(record.quantity)
    if (quantity !== undefined) item.quantity = quantity
    items.push(item)
  }
  return items.length ? items : undefined
}

/**
 * Allow-list sanitizer: only the fields below can ever reach GA4/Meta.
 * Anything else a caller passes (phone, address, name, measurements,
 * tracking code, order number, email, …) is dropped here.
 */
export function sanitizeAnalyticsParams(input: unknown): AnalyticsEventParams {
  const params: AnalyticsEventParams = {}
  if (!input || typeof input !== 'object') return params
  const record = input as Record<string, unknown>

  if (typeof record.currency === 'string' && /^[A-Z]{3}$/.test(record.currency)) {
    params.currency = record.currency
  }
  const value = money(record.value)
  if (value !== undefined) params.value = value
  const items = sanitizeItems(record.items)
  if (items) params.items = items
  const itemCount = count(record.item_count)
    ?? (items ? items.reduce((sum, item) => sum + (item.quantity ?? 1), 0) : undefined)
  if (itemCount !== undefined) params.item_count = itemCount
  const path = pagePath(record.page_path)
  if (path) params.page_path = path
  const location = linkLocation(record.link_location)
  if (location) params.link_location = location
  return params
}

export function isAnalyticsEvent(value: unknown): value is AnalyticsEventName {
  return typeof value === 'string' && (ANALYTICS_EVENTS as readonly string[]).includes(value)
}

/** Catalog line → analytics item. Only id/price/quantity survive. */
export function analyticsItem(input: {
  slug?: unknown
  productId?: unknown
  variantId?: unknown
  serviceId?: unknown
  price?: unknown
  quantity?: unknown
}): AnalyticsItem | undefined {
  const id = itemId(input.slug)
    ?? (input.productId != null
      ? `product-${String(input.productId)}${input.variantId != null ? `-${String(input.variantId)}` : ''}`
      : input.serviceId != null ? `stitching-${String(input.serviceId)}` : undefined)
  if (!id || !itemId(id)) return undefined
  const item: AnalyticsItem = { item_id: id }
  const price = money(input.price)
  if (price !== undefined) item.price = price
  const quantity = count(input.quantity)
  if (quantity !== undefined) item.quantity = quantity
  return item
}

/** Meta standard-event name for each of our events. */
export const META_EVENT_NAMES: Record<AnalyticsEventName, string> = {
  view_item: 'ViewContent',
  add_to_cart: 'AddToCart',
  begin_checkout: 'InitiateCheckout',
  purchase: 'Purchase',
  whatsapp_click: 'Contact',
}

/** GA4-shaped params → Meta Pixel params (ids/count/value only). */
export function metaEventParams(params: AnalyticsEventParams): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  if (params.currency) result.currency = params.currency
  if (params.value !== undefined) result.value = params.value
  if (params.items?.length) {
    result.content_ids = params.items.map(item => item.item_id)
    result.content_type = 'product'
    result.contents = params.items.map(item => ({
      id: item.item_id,
      ...(item.quantity !== undefined ? { quantity: item.quantity } : {}),
      ...(item.price !== undefined ? { item_price: item.price } : {}),
    }))
  }
  if (params.item_count !== undefined) result.num_items = params.item_count
  if (params.link_location) result.link_location = params.link_location
  return result
}
