import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkoutFieldErrorsFromApi, orderForm, validateCheckoutCustomer } from '../utils/checkout.ts'
import { clampQuantity, isVerifiedReview } from '../utils/product-page.ts'
import { applyQuotePrices, cartQuoteFingerprint } from '../utils/cart-revalidation.ts'
import { safeRedirectPath } from '../utils/auth-redirect.ts'
import { catalogToggleEnabled, catalogToggleParams, facetList, toggleFacetValue } from '../utils/discovery.ts'

const kurta = { id: 'ready', type: 'product', name: 'Lawn Kurta', productId: 11, variantId: 22, price: 3900, quantity: 1 }
const customer = {
  customer_name: 'Test Customer', customer_phone: '0300 1234567', customer_email: '',
  shipping_address: 'House 1, Street 2', shipping_area_landmark: 'Near main bazaar',
  city: 'Lahore', alternate_phone: '0321 7654321', payment_method: 'cod', notes: '',
}

test('order form sends area/landmark and alternate phone only when filled', () => {
  const form = orderForm({ customer, items: [kurta], quote: { total_amount: 4200 } })
  assert.equal(form.get('shipping_area_landmark'), 'Near main bazaar')
  assert.equal(form.get('alternate_phone'), '0321 7654321')
  const bare = orderForm({
    customer: { ...customer, shipping_area_landmark: '  ', alternate_phone: '' },
    items: [kurta], quote: { total_amount: 4200 },
  })
  assert.equal(bare.get('shipping_area_landmark'), null)
  assert.equal(bare.get('alternate_phone'), null)
})

test('checkout validation reports each problem under its own field', () => {
  assert.deepEqual(validateCheckoutCustomer(customer, { termsAccepted: true }), {})
  const errors = validateCheckoutCustomer(
    { ...customer, customer_name: ' ', customer_phone: '123', customer_email: 'not-an-email', city: '', alternate_phone: 'abc' },
    { termsAccepted: false },
  )
  assert.match(errors.customer_name, /full name/)
  assert.match(errors.customer_phone, /valid mobile/)
  assert.match(errors.customer_email, /valid email/)
  assert.match(errors.city, /delivery city/)
  assert.match(errors.alternate_phone, /valid alternate/)
  const sameNumber = validateCheckoutCustomer(
    { ...customer, alternate_phone: '03001234567' }, { termsAccepted: true })
  assert.match(sameNumber.alternate_phone, /same as your mobile/)
  assert.match(errors.terms, /tick this box/)
  // Optional fields may stay empty; international format is accepted.
  assert.deepEqual(validateCheckoutCustomer(
    { ...customer, customer_phone: '+92 300 1234567', alternate_phone: '', shipping_area_landmark: '' },
    { termsAccepted: true },
  ), {})
})

test('API 422 errors map to fields and unknown keys are not dropped', () => {
  const { fieldErrors, otherMessages } = checkoutFieldErrorsFromApi({
    customer_phone: ['The customer phone field format is invalid.'],
    shipping_area_landmark: 'The shipping area landmark field is too long.',
    items: ['The available stock changed.'],
    checkout: ['generic guard refusal'],
  })
  assert.equal(fieldErrors.customer_phone, 'The customer phone field format is invalid.')
  assert.match(fieldErrors.shipping_area_landmark, /too long/)
  assert.deepEqual(otherMessages, ['The available stock changed.', 'generic guard refusal'])
  assert.deepEqual(checkoutFieldErrorsFromApi(undefined), { fieldErrors: {}, otherMessages: [] })
})

test('quantity is capped by stock and by the checkout line limit', () => {
  assert.equal(clampQuantity(1, 10), 1)
  assert.equal(clampQuantity(5, 3), 3)
  assert.equal(clampQuantity(50, 100), 20)
  assert.equal(clampQuantity(0, 10), 1)
  assert.equal(clampQuantity(Number.NaN, 10), 1)
  assert.equal(clampQuantity(4, undefined), 4)
  assert.equal(clampQuantity(4, 0), 1)
})

test('verified badge needs an explicit true flag from the API', () => {
  assert.equal(isVerifiedReview({ is_verified_purchase: true }), true)
  assert.equal(isVerifiedReview({ verified_purchase: true }), true)
  assert.equal(isVerifiedReview({ is_verified_purchase: false }), false)
  assert.equal(isVerifiedReview({ is_verified_purchase: 1 }), false)
  assert.equal(isVerifiedReview({ reviewer_name: 'Ayesha' }), false)
  assert.equal(isVerifiedReview(null), false)
})

test('drawer revalidation refreshes stale prices from the quote', () => {
  const booking = { id: 'b1', type: 'stitching', name: 'Tailoring', serviceId: 32, price: 500, quantity: 1 }
  const quote = {
    items: [{ product_id: 11, variant_id: 22, quantity: 1, unit_price: '4500.00', total_price: '4500.00' }],
    standalone_stitchings: [{ stitching_service_id: 32, stitching_fee: 500 }],
  }
  const { items, changed } = applyQuotePrices([kurta, booking], quote)
  assert.equal(changed, true)
  assert.equal(items[0].price, 4500)
  assert.equal(items[1], booking)
  const same = applyQuotePrices(items, quote)
  assert.equal(same.changed, false)
  // A short/malformed quote leaves uncovered lines untouched.
  const partial = applyQuotePrices([kurta, booking], { items: [], standalone_stitchings: [] })
  assert.equal(partial.changed, false)
  assert.equal(cartQuoteFingerprint([kurta]), cartQuoteFingerprint([{ ...kurta, price: 1 }]))
  assert.notEqual(cartQuoteFingerprint([kurta]), cartQuoteFingerprint([{ ...kurta, quantity: 2 }]))
})

test('login redirect only honours same-site paths', () => {
  assert.equal(safeRedirectPath('/checkout'), '/checkout')
  assert.equal(safeRedirectPath('/shop?category=daily-pret'), '/shop?category=daily-pret')
  assert.equal(safeRedirectPath('/account?tab=orders'), '/account?tab=orders')
  for (const bad of ['https://evil.example', '//evil.example', '/\\evil', '', null, undefined, 42, '/login', '/register?redirect=/checkout']) {
    assert.equal(safeRedirectPath(bad), '/account', String(bad))
  }
})

test('availability and sale toggles send in_stock=1 / on_sale=1 only when on', () => {
  assert.equal(catalogToggleEnabled('1'), true)
  assert.equal(catalogToggleEnabled('true'), true)
  assert.equal(catalogToggleEnabled('0'), false)
  assert.equal(catalogToggleEnabled(''), false)
  assert.deepEqual(catalogToggleParams({ in_stock: true, on_sale: false }), { in_stock: '1' })
  assert.deepEqual(catalogToggleParams({ in_stock: true, on_sale: true }), { in_stock: '1', on_sale: '1' })
  assert.deepEqual(catalogToggleParams({ in_stock: false, on_sale: false }), {})
})

test('multi-select facets are comma-joined and removable one by one', () => {
  assert.deepEqual(facetList('pret, festive-edit'), ['pret', 'festive-edit'])
  assert.deepEqual(facetList(''), [])
  assert.equal(toggleFacetValue('pret', 'festive-edit', true), 'pret,festive-edit')
  assert.equal(toggleFacetValue('pret,festive-edit', 'pret', false), 'festive-edit')
  assert.equal(toggleFacetValue('m', 'M', true), 'm')
  assert.equal(toggleFacetValue('deep-blue,crimson', 'crimson', false), 'deep-blue')
})
