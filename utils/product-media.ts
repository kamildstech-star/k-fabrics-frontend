/**
 * Tolerant product-media handling for the Batch 3 media pipeline.
 *
 * The API historically returned plain URL strings (`primary_image`,
 * `images[].image_url`). The new media API may return richer objects:
 *
 *   {
 *     id, url | image_url, alt_text, shot, is_primary, sort_order,
 *     variant_id, colour | color,
 *     variants: { thumb, card, large }            // pre-sized URLs, or
 *     variants: [{ name | width, url }],          // array form, or
 *     srcset: { "480": url, "960": url } | "url 480w, url 960w",
 *     thumb_url, card_url, large_url              // flat form
 *   }
 *
 * Everything here accepts both shapes and never throws on malformed input,
 * so an old payload and a new payload render through the same components.
 */

export type MediaPurpose = 'thumb' | 'card' | 'large' | 'original'

export interface MediaVariantUrl {
  name: string
  url: string
  /** Pixel width when the API states it (or a conventional default). */
  width?: number
}

export interface ProductMedia {
  id?: number
  /** Original / full-size URL (falls back to the largest variant). */
  url: string
  altText?: string
  shot?: string
  variantId?: number
  colour?: string
  isPrimary: boolean
  sortOrder?: number
  width?: number
  height?: number
  /** Pre-sized renditions supplied by the backend, smallest first. */
  variants: MediaVariantUrl[]
}

export type ProductMediaInput =
  | string
  | null
  | undefined
  | {
      id?: number | string | null
      url?: string | null
      image_url?: string | null
      src?: string | null
      alt_text?: string | null
      alt?: string | null
      shot?: string | null
      variant_id?: number | string | null
      colour?: string | null
      color?: string | null
      is_primary?: boolean | null
      sort_order?: number | string | null
      width?: number | string | null
      height?: number | string | null
      thumb_url?: string | null
      card_url?: string | null
      large_url?: string | null
      variants?: unknown
      srcset?: unknown
      urls?: unknown
      sizes?: unknown
    }

/** Conventional widths used only when the backend names a rendition
 *  (thumb/card/large) without stating its pixel width. */
export const MEDIA_VARIANT_WIDTHS: Record<string, number> = {
  thumb: 240,
  thumbnail: 240,
  small: 480,
  card: 640,
  medium: 960,
  large: 1280,
  xlarge: 1600,
  original: 2000,
}

const PLACEHOLDER = '/images/product-placeholder.svg'
export const productPlaceholder = PLACEHOLDER

function cleanUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.includes('\\')) {
    return trimmed
  }
  try {
    const url = new URL(trimmed)
    if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password) {
      return url.href
    }
  } catch {
    // Never hand an unrecognized URL scheme to the browser.
  }
  return undefined
}

function toNumber(value: unknown): number | undefined {
  const amount = typeof value === 'string' ? Number(value) : value
  return typeof amount === 'number' && Number.isFinite(amount) && amount > 0 ? amount : undefined
}

function variantFromEntry(name: string, entry: unknown): MediaVariantUrl | undefined {
  const key = name.trim().toLowerCase()
  if (!key) return undefined
  if (typeof entry === 'string') {
    const url = cleanUrl(entry)
    if (!url) return undefined
    const numericWidth = /^\d+$/.test(key) ? Number(key) : undefined
    return { name: numericWidth ? `w${numericWidth}` : key, url, width: numericWidth ?? MEDIA_VARIANT_WIDTHS[key] }
  }
  if (entry && typeof entry === 'object') {
    const record = entry as Record<string, unknown>
    const url = cleanUrl(record.url ?? record.image_url ?? record.src)
    if (!url) return undefined
    const width = toNumber(record.width) ?? (/^\d+$/.test(key) ? Number(key) : MEDIA_VARIANT_WIDTHS[key])
    return { name: key, url, width }
  }
  return undefined
}

/** Collect pre-sized renditions from every shape the API might send. */
export function collectMediaVariants(input: Record<string, unknown>): MediaVariantUrl[] {
  const found = new Map<string, MediaVariantUrl>()
  const add = (variant: MediaVariantUrl | undefined) => {
    if (variant && !found.has(variant.url)) found.set(variant.url, variant)
  }

  for (const name of ['thumb', 'card', 'large'] as const) {
    add(variantFromEntry(name, input[`${name}_url`]))
  }

  for (const field of ['variants', 'urls', 'sizes', 'srcset'] as const) {
    const value = input[field]
    if (!value) continue
    if (typeof value === 'string') {
      // A ready-made srcset string: "url 480w, url 960w".
      for (const part of value.split(',')) {
        const [url, descriptor] = part.trim().split(/\s+/)
        const width = descriptor?.endsWith('w') ? Number(descriptor.slice(0, -1)) : undefined
        const clean = cleanUrl(url)
        if (clean) add({ name: width ? `w${width}` : 'srcset', url: clean, width: toNumber(width) })
      }
    } else if (Array.isArray(value)) {
      for (const entry of value) {
        if (!entry || typeof entry !== 'object') continue
        const record = entry as Record<string, unknown>
        const name = typeof record.name === 'string'
          ? record.name
          : typeof record.key === 'string'
            ? record.key
            : toNumber(record.width)
              ? String(toNumber(record.width))
              : ''
        add(variantFromEntry(name, entry))
      }
    } else if (typeof value === 'object') {
      for (const [name, entry] of Object.entries(value as Record<string, unknown>)) {
        add(variantFromEntry(name, entry))
      }
    }
  }

  return [...found.values()].sort((a, b) => (a.width ?? Infinity) - (b.width ?? Infinity))
}

/** Normalize a string URL or a media object; null when there is no usable URL. */
export function normalizeProductMedia(input: ProductMediaInput): ProductMedia | null {
  if (typeof input === 'string' || input == null) {
    const url = cleanUrl(input)
    return url ? { url, isPrimary: false, variants: [] } : null
  }
  const record = input as Record<string, unknown>
  const variants = collectMediaVariants(record)
  const url = cleanUrl(record.url ?? record.image_url ?? record.src)
    ?? variants[variants.length - 1]?.url
  if (!url) return null
  const colour = typeof record.colour === 'string' && record.colour.trim()
    ? record.colour.trim()
    : typeof record.color === 'string' && record.color.trim()
      ? record.color.trim()
      : undefined
  return {
    id: toNumber(record.id),
    url,
    altText: [record.alt_text, record.alt, record.altText]
      .find((value): value is string => typeof value === 'string' && Boolean(value.trim()))
      ?.trim(),
    shot: typeof record.shot === 'string' && record.shot.trim() ? record.shot.trim() : undefined,
    variantId: toNumber(record.variant_id ?? record.variantId),
    colour,
    isPrimary: record.is_primary === true || record.isPrimary === true,
    sortOrder: toNumber(record.sort_order ?? record.sortOrder),
    width: toNumber(record.width),
    height: toNumber(record.height),
    variants,
  }
}

const PURPOSE_ORDER: Record<MediaPurpose, string[]> = {
  thumb: ['thumb', 'thumbnail', 'small', 'card', 'medium', 'large'],
  card: ['card', 'medium', 'small', 'large', 'thumb', 'thumbnail'],
  large: ['large', 'xlarge', 'medium', 'card', 'small', 'thumb'],
  original: [],
}

/** Best URL for a display purpose: backend rendition first, original last. */
export function pickMediaUrl(media: ProductMedia | null | undefined, purpose: MediaPurpose = 'card'): string | undefined {
  if (!media) return undefined
  if (purpose === 'original' || !media.variants.length) return media.url
  for (const name of PURPOSE_ORDER[purpose]) {
    const match = media.variants.find(variant => variant.name === name)
    if (match) return match.url
  }
  // Width-keyed renditions: smallest that covers the purpose, else largest.
  const target = MEDIA_VARIANT_WIDTHS[purpose] ?? 640
  const sized = media.variants.filter(variant => variant.width)
  return (sized.find(variant => (variant.width ?? 0) >= target) ?? sized[sized.length - 1])?.url ?? media.url
}

/** srcset from backend renditions, only when at least two widths are known. */
export function mediaSrcset(media: ProductMedia | null | undefined): string | undefined {
  if (!media) return undefined
  const sized = media.variants.filter(variant => variant.width)
  const unique = [...new Map(sized.map(variant => [variant.width, variant])).values()]
  if (unique.length < 2) return undefined
  return unique.map(variant => `${variant.url} ${variant.width}w`).join(', ')
}

export interface ProductMediaFields {
  primary_image?: ProductMediaInput
  primary_image_alt_text?: string | null
  hover_image?: ProductMediaInput
  hover_image_alt_text?: string | null
  images?: ProductMediaInput[] | null
}

/** Primary media from any product shape (list, detail, wishlist, search). */
export function primaryProductMedia(product: ProductMediaFields | null | undefined): ProductMedia | null {
  if (!product) return null
  const direct = normalizeProductMedia(product.primary_image)
  if (direct) {
    return direct.altText || !product.primary_image_alt_text
      ? direct
      : { ...direct, altText: product.primary_image_alt_text }
  }
  const gallery = normalizeGallery(product.images)
  return gallery.find(image => image.isPrimary) ?? gallery[0] ?? null
}

export function hoverProductMedia(product: ProductMediaFields | null | undefined): ProductMedia | null {
  if (!product) return null
  const direct = normalizeProductMedia(product.hover_image)
  if (direct) {
    return direct.altText || !product.hover_image_alt_text
      ? direct
      : { ...direct, altText: product.hover_image_alt_text }
  }
  const primary = primaryProductMedia(product)
  const gallery = normalizeGallery(product.images)
  return gallery.find(image => image.url !== primary?.url) ?? null
}

export function normalizeGallery(images: ProductMediaInput[] | null | undefined): ProductMedia[] {
  if (!Array.isArray(images)) return []
  return images
    .map(image => normalizeProductMedia(image))
    .filter((image): image is ProductMedia => image !== null)
}

const colourKeyOf = (value?: string | null) => (value ?? '').trim().toLowerCase()

/**
 * Gallery order for the selected variant/colour: that variant's photos
 * first, then same-colour photos, then the rest — stable within each
 * group, and unchanged when the API carries no variant/colour data.
 */
export function orderGalleryForVariant(
  images: readonly ProductMedia[],
  selection: { variantId?: number | null, colour?: string | null } = {},
): ProductMedia[] {
  const colour = colourKeyOf(selection.colour)
  if (!selection.variantId && !colour) return [...images]
  const rank = (image: ProductMedia) => {
    if (selection.variantId && image.variantId === selection.variantId) return 0
    if (colour && colourKeyOf(image.colour) === colour) return 1
    return 2
  }
  if (!images.some(image => rank(image) < 2)) return [...images]
  return images
    .map((image, index) => ({ image, index, rank: rank(image) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(entry => entry.image)
}

/**
 * Parse the env-driven image domain allowlist. Entries may be bare hosts,
 * host:port, or full URLs, comma/space separated; the API base host is
 * always included so Laravel-served photos optimize without extra setup.
 * `*.example.com` wildcard entries are kept for the component check (the
 * @nuxt/image/IPX config itself needs exact hosts — see nuxt.config).
 */
export function parseImageDomains(raw?: string | null, apiBase?: string | null): string[] {
  const domains = new Set<string>()
  const add = (value?: string | null) => {
    if (!value) return
    const trimmed = value.trim().toLowerCase()
    if (!trimmed) return
    try {
      const host = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`).host
      // Reject anything that is not a plausible host[:port] (URL parsing
      // alone happily accepts "host!!"), so a typo cannot widen the list.
      if (/^(\*\.)?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:\d{1,5})?$/.test(host)
        && (host.includes('.') || host.startsWith('localhost'))) {
        domains.add(host)
      }
    } catch {
      // Ignore malformed entries rather than break the whole allowlist.
    }
  }
  for (const entry of (raw ?? '').split(/[\s,]+/)) add(entry)
  add(apiBase)
  return [...domains]
}

/** True when NuxtImg/IPX may optimize this source (relative or allowlisted). */
export function isOptimizableImage(src: string | null | undefined, domains: readonly string[]): boolean {
  const url = cleanUrl(src)
  if (!url || url === PLACEHOLDER) return false
  if (url.startsWith('/')) return true
  let host: string
  try {
    host = new URL(url).host.toLowerCase()
  } catch {
    return false
  }
  return domains.some((domain) => {
    const allowed = domain.trim().toLowerCase()
    if (allowed.startsWith('*.')) {
      const suffix = allowed.slice(1) // ".example.com"
      return host.endsWith(suffix) && host.length > suffix.length
    }
    return host === allowed
  })
}

/** Safe display URL or the placeholder; never an unrecognized scheme. */
export function safeImageUrl(src: string | null | undefined): string {
  return cleanUrl(src) ?? PLACEHOLDER
}

const NUXT_SCREENS: Record<string, number> = {
  xs: 320, sm: 640, md: 768, lg: 1024, xl: 1280, xxl: 1536, '2xl': 1536,
}

/**
 * Convert NuxtImg `sizes` syntax ("50vw md:33vw lg:25vw") to a standard
 * HTML `sizes` attribute, for when backend renditions are served directly
 * through a plain <img srcset> instead of IPX.
 */
export function htmlSizes(sizes?: string | null): string | undefined {
  if (!sizes?.trim()) return undefined
  const conditions: string[] = []
  let fallback: string | undefined
  for (const token of sizes.trim().split(/\s+/)) {
    const match = token.match(/^(?:([a-z0-9]+):)?(\d+(?:\.\d+)?(?:vw|px))$/i)
    if (!match) continue
    const [, screen, value] = match
    if (screen && NUXT_SCREENS[screen.toLowerCase()]) {
      conditions.push(`(min-width: ${NUXT_SCREENS[screen.toLowerCase()]}px) ${value}`)
    } else if (!screen) {
      fallback = value
    }
  }
  // Largest breakpoint first so the browser picks the widest match.
  conditions.sort((a, b) => Number(b.match(/\d+/)?.[0] ?? 0) - Number(a.match(/\d+/)?.[0] ?? 0))
  const parts = [...conditions, fallback ?? '100vw']
  return parts.join(', ')
}
