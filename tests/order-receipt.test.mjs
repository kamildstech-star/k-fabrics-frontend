import assert from 'node:assert/strict'
import test from 'node:test'
import { receiptDocument, receiptMarkup } from '../utils/order-receipt.ts'

const receipt = {
  order_number: 'KF-2026-FIXTURE',
  created_at: '2026-11-25T21:00:00Z',
  currency: 'PKR',
  lines: [{ description: 'Fixture <Lawn & "Silk">', variant: 'M / Ivory', quantity: 2, amount: '1000.00', custom_fitting_included: true }],
  subtotal: '1000.00',
  shipping_fee: '250.00',
  discount_amount: '0.00',
  total_amount: '1250.00',
  advance_due: '625.00',
  payment_method: 'cod',
  payment_status: 'pending',
  order_status: 'confirmed',
}

test('receipt includes the known itemized totals and keeps notes outside the printable copy', () => {
  const markup = receiptMarkup({ ...receipt, customer_phone: 'fixture private', notes: 'fixture confidential' }, null, 'https://shop.example.test/track-order')
  assert.match(markup, /Fixture &lt;Lawn &amp; &quot;Silk&quot;&gt;/)
  assert.match(markup, /Custom fitting included/)
  assert.match(markup, /PKR\s1,250\.00/)
  assert.match(markup, /advance required at checkout \(included in total\)/i)
  assert.match(markup, /not proof of payment/)
  assert.doesNotMatch(markup, /fixture private|fixture confidential|Private tracking/)
})

test('explicitly saved document puts the private code in text, not in a link or storage', () => {
  const code = 'f'.repeat(64)
  const html = receiptDocument(receiptMarkup(receipt, code, 'https://shop.example.test/track-order'))
  assert.match(html, new RegExp(`class="kf-private-code">${code}</strong>`))
  assert.match(html, /content="default-src 'none'/)
  assert.match(html, /shop\.example\.test\/track-order/)
  assert.doesNotMatch(html, /href=|src=|<script|localStorage|sessionStorage/)
  assert.doesNotMatch(html, new RegExp(`track-order[^<]*${code}`))
})

test('Urdu receipts use RTL and keep private data and amounts unchanged', () => {
  const code = 'f'.repeat(64)
  const html = receiptDocument(receiptMarkup(receipt, code, 'https://shop.example.test/track-order', 'ur'), 'ur')
  assert.match(html, /<html lang="ur-PK" dir="rtl">/)
  assert.match(html, /نجی ٹریکنگ/)
  assert.match(html, /PKR\s1,250\.00/)
  assert.match(html, new RegExp(`class="kf-private-code">${code}</strong>`))
  assert.match(html, /Fixture &lt;Lawn &amp; &quot;Silk&quot;&gt;/)
  assert.doesNotMatch(html, /href=|src=|<script/)
})

test('receipt shows a Pakistan-time COD deadline or a safe expiry reason, never raw staff notes', () => {
  const url = 'https://shop.example.test/track-order'
  const pending = { ...receipt, order_status: 'pending', cod_confirmation_expires_at: '2026-11-25T21:00:00Z' }
  assert.match(receiptMarkup(pending, null, url), /26[- ]Nov[- ]2026.*2:00.*Pakistan time/i)
  assert.match(receiptMarkup(pending, null, url, 'ur'), /پاکستانی وقت/)
  assert.doesNotMatch(receiptMarkup({ ...pending, order_status: 'confirmed' }, null, url), /Pakistan time/)
  const expired = { ...pending, order_status: 'cancelled', cancellation_reason_code: 'cod_confirmation_expired', cancelled_reason: 'Fixture internal note' }
  assert.match(receiptMarkup(expired, null, url), /confirmation was not received in time/)
  assert.doesNotMatch(receiptMarkup(expired, null, url), /internal note|Pakistan time/)
  assert.doesNotMatch(receiptMarkup({ ...expired, cancellation_reason_code: 'order_cancelled' }, null, url), /not received in time/)
})

test('printed receipts separate courier returns and COD remittance from fulfillment', () => {
  const url = 'https://shop.example.test/track-order'
  const delivered = receiptMarkup({ ...receipt, order_status: 'delivered', cod_settlement_pending: true }, null, url)
  assert.match(delivered, /Courier settlement pending/)
  assert.match(delivered, /delivered/)
  const undelivered = { ...receipt, order_status: 'shipped', rto_state: 'inspected', private_inspection_note: 'Fixture private note' }
  assert.match(receiptMarkup(undelivered, null, url), /Undelivered: return inspection complete/)
  assert.match(receiptMarkup(undelivered, null, url), /No cash on delivery due/)
  assert.match(receiptMarkup(undelivered, null, url, 'ur'), /پارسل کی جانچ مکمل ہے/)
  assert.doesNotMatch(receiptMarkup(undelivered, null, url), /Fixture private note/)
})
