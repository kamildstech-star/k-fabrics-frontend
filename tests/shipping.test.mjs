import assert from 'node:assert/strict'
import test from 'node:test'
import { FLAT_SHIPPING_FEE, shippingFeeForItemCount } from '../utils/shipping.ts'

test('shipping is flat Rs. 300 on every non-empty order with no free threshold', () => {
  assert.equal(FLAT_SHIPPING_FEE, 300)
  assert.equal(shippingFeeForItemCount(0), 0)
  assert.equal(shippingFeeForItemCount(1), 300)
  assert.equal(shippingFeeForItemCount(25), 300)
})
