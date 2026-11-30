import assert from 'node:assert/strict'
import test from 'node:test'
import { asciiDigits, formatPakistanDeadline } from '../utils/checkout-localization.ts'
import { translateStorefront } from '../utils/storefront-language.ts'

test('Urdu, Arabic-Indic, and mixed OTP digits become ASCII without swallowing other characters', () => {
  assert.equal(asciiDigits('۰١۲3'), '0123')
  assert.equal(asciiDigits('1234'), '1234')
  assert.equal(asciiDigits('۱۲a۴'), '12a4')
  assert.equal(asciiDigits('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩'), '01234567890123456789')
  assert.equal(formatPakistanDeadline('not-a-date'), '')
})

test('known checkout validation messages have Urdu copy, while unknown server copy is preserved', () => {
  for (const key of ['Enter a valid Pakistani mobile number.', 'This coupon is no longer valid for this cart.', 'Not enough stock is available for this option.']) {
    assert.notEqual(translateStorefront('ur', key), key)
  }
  const unknown = 'Arbitrary merchant text'
  assert.equal(translateStorefront('ur', unknown), unknown)
})
