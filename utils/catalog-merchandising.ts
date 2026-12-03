export interface ProductVariant {
  id: number
  sku?: string | null
  size: string
  color?: string | null
  color_hex?: string | null
  price_override?: number | null
  stock_quantity: number
  is_active: boolean
}

type Prices = { base_price: number; sale_price?: number | null }
type Choice = { key: string; color: string; hex?: string }
const sizes = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL']

export const sizeKey = (value: string) => value.trim().toUpperCase()
export const colorKey = (value?: string | null) => (value ?? '').trim().toLowerCase()
export const isCustomVariant = (variant: ProductVariant) => sizeKey(variant.size) === 'CUSTOM'

const selling = (variant: ProductVariant) => Number(variant.stock_quantity) > 0
const legacyPriority = (left: ProductVariant, right: ProductVariant) =>
  Number(selling(right)) - Number(selling(left)) || left.id - right.id

/** Old imports may have identical size/color rows. Use the same stocked SKU,
 * or the same sold-out SKU for restock, regardless of API response order. */
export function standardVariants(variants: readonly ProductVariant[] = []): ProductVariant[] {
  const choices = new Map<string, ProductVariant>()
  for (const variant of variants) {
    if (!variant?.is_active || !variant.size?.trim() || isCustomVariant(variant)) continue
    const key = JSON.stringify([sizeKey(variant.size), colorKey(variant.color)])
    const previous = choices.get(key)
    if (!previous || legacyPriority(variant, previous) < 0) choices.set(key, variant)
  }
  return [...choices.values()].sort(legacyPriority)
}

/** Only published, selectable ready-to-wear variants may be preselected. */
export function variantFromQuery(variants: readonly ProductVariant[], value: unknown) {
  if (typeof value !== 'string' || !/^[1-9][0-9]{0,15}$/.test(value)) return
  const id = Number(value)
  if (!Number.isSafeInteger(id)) return
  return standardVariants(variants).find(variant => variant.id === id)
}

export function variantSizes(variants: readonly ProductVariant[]) {
  const unique = [...new Set(variants.map(variant => sizeKey(variant.size)))]
  const rank = (size: string) => sizes.includes(size) ? sizes.indexOf(size) : sizes.length
  return unique.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'en', { numeric: true }))
}

export function variantColors(variants: readonly ProductVariant[]): Choice[] {
  const colors = new Map<string, Choice>()
  for (const variant of variants) {
    const key = colorKey(variant.color)
    if (!colors.has(key)) colors.set(key, { key, color: variant.color?.trim() || '', hex: variant.color_hex || undefined })
  }
  return [...colors.values()]
}

export function chooseSize(variants: readonly ProductVariant[], requestedSize: unknown) {
  const size = typeof requestedSize === 'string' && requestedSize.length <= 20 ? sizeKey(requestedSize) : ''
  const matched = size ? variants.filter(variant => sizeKey(variant.size) === size) : []
  const stocked = matched.filter(selling)
  const choices = variantColors(stocked.length ? stocked : matched)
  return { size: matched.length ? size : '', choices }
}

export function quickAddChoice(variants: readonly ProductVariant[], size: string) {
  const candidates = standardVariants(variants).filter(variant => selling(variant) && sizeKey(variant.size) === sizeKey(size))
  return { variant: candidates.length === 1 ? candidates[0] : undefined, needsColor: candidates.length > 1 }
}

export function variantPrice(product: Prices, variant?: Pick<ProductVariant, 'price_override'> | null) {
  return Number(variant?.price_override ?? product.sale_price ?? product.base_price)
}

export function catalogPrice(product: Prices, choices: readonly ProductVariant[] = []) {
  const options = standardVariants(choices)
  const stocked = options.filter(selling)
  // Still show the catalog price for a temporarily unavailable product, with no
  // sale claim derived from unbuyable options when some other options are in stock.
  const visible = stocked.length ? stocked : options
  const values = visible.length ? visible.map(variant => variantPrice(product, variant)) : [variantPrice(product)]
  const low = Math.min(...values)
  const high = Math.max(...values)
  const original = Number(product.base_price)
  const sale = product.sale_price == null ? undefined : Number(product.sale_price)
  const compareAt = low === high && sale === low && original > low
    && (!visible.length || visible.every(variant => variant.price_override == null)) ? original : undefined
  return { low, high, compareAt }
}
