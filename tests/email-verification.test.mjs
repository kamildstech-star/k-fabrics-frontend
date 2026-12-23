import assert from 'node:assert/strict'
import test from 'node:test'
import {
  EMAIL_VERIFICATION_CONTRACT,
  interpretResendResult,
  interpretVerifyResult,
  isEmailUnverified,
  isEmailVerified,
  resendCooldownRemaining,
  verificationRequestFromQuery,
} from '../utils/email-verification.ts'

test('unverified is claimed only when the API says so explicitly', () => {
  assert.equal(isEmailUnverified({ email_verified_at: null }), true)
  assert.equal(isEmailUnverified({ email_verified_at: '2026-12-23T10:00:00Z' }), false)
  assert.equal(isEmailUnverified({ email_verified: false }), true)
  assert.equal(isEmailUnverified({ email_verified: true }), false)
  // Older backend without the field: stay silent, never a false banner.
  assert.equal(isEmailUnverified({}), false)
  assert.equal(isEmailUnverified(null), false)
  assert.equal(isEmailVerified({ email_verified_at: '2026-12-23T10:00:00Z' }), true)
  assert.equal(isEmailVerified({}), false)
})

test('verification link query params parse into a backend request', () => {
  assert.deepEqual(
    verificationRequestFromQuery({ id: '12', hash: 'abc123', expires: '999', signature: 'sig' }),
    { kind: 'signed', id: '12', hash: 'abc123', query: { expires: '999', signature: 'sig' } },
  )
  assert.deepEqual(verificationRequestFromQuery({ token: 'tok' }), { kind: 'token', token: 'tok' })
  assert.deepEqual(verificationRequestFromQuery({}), { kind: 'missing' })
  assert.deepEqual(verificationRequestFromQuery({ id: '../etc', hash: 'x' }), { kind: 'missing' })
  assert.deepEqual(verificationRequestFromQuery(null), { kind: 'missing' })
  assert.equal(EMAIL_VERIFICATION_CONTRACT.verifyPath('12', 'a/b'), '/email/verify/12/a%2Fb')
})

test('verify outcomes map onto UI states tolerantly', () => {
  assert.equal(interpretVerifyResult({ ok: true, body: { message: 'Email verified.' } }), 'verified')
  assert.equal(interpretVerifyResult({ ok: true, body: { already_verified: true } }), 'already-verified')
  assert.equal(interpretVerifyResult({ ok: true, body: { message: 'Email already verified.' } }), 'already-verified')
  assert.equal(interpretVerifyResult({ ok: false, error: { statusCode: 401 } }), 'login-required')
  assert.equal(interpretVerifyResult({ ok: false, error: { statusCode: 403, data: { message: 'Invalid signature.' } } }), 'login-required')
  assert.equal(interpretVerifyResult({ ok: false, error: { statusCode: 410 } }), 'expired-link')
  assert.equal(interpretVerifyResult({ ok: false, error: { statusCode: 422, data: { message: 'This link has expired.' } } }), 'expired-link')
  assert.equal(interpretVerifyResult({ ok: false, error: { statusCode: 404 } }), 'invalid-link')
  assert.equal(interpretVerifyResult({ ok: false, error: { statusCode: 500 } }), 'error')
})

test('resend outcomes and cooldown behave', () => {
  assert.equal(interpretResendResult({ ok: true }), 'sent')
  assert.equal(interpretResendResult({ ok: false, error: { statusCode: 429 } }), 'throttled')
  assert.equal(interpretResendResult({ ok: false, error: { statusCode: 500 } }), 'error')
  assert.equal(resendCooldownRemaining(null, 100_000), 0)
  assert.equal(resendCooldownRemaining(100_000, 100_000), 60)
  assert.equal(resendCooldownRemaining(100_000, 130_000), 30)
  assert.equal(resendCooldownRemaining(100_000, 200_000), 0)
})
