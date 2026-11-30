import type { CartItem } from '../stores/cart'
import { standardCartItems } from './cart-privacy.ts'

export const checkoutAttemptStorageKey = 'kf_pending_checkout'
const validKey = /^kfa_[a-f0-9]{48}$/
type BagLine = [string, number]
export interface PendingCheckout {
  key: string
  bag: BagLine[]
  retainedBag: BagLine[]
}

const lines = (items: Pick<CartItem, 'id' | 'quantity'>[]): BagLine[] =>
  items.map(({ id, quantity }): BagLine => [id, quantity]).sort(([a], [b]) => a.localeCompare(b))

export function checkoutMarker(key: string, items: CartItem[]): PendingCheckout {
  return { key, bag: lines(items), retainedBag: lines(standardCartItems(items)) }
}

function validLines(value: unknown): value is BagLine[] {
  return Array.isArray(value) && value.length <= 50 && value.every(entry =>
    Array.isArray(entry) && entry.length === 2 && typeof entry[0] === 'string'
    && /^(product|stitching)-[a-zA-Z0-9_-]{1,140}$/.test(entry[0])
    && Number.isSafeInteger(entry[1]) && entry[1] > 0)
}

export function readCheckoutMarker(raw: string | null): PendingCheckout | null {
  try {
    const candidate = raw === null ? null : JSON.parse(raw)
    if (!candidate || typeof candidate.key !== 'string' || !validKey.test(candidate.key)
      || !validLines(candidate.bag) || !validLines(candidate.retainedBag)) return null
    return { key: candidate.key, bag: candidate.bag, retainedBag: candidate.retainedBag }
  } catch {
    return null
  }
}

export function isOriginalCheckoutBag(marker: PendingCheckout, items: CartItem[]) {
  const current = JSON.stringify(lines(items))
  return current === JSON.stringify(marker.bag) || current === JSON.stringify(marker.retainedBag)
}
