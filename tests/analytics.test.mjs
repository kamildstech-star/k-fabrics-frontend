import assert from 'node:assert/strict'
import test from 'node:test'
import {
  analyticsConfig,
  analyticsEnabled,
  analyticsItem,
  analyticsScripts,
  metaEventParams,
  readAnalyticsConsent,
  sanitizeAnalyticsParams,
  shouldShowConsentBanner,
  validGa4Id,
  validMetaPixelId,
} from '../utils/analytics.ts'

const GA4 = 'G-ABC123XYZ'
const PIXEL = '123456789012345'

test('analytics stays off without IDs or without consent', () => {
  assert.equal(analyticsEnabled(analyticsConfig({})), false)
  assert.equal(analyticsEnabled(analyticsConfig({ ga4Id: GA4, consentCookie: null })), false)
  assert.equal(analyticsEnabled(analyticsConfig({ consentCookie: 'granted' })), false)
  assert.equal(analyticsEnabled(analyticsConfig({ ga4Id: GA4, consentCookie: 'granted' })), true)
  assert.equal(analyticsEnabled(analyticsConfig({ metaPixelId: PIXEL, consentCookie: 'granted' })), true)
})

test('only well-formed IDs are accepted', () => {
  assert.equal(validGa4Id(GA4), GA4)
  assert.equal(validGa4Id('UA-12345-1'), undefined)
  assert.equal(validGa4Id(''), undefined)
  assert.equal(validGa4Id(undefined), undefined)
  assert.equal(validMetaPixelId(PIXEL), PIXEL)
  assert.equal(validMetaPixelId('pixel-123'), undefined)
  assert.equal(validMetaPixelId(''), undefined)
})

test('no script loads without consent; scripts load after consent', () => {
  const base = { ga4Id: GA4, metaPixelId: PIXEL }
  assert.deepEqual(analyticsScripts(analyticsConfig({ ...base, consentCookie: null })), [])
  assert.deepEqual(analyticsScripts(analyticsConfig({ ...base, consentCookie: 'denied' })), [])
  assert.deepEqual(analyticsScripts(analyticsConfig({ ...base, consentCookie: 'granted' })), ['ga4', 'meta'])
  assert.deepEqual(analyticsScripts(analyticsConfig({ ga4Id: GA4, consentCookie: 'granted' })), ['ga4'])
  assert.deepEqual(analyticsScripts(analyticsConfig({ metaPixelId: PIXEL, consentCookie: 'granted' })), ['meta'])
  // Consent alone never loads anything when no ID is configured.
  assert.deepEqual(analyticsScripts(analyticsConfig({ consentCookie: 'granted' })), [])
})

test('banner asks once, only when tracking is configured', () => {
  assert.equal(shouldShowConsentBanner({ ga4Id: GA4, consentCookie: null }), true)
  assert.equal(shouldShowConsentBanner({ metaPixelId: PIXEL, consentCookie: undefined }), true)
  assert.equal(shouldShowConsentBanner({ ga4Id: GA4, consentCookie: 'granted' }), false)
  assert.equal(shouldShowConsentBanner({ ga4Id: GA4, consentCookie: 'denied' }), false)
  // No IDs = complete no-op, not even a banner.
  assert.equal(shouldShowConsentBanner({ consentCookie: null }), false)
  assert.equal(readAnalyticsConsent('granted'), 'granted')
  assert.equal(readAnalyticsConsent('denied'), 'denied')
  assert.equal(readAnalyticsConsent('yes'), null)
  assert.equal(readAnalyticsConsent(null), null)
})

test('event payloads can never carry PII, whatever the caller passes', () => {
  const dirty = {
    currency: 'PKR',
    value: 8450,
    items: [{ item_id: 'lawn-kurta', price: 3900, quantity: 2, name: 'Secret Name' }],
    customer_name: 'Secret Name',
    customer_phone: '03000000000',
    phone: '+92 300 0000000',
    shipping_address: 'Secret Street, Faisalabad',
    address: 'Secret Street',
    email: 'secret@example.com',
    measurements: { chest: 37, waist: 32 },
    tracking_token: 'private-tracking-code',
    tracking_code: 'private-tracking-code',
    order_number: 'KF-1001',
    notes: 'call after 6',
  }
  const clean = sanitizeAnalyticsParams(dirty)
  assert.deepEqual(clean, {
    currency: 'PKR',
    value: 8450,
    items: [{ item_id: 'lawn-kurta', price: 3900, quantity: 2 }],
    item_count: 2,
  })
  const serialized = JSON.stringify(clean) + JSON.stringify(metaEventParams(clean))
  assert.doesNotMatch(serialized, /Secret|03000000000|Faisalabad|example\.com|chest|private-tracking|KF-1001|call after/)
})

test('purchase-shaped payload keeps value, currency and SKUs only', () => {
  const clean = sanitizeAnalyticsParams({
    currency: 'PKR',
    value: '12300.50',
    items: [
      { item_id: 'festive-suit', price: 6000, quantity: 2 },
      { item_id: 'stitching-32', price: 300, quantity: 1 },
      { item_id: 'bad id with spaces', price: 1, quantity: 1 },
      'not-an-item',
    ],
    page_path: '/track-order?code=private-tracking-code',
  })
  assert.deepEqual(clean, {
    currency: 'PKR',
    value: 12300.5,
    items: [
      { item_id: 'festive-suit', price: 6000, quantity: 2 },
      { item_id: 'stitching-32', price: 300, quantity: 1 },
    ],
    item_count: 3,
    page_path: '/track-order',
  })
})

test('whatsapp_click carries only page path and link location', () => {
  const clean = sanitizeAnalyticsParams({
    page_path: '/products/lawn-kurta?text=hello',
    link_location: 'floating_button',
    href: 'https://wa.me/923000000000?text=Secret',
    message: 'Secret',
  })
  assert.deepEqual(clean, { page_path: '/products/lawn-kurta', link_location: 'floating_button' })
})

test('analyticsItem picks catalog identifiers, never measurements', () => {
  assert.deepEqual(
    analyticsItem({ slug: 'lawn-kurta', productId: 11, variantId: 22, price: 3900, quantity: 1, measurements: { chest: 37 } }),
    { item_id: 'lawn-kurta', price: 3900, quantity: 1 },
  )
  assert.deepEqual(
    analyticsItem({ productId: 11, variantId: 22, price: 3900, quantity: 2 }),
    { item_id: 'product-11-22', price: 3900, quantity: 2 },
  )
  assert.deepEqual(
    analyticsItem({ serviceId: 32, price: 1500, quantity: 1 }),
    { item_id: 'stitching-32', price: 1500, quantity: 1 },
  )
  assert.equal(analyticsItem({ price: 100 }), undefined)
})
