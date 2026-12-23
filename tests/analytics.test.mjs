import assert from 'node:assert/strict'
import test from 'node:test'
import {
  analyticsConfig,
  analyticsEnabled,
  validGa4Id,
  validMetaPixelId,
} from '../utils/analytics.ts'

test('analytics stays off without IDs or without consent', () => {
  assert.equal(analyticsEnabled(analyticsConfig({})), false)
  assert.equal(analyticsEnabled(analyticsConfig({ ga4Id: 'G-ABC123XYZ', consentCookie: null })), false)
  assert.equal(analyticsEnabled(analyticsConfig({ consentCookie: 'granted' })), false)
  assert.equal(analyticsEnabled(analyticsConfig({ ga4Id: 'G-ABC123XYZ', consentCookie: 'granted' })), true)
  assert.equal(analyticsEnabled(analyticsConfig({ metaPixelId: '123456789012345', consentCookie: 'granted' })), true)
})

test('only well-formed IDs are accepted', () => {
  assert.equal(validGa4Id('G-ABC123XYZ'), 'G-ABC123XYZ')
  assert.equal(validGa4Id('UA-12345-1'), undefined)
  assert.equal(validGa4Id(''), undefined)
  assert.equal(validGa4Id(undefined), undefined)
  assert.equal(validMetaPixelId('123456789012345'), '123456789012345')
  assert.equal(validMetaPixelId('pixel-123'), undefined)
  assert.equal(validMetaPixelId(''), undefined)
})
