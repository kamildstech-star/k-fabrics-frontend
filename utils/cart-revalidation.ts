import type { CartItem } from '../stores/cart'
import type { CheckoutQuote } from './checkout'

/**
 * Apply authoritative quote prices to bag lines.
 *
 * The bag persists in localStorage, so its prices can go stale while the
 * customer is away. When the drawer opens it asks the checkout quote
 * endpoint (the same numbers checkout will charge, flat Rs. 300 shipping
 * included) and this maps the quoted unit prices back onto the lines:
 * product lines in bag order match `quote.items`, stitching bookings in
 * bag order match `quote.standalone_stitchings` — the same ordering
 * `checkoutCart()` sends. Lines the quote does not cover keep their price.
 */
export function applyQuotePrices(
  items: CartItem[],
  quote: Pick<CheckoutQuote, 'items' | 'standalone_stitchings'>,
): { items: CartItem[], changed: boolean } {
  let productIndex = 0
  let bookingIndex = 0
  let changed = false
  const next = items.map((item) => {
    const quoted = item.type === 'product'
      ? quote.items[productIndex++]?.unit_price
      : quote.standalone_stitchings[bookingIndex++]?.stitching_fee
    const price = Number(quoted)
    if (quoted == null || !Number.isFinite(price) || price < 0 || price === item.price) return item
    changed = true
    return { ...item, price }
  })
  return { items: next, changed }
}

/** Stable fingerprint of what a quote depends on, to avoid re-quoting an unchanged bag. */
export function cartQuoteFingerprint(items: CartItem[]): string {
  return items
    .map(item => [item.type, item.productId ?? '', item.variantId ?? '', item.serviceId ?? '', item.quantity, item.customFitting ? 'custom' : ''].join(':'))
    .join('|')
}
