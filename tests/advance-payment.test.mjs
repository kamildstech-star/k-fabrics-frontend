import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import urdu from '../i18n/ur.json' with { type: 'json' }
import {
  ADVANCE_STEPS,
  advancePaymentErrorKey,
  advancePaymentFormData,
  advanceStatusView,
  methodLabel,
  normalizeAdvancePayment,
  paymentSplit,
  validateAdvancePaymentForm,
} from '../utils/advance-payment.ts'

const configured = {
  advance_due: '3000.00',
  balance_due: 7000,
  advance_status: 'advance_pending',
  payment_instructions: {
    advance_percent: 30,
    configured: true,
    methods: [
      { method: 'jazzcash', label: 'JazzCash', account_title: 'K. Fabrics Studio', account_number: '0300-0000000' },
      { method: 'bank', label: 'Bank transfer', account_title: 'K. Fabrics Studio', account_number: 'PK00TEST0000', bank_name: 'Test Bank' },
      { method: 'easypaisa', label: 'Easypaisa', account_title: '', account_number: '' },
      { method: 'card', label: 'Card', account_title: 'X', account_number: '1234' },
    ],
  },
  payment_submission: null,
}

test('normalizes the backend contract and drops unusable methods', () => {
  const info = normalizeAdvancePayment(configured)
  assert.equal(info.advanceDue, 3000)
  assert.equal(info.balanceDue, 7000)
  assert.equal(info.advanceStatus, 'advance_pending')
  assert.equal(info.instructions.configured, true)
  // Empty account numbers and unknown methods never render.
  assert.deepEqual(info.instructions.methods.map(m => m.method), ['jazzcash', 'bank'])
  assert.equal(info.instructions.methods[1].bank_name, 'Test Bank')
  assert.equal(info.submission, null)
})

test('missing or malformed backend fields degrade gracefully', () => {
  for (const raw of [undefined, null, 'junk', 42, {}, { advance_due: 'abc', advance_status: 'weird', payment_instructions: 7, payment_submission: { status: 'nope' } }]) {
    const info = normalizeAdvancePayment(raw)
    assert.equal(info.advanceDue, null)
    assert.equal(info.advanceStatus, null)
    assert.equal(info.instructions, null)
    assert.equal(info.submission, null)
  }
  const unconfigured = normalizeAdvancePayment({
    advance_due: 100,
    payment_instructions: { advance_percent: 30, configured: false, methods: [] },
  })
  assert.equal(unconfigured.instructions.configured, false)
  assert.deepEqual(unconfigured.instructions.methods, [])
  // configured:true without usable methods is still treated as not configured.
  const lying = normalizeAdvancePayment({ payment_instructions: { configured: true, methods: [{ method: 'jazzcash', account_number: '' }] } })
  assert.equal(lying.instructions.configured, false)
  // Legacy plain-string instructions still render.
  const legacy = normalizeAdvancePayment({ payment_instructions: '  Bank: test details  ' })
  assert.equal(legacy.legacyInstructions, 'Bank: test details')
})

test('split display prefers backend amounts and falls back to 30/70', () => {
  assert.deepEqual(
    paymentSplit({ total: 10000, advanceDue: 3000, balanceDue: 7000, requiresDeposit: true }),
    { kind: 'advance', advancePercent: 30, advance: 3000, balance: 7000, total: 10000 },
  )
  const fallback = paymentSplit({ total: 9999, requiresDeposit: true })
  assert.equal(fallback.kind, 'advance')
  assert.equal(fallback.advance, 2999.7)
  assert.equal(Math.round((fallback.advance + fallback.balance) * 100) / 100, 9999)
  assert.deepEqual(
    paymentSplit({ total: 4500 }),
    { kind: 'cod', advancePercent: 30, advance: 0, balance: 4500, total: 4500 },
  )
  assert.equal(paymentSplit({ total: 'x', advanceDue: null }).kind, 'cod')
})

test('every advance status has clear copy, submit gating and refund rules', () => {
  const cases = [
    ['advance_pending', true, /refunded in full/],
    ['payment_submitted', false, /refunded in full/],
    ['advance_verified', false, /refunded in full/],
    ['cutting', false, /no longer refundable/],
    ['dispatched', false, /no longer refundable/],
    ['delivered', false, /no longer refundable/],
  ]
  cases.forEach(([status, canSubmit, refund], index) => {
    const view = advanceStatusView(normalizeAdvancePayment({ advance_due: 3000, balance_due: 7000, advance_status: status }))
    assert.equal(view.canSubmit, canSubmit, status)
    assert.match(view.cancellation, refund, status)
    assert.equal(view.stepIndex, index, status)
    assert.ok(view.title && view.body, status)
  })
  const submitted = advanceStatusView(normalizeAdvancePayment({ advance_status: 'payment_submitted' }))
  assert.match(submitted.body, /7–10 working days/)
  assert.match(submitted.title, /verification pending/)
})

test('rejected submission reopens the form; status derives from submission when missing', () => {
  const rejected = advanceStatusView(normalizeAdvancePayment({
    advance_due: 3000,
    advance_status: 'advance_pending',
    payment_submission: { status: 'rejected', method: 'jazzcash', amount: 3000, transaction_id: 'TXN1', rejection_reason: 'Amount mismatch' },
  }))
  assert.equal(rejected.canSubmit, true)
  assert.match(rejected.title, /could not be verified/)

  const derived = advanceStatusView(normalizeAdvancePayment({
    payment_submission: { status: 'submitted', method: 'bank', amount: 1, transaction_id: 'TXN2' },
  }))
  assert.equal(derived.stepIndex, 1)
  assert.equal(derived.canSubmit, false)
})

const validForm = {
  method: 'jazzcash',
  amount: '3000',
  senderNumber: '0300 1234567',
  transactionId: 'TXN-123456',
  screenshot: { type: 'image/png', size: 200_000 },
}

test('form validation accepts a complete submission', () => {
  assert.deepEqual(validateAdvancePaymentForm(validForm), {})
  assert.deepEqual(validateAdvancePaymentForm({ ...validForm, method: 'bank', senderNumber: '+92 300 1234567', screenshot: { type: 'image/webp', size: 5 * 1024 * 1024 } }), {})
})

test('form validation rejects bad method, amount, sender, transaction and screenshot', () => {
  const errors = validateAdvancePaymentForm({
    method: 'card',
    amount: '0',
    senderNumber: '123',
    transactionId: 'x!',
    screenshot: null,
  })
  assert.deepEqual(Object.keys(errors).sort(), ['amount', 'method', 'screenshot', 'senderNumber', 'transactionId'])

  assert.ok(validateAdvancePaymentForm({ ...validForm, screenshot: { type: 'application/pdf', size: 10 } }).screenshot)
  assert.ok(validateAdvancePaymentForm({ ...validForm, screenshot: { type: 'image/jpeg', size: 5 * 1024 * 1024 + 1 } }).screenshot)
  assert.ok(validateAdvancePaymentForm({ ...validForm, amount: 'abc' }).amount)
  assert.ok(validateAdvancePaymentForm({ ...validForm, senderNumber: '0300-abc' }).senderNumber)
})

test('multipart form carries contract fields plus the tracking token', () => {
  const form = advancePaymentFormData({
    ...validForm,
    screenshot: new Blob(['img'], { type: 'image/png' }),
    trackingToken: 'secret-token',
  })
  assert.equal(form.get('method'), 'jazzcash')
  assert.equal(form.get('amount'), '3000.00')
  assert.equal(form.get('sender_number'), '0300 1234567')
  assert.equal(form.get('transaction_id'), 'TXN-123456')
  assert.equal(form.get('tracking_token'), 'secret-token')
  assert.equal(form.get('screenshot').type, 'image/png')

  const guest = advancePaymentFormData({ ...validForm, screenshot: new Blob(['img']) })
  assert.equal(guest.get('tracking_token'), null)
})

test('submission errors map to translatable copy without leaking API text', () => {
  assert.match(advancePaymentErrorKey({ data: { errors: { transaction_id: ['raw backend text'] } } }), /already have been used/)
  assert.match(advancePaymentErrorKey({ statusCode: 404 }), /could not verify this order/)
  assert.match(advancePaymentErrorKey({ statusCode: 409 }), /no longer needs/)
  assert.match(advancePaymentErrorKey(new Error('boom')), /Could not submit/)
  for (const key of [
    advancePaymentErrorKey({ data: { errors: { transaction_id: ['x'] } } }),
    advancePaymentErrorKey({ data: { errors: { screenshot: ['x'] } } }),
    advancePaymentErrorKey({ statusCode: 404 }),
  ]) assert.ok(Object.hasOwn(urdu, key), key)
})

test('all advance-flow copy keys exist in Urdu', () => {
  const keys = [...ADVANCE_STEPS, methodLabel('jazzcash'), methodLabel('easypaisa'), methodLabel('bank')]
  for (const status of ['advance_pending', 'payment_submitted', 'advance_verified', 'cutting', 'dispatched', 'delivered']) {
    const view = advanceStatusView(normalizeAdvancePayment({ advance_status: status }))
    keys.push(view.title, view.body, view.cancellation)
  }
  const rejected = advanceStatusView(normalizeAdvancePayment({
    advance_status: 'advance_pending',
    payment_submission: { status: 'rejected', method: 'bank', amount: 1, transaction_id: 'T1' },
  }))
  keys.push(rejected.title, rejected.body)
  keys.push(...Object.values(validateAdvancePaymentForm({ method: '', amount: '', senderNumber: '', transactionId: '', screenshot: null })))
  for (const key of keys) assert.ok(Object.hasOwn(urdu, key), `missing Urdu: ${key}`)
})
