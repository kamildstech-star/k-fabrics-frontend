/**
 * Product-page helpers: quantity capping and the verified-review badge.
 * Kept pure so the rules are unit-tested without mounting the page.
 */

/** Hard per-line cap the checkout API accepts. */
export const maxLineQuantity = 20

/**
 * Clamp a chosen quantity to what can actually be ordered: at least 1,
 * never more than the variant's stock, and never more than the checkout
 * line cap. Unknown stock (no variant chosen yet) caps at the line cap.
 */
export function clampQuantity(quantity: number, stockQuantity?: number | null): number {
  const stock = typeof stockQuantity === 'number' && Number.isFinite(stockQuantity)
    ? Math.floor(stockQuantity)
    : maxLineQuantity
  const cap = Math.max(1, Math.min(maxLineQuantity, stock))
  if (!Number.isFinite(quantity)) return 1
  return Math.min(cap, Math.max(1, Math.floor(quantity)))
}

/**
 * The "Verified Buyer" badge may only appear when the API explicitly
 * flags the review as a verified purchase. Truthy lookalikes (1, "true",
 * a reviewer name, …) do not count, and a missing flag means no badge —
 * the form itself must never overclaim verification.
 */
export function isVerifiedReview(review: Record<string, unknown> | null | undefined): boolean {
  if (!review) return false
  return review.is_verified_purchase === true
    || review.verified_purchase === true
    || review.is_verified === true
}
