/** Locked launch decision: flat Rs. 300 delivery on every order, no free-shipping threshold. */
export const FLAT_SHIPPING_FEE = 300

export function shippingFeeForItemCount(itemCount: number): number {
  return itemCount > 0 ? FLAT_SHIPPING_FEE : 0
}
