import assert from 'node:assert/strict'
import test from 'node:test'
import { checkoutMarker, isOriginalCheckoutBag, readCheckoutMarker } from '../utils/pending-checkout.ts'

const key = 'kfa_' + 'c'.repeat(48)
const standard = { id: 'product-1-2-3-4', type: 'product', productId: 1, variantId: 2, name: 'Lawn', price: 900, quantity: 1 }
const tailoring = { id: 'stitching-6-7-8', type: 'stitching', quantity: 1, specialInstructions: 'private instructions', designReferenceImage: 'data:image/private', measurements: { chest: 39 } }

test('checkout marker round trips without contact data, measurements, templates or order credentials', () => {
  const marker = checkoutMarker(key, [standard, tailoring])
  const value = JSON.stringify(marker)
  assert.deepEqual(readCheckoutMarker(value), marker)
  assert.doesNotMatch(value, /phone|address|tracking|private|chest|Lawn/)
  assert.equal(isOriginalCheckoutBag(marker, [standard]), true, 'only the ordinary bag survives a refresh')
  assert.equal(isOriginalCheckoutBag(marker, [{ ...standard, quantity: 2 }]), false, 'preserve a bag changed after the request')
  assert.equal(isOriginalCheckoutBag(marker, [{ ...tailoring, id: 'stitching-9-8-7' }]), false)
})

test('rejects corrupt markers and non-attempt keys', () => {
  assert.equal(readCheckoutMarker('corrupt'), null)
  assert.equal(readCheckoutMarker(JSON.stringify(checkoutMarker('legacy-key', [standard]))), null)
  assert.equal(readCheckoutMarker(JSON.stringify({ key, bag: [['Fake customer raw text', 1]], retainedBag: [] })), null)
})
