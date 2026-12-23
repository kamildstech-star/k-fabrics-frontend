import assert from 'node:assert/strict'
import test from 'node:test'
import {
  botCheckFields,
  captchaConfig,
  captchaFailedCopy,
  captchaScriptUrl,
  checkoutGuardCopy,
  checkoutGuardError,
  validCaptchaSiteKey,
} from '../utils/bot-check.ts'
import { orderForm } from '../utils/checkout.ts'

const customer = {
  customer_name: 'Test Customer', customer_phone: '03000000000', customer_email: '',
  shipping_address: 'Test address', city: 'Lahore', payment_method: 'cod', notes: '',
}
const items = [{ id: 'ready', type: 'product', name: 'Lawn Kurta', slug: 'lawn-kurta', productId: 11, variantId: 22, price: 3900, quantity: 1 }]

test('CAPTCHA is off without a site key and on with a valid one', () => {
  assert.deepEqual(captchaConfig({}), { enabled: false, provider: 'turnstile', siteKey: '' })
  assert.equal(captchaConfig({ siteKey: '' }).enabled, false)
  assert.equal(captchaConfig({ siteKey: '   ' }).enabled, false)
  assert.equal(captchaConfig({ siteKey: 'short' }).enabled, false)
  assert.equal(validCaptchaSiteKey('has spaces in it'), undefined)
  assert.deepEqual(
    captchaConfig({ provider: 'hcaptcha', siteKey: 'site-key-123456' }),
    { enabled: true, provider: 'hcaptcha', siteKey: 'site-key-123456' },
  )
  // Unknown provider falls back to Turnstile rather than breaking checkout.
  assert.equal(captchaConfig({ provider: 'nope', siteKey: 'site-key-123456' }).provider, 'turnstile')
  assert.match(captchaScriptUrl('turnstile'), /challenges\.cloudflare\.com/)
  assert.match(captchaScriptUrl('hcaptcha', 'ur'), /hcaptcha\.com.*hl=ur/)
  assert.match(captchaScriptUrl('recaptcha'), /google\.com\/recaptcha/)
})

test('bot-check fields are always present with stable names', () => {
  assert.deepEqual(botCheckFields({}), { website: '', form_started_at: '', captcha_token: '' })
  assert.deepEqual(
    botCheckFields({ honeypot: 'http://spam.example', formStartedAt: 1766500000, captchaToken: ' token-1 ' }),
    { website: 'http://spam.example', form_started_at: '1766500000', captcha_token: 'token-1' },
  )
  assert.equal(botCheckFields({ formStartedAt: 0 }).form_started_at, '')
  assert.equal(botCheckFields({ formStartedAt: 'soon' }).form_started_at, '')
})

test('checkout payload carries honeypot, timing and captcha token', () => {
  const form = orderForm({
    customer, items, quote: { total_amount: 4200 },
    botCheck: { honeypot: '', formStartedAt: 1766500000, captchaToken: 'token-abc' },
  })
  assert.equal(form.get('website'), '')
  assert.equal(form.get('form_started_at'), '1766500000')
  assert.equal(form.get('captcha_token'), 'token-abc')
})

test('checkout payload is normal when CAPTCHA is off (empty token, human honeypot)', () => {
  const form = orderForm({
    customer, items, quote: { total_amount: 4200 },
    botCheck: { honeypot: '', formStartedAt: 1766500000, captchaToken: '' },
  })
  assert.equal(form.get('website'), '')
  assert.equal(form.get('captcha_token'), '')
  assert.equal(form.get('customer_name'), 'Test Customer')
  assert.equal(form.get('expected_total_amount'), '4200.00')
  // Even a caller that forgets botCheck still sends the three fields.
  const bare = orderForm({ customer, items, quote: { total_amount: 4200 } })
  assert.equal(bare.get('website'), '')
  assert.equal(bare.get('form_started_at'), '')
  assert.equal(bare.get('captcha_token'), '')
})

test('velocity/blocklist refusals map to friendly copy that reveals nothing', () => {
  const guardErrors = [
    { status: 429, data: { message: 'Too Many Attempts.' } },
    { statusCode: 403, data: { code: 'checkout_blocked', message: 'Blocked' } },
    { status: 422, data: { code: 'velocity_limit' } },
    { status: 422, data: { errors: { website: ['The website field is prohibited.'] } } },
    { status: 422, data: { errors: { form_started_at: ['Too fast.'] } } },
  ]
  for (const error of guardErrors) assert.equal(checkoutGuardError(error), 'guard')
  assert.match(checkoutGuardCopy, /WhatsApp/)
  assert.doesNotMatch(checkoutGuardCopy, /block|velocity|bot|spam|honeypot/i)
})

test('backend generic 422 errors.checkout maps to the friendly guard copy', () => {
  // Batch 4 backend contract: honeypot, timing, velocity and blocklist
  // refusals all arrive as one generic 422 with errors.checkout[0]. The
  // checkout page turns 'guard' into checkoutGuardCopy (Urdu translation
  // in i18n/ur.json) plus the WhatsApp button — never the backend reason.
  const rejection = {
    status: 422,
    data: {
      message: 'We could not place this order right now.',
      errors: { checkout: ['We could not place this order right now. Please try again later, or order on WhatsApp.'] },
    },
  }
  assert.equal(checkoutGuardError(rejection), 'guard')
  assert.match(checkoutGuardCopy, /WhatsApp/)
  assert.doesNotMatch(checkoutGuardCopy, /block|velocity|bot|spam|honeypot/i)
  // An empty checkout error list is not a guard refusal.
  assert.equal(checkoutGuardError({ status: 422, data: { errors: { checkout: [] } } }), null)
})

test('captcha failures ask for a redo; ordinary errors are untouched', () => {
  assert.equal(checkoutGuardError({ status: 422, data: { errors: { captcha_token: ['Invalid.'] } } }), 'captcha')
  assert.equal(checkoutGuardError({ status: 422, data: { code: 'captcha_expired' } }), 'captcha')
  assert.match(captchaFailedCopy, /WhatsApp/)
  assert.equal(checkoutGuardError({ status: 422, data: { errors: { customer_phone: ['Invalid.'] } } }), null)
  assert.equal(checkoutGuardError({ status: 500, data: { message: 'Server error' } }), null)
  assert.equal(checkoutGuardError(new Error('offline')), null)
  assert.equal(checkoutGuardError(undefined), null)
})
