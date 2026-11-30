import assert from 'node:assert/strict'
import test from 'node:test'
import { checkoutRecipient, matchesCheckoutRecipient, resolveCheckoutCity } from '../utils/checkout-address.ts'
import { translateStorefront } from '../utils/storefront-language.ts'

const saved = {
  id: 1, label: 'Home', recipient_name: 'Test Recipient', phone: '03001234567',
  address: 'House 1, Sample Road', city: '  Rawalpindi   City ', is_default: true,
}
const verifiedCities = [
  { id: 'rawalpindi-city', label: 'Rawalpindi City' },
  { id: 'lahore', label: 'Lahore' },
]

test('a chosen saved address supplies one complete recipient, not the account contact', () => {
  const recipient = checkoutRecipient(saved, verifiedCities)
  assert.deepEqual(recipient, {
    customer_name: 'Test Recipient', customer_phone: '03001234567',
    shipping_address: 'House 1, Sample Road', city: 'rawalpindi-city',
  })
  assert.equal(matchesCheckoutRecipient(recipient, recipient), true)
  assert.equal(matchesCheckoutRecipient({ ...recipient, customer_phone: '03111111111' }, recipient), false)
  assert.equal(matchesCheckoutRecipient({ ...recipient, customer_name: 'Account Name' }, recipient), false)
  assert.equal(matchesCheckoutRecipient({ ...recipient, shipping_address: 'New address' }, recipient), false)
  assert.equal(matchesCheckoutRecipient({ ...recipient, city: 'lahore' }, recipient), false)
})

test('the entire saved address stays unapplied when its city is not in verified coverage', () => {
  assert.equal(checkoutRecipient({ ...saved, city: 'Quetta' }, verifiedCities), null)
  assert.equal(resolveCheckoutCity('rawalpindi-city', verifiedCities), 'rawalpindi-city')
  assert.equal(checkoutRecipient({ ...saved, city: 'Quetta' }, []).city, 'Quetta')
})

test('saved-address controls and feedback have Urdu text', () => {
  for (const value of [
    'Use a saved address', 'Choose a saved address',
    'Select an address to fill in the recipient and delivery details, or enter them below.',
    'This saved address is outside the current delivery area. Choose another address or enter one below.',
    'Could not load saved addresses. Enter your delivery details below.',
  ]) {
    assert.notEqual(translateStorefront('ur', value), value)
  }
})
