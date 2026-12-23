import assert from 'node:assert/strict'
import test from 'node:test'
import {
  htmlSizes,
  hoverProductMedia,
  isOptimizableImage,
  mediaSrcset,
  normalizeGallery,
  normalizeProductMedia,
  orderGalleryForVariant,
  parseImageDomains,
  pickMediaUrl,
  primaryProductMedia,
  safeImageUrl,
} from '../utils/product-media.ts'

test('image domains come from env entries plus the API base host', () => {
  assert.deepEqual(
    parseImageDomains('cdn.kfabrics.com, https://media.kfabrics.com/path', 'https://api.kfabrics.com/api/v1'),
    ['cdn.kfabrics.com', 'media.kfabrics.com', 'api.kfabrics.com'],
  )
  assert.deepEqual(parseImageDomains('', 'http://localhost:8000/api/v1'), ['localhost:8000'])
  assert.deepEqual(parseImageDomains('not a host!!, cdn.example.com', null), ['cdn.example.com'])
  assert.deepEqual(parseImageDomains(null, null), [])
})

test('only relative and allowlisted hosts are optimizable', () => {
  const domains = parseImageDomains('cdn.kfabrics.com, *.kfabrics-cdn.com', 'https://api.kfabrics.com/api/v1')
  assert.equal(isOptimizableImage('/images/hero.jpg', domains), true)
  assert.equal(isOptimizableImage('https://api.kfabrics.com/storage/a.jpg', domains), true)
  assert.equal(isOptimizableImage('https://cdn.kfabrics.com/a.jpg', domains), true)
  assert.equal(isOptimizableImage('https://img.kfabrics-cdn.com/a.jpg', domains), true)
  assert.equal(isOptimizableImage('https://evil.example.com/a.jpg', domains), false)
  assert.equal(isOptimizableImage('https://api.kfabrics.com.evil.com/a.jpg', domains), false)
  assert.equal(isOptimizableImage('javascript:alert(1)', domains), false)
  assert.equal(isOptimizableImage(null, domains), false)
  assert.equal(safeImageUrl('data:text/html,x'), '/images/product-placeholder.svg')
})

test('old string shape and new media object shape normalize the same way', () => {
  assert.deepEqual(normalizeProductMedia('https://api.example.com/a.jpg'), {
    url: 'https://api.example.com/a.jpg', isPrimary: false, variants: [],
  })
  const media = normalizeProductMedia({
    id: 7,
    url: 'https://cdn.example.com/full.jpg',
    alt_text: 'Emerald suit front',
    shot: 'front',
    variant_id: 42,
    colour: 'Emerald',
    is_primary: true,
    variants: {
      thumb: 'https://cdn.example.com/thumb.jpg',
      card: 'https://cdn.example.com/card.jpg',
      large: 'https://cdn.example.com/large.jpg',
    },
  })
  assert.equal(media.altText, 'Emerald suit front')
  assert.equal(media.shot, 'front')
  assert.equal(media.variantId, 42)
  assert.equal(media.colour, 'Emerald')
  assert.equal(pickMediaUrl(media, 'thumb'), 'https://cdn.example.com/thumb.jpg')
  assert.equal(pickMediaUrl(media, 'card'), 'https://cdn.example.com/card.jpg')
  assert.equal(pickMediaUrl(media, 'large'), 'https://cdn.example.com/large.jpg')
  assert.equal(pickMediaUrl(media, 'original'), 'https://cdn.example.com/full.jpg')
  assert.equal(
    mediaSrcset(media),
    'https://cdn.example.com/thumb.jpg 240w, https://cdn.example.com/card.jpg 640w, https://cdn.example.com/large.jpg 1280w',
  )
})

test('rendition shapes are tolerant: flat fields, width keys, arrays, srcset strings', () => {
  const flat = normalizeProductMedia({
    image_url: 'https://cdn.example.com/full.jpg',
    thumb_url: 'https://cdn.example.com/t.jpg',
    large_url: 'https://cdn.example.com/l.jpg',
  })
  assert.equal(pickMediaUrl(flat, 'card'), 'https://cdn.example.com/l.jpg')

  const widthKeyed = normalizeProductMedia({
    url: 'https://cdn.example.com/full.jpg',
    srcset: { 480: 'https://cdn.example.com/480.jpg', 960: 'https://cdn.example.com/960.jpg' },
  })
  assert.equal(pickMediaUrl(widthKeyed, 'thumb'), 'https://cdn.example.com/480.jpg')
  assert.equal(pickMediaUrl(widthKeyed, 'large'), 'https://cdn.example.com/960.jpg')
  assert.equal(mediaSrcset(widthKeyed), 'https://cdn.example.com/480.jpg 480w, https://cdn.example.com/960.jpg 960w')

  const arrayForm = normalizeProductMedia({
    url: 'https://cdn.example.com/full.jpg',
    variants: [{ name: 'card', url: 'https://cdn.example.com/c.jpg', width: 600 }],
  })
  assert.equal(pickMediaUrl(arrayForm, 'card'), 'https://cdn.example.com/c.jpg')
  assert.equal(mediaSrcset(arrayForm), undefined)

  const srcsetString = normalizeProductMedia({
    srcset: 'https://cdn.example.com/480.jpg 480w, https://cdn.example.com/960.jpg 960w',
  })
  assert.equal(srcsetString.url, 'https://cdn.example.com/960.jpg')

  assert.equal(normalizeProductMedia(null), null)
  assert.equal(normalizeProductMedia({ url: 'javascript:alert(1)' }), null)
  assert.equal(normalizeProductMedia({}), null)
})

test('primary and hover media fall back across payload shapes', () => {
  const listShape = {
    primary_image: 'https://cdn.example.com/p.jpg',
    primary_image_alt_text: 'Front view',
    hover_image: { url: 'https://cdn.example.com/h.jpg', alt_text: 'Back view' },
  }
  assert.equal(primaryProductMedia(listShape).altText, 'Front view')
  assert.equal(hoverProductMedia(listShape).altText, 'Back view')

  const detailShape = {
    images: [
      { image_url: 'https://cdn.example.com/1.jpg' },
      { url: 'https://cdn.example.com/2.jpg', is_primary: true, alt_text: 'Main' },
    ],
  }
  assert.equal(primaryProductMedia(detailShape).url, 'https://cdn.example.com/2.jpg')
  assert.equal(hoverProductMedia(detailShape).url, 'https://cdn.example.com/1.jpg')
  assert.equal(primaryProductMedia({}), null)
  assert.equal(normalizeGallery([{ image_url: 'https://cdn.example.com/a.jpg' }, null, {}]).length, 1)
})

test('gallery puts the selected variant and colour photos first', () => {
  const gallery = normalizeGallery([
    { url: 'https://cdn.example.com/red-front.jpg', colour: 'Red', variant_id: 1 },
    { url: 'https://cdn.example.com/green-front.jpg', colour: 'Green', variant_id: 2 },
    { url: 'https://cdn.example.com/green-back.jpg', color: 'green' },
    { url: 'https://cdn.example.com/detail.jpg', shot: 'close-up' },
  ])
  const byVariant = orderGalleryForVariant(gallery, { variantId: 2, colour: 'Green' })
  assert.deepEqual(byVariant.map(image => image.url), [
    'https://cdn.example.com/green-front.jpg',
    'https://cdn.example.com/green-back.jpg',
    'https://cdn.example.com/red-front.jpg',
    'https://cdn.example.com/detail.jpg',
  ])
  // No selection or no matching data: original order is preserved.
  assert.deepEqual(orderGalleryForVariant(gallery, {}), gallery)
  assert.deepEqual(orderGalleryForVariant(gallery, { colour: 'Blue' }), gallery)
})

test('Nuxt sizes syntax converts to a standard HTML sizes attribute', () => {
  assert.equal(htmlSizes('50vw md:33vw lg:25vw'),
    '(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw')
  assert.equal(htmlSizes('100vw'), '100vw')
  assert.equal(htmlSizes('48px'), '48px')
  assert.equal(htmlSizes(undefined), undefined)
})
