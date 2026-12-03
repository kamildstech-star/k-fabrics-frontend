import assert from 'node:assert/strict'
import test from 'node:test'
import { catalogPrice, chooseSize, quickAddChoice, standardVariants, variantPrice, variantSizes } from '../utils/catalog-merchandising.ts'
import { descriptionBlocks, plainProductDescription } from '../utils/product-description.ts'
import { productSeo } from '../utils/seo.ts'

const sku = (id, size, color, stock, amount, active = true) => ({
  id, size, color, stock_quantity: stock, price_override: amount, is_active: active,
})
const values = [
  sku(9, 'M', 'Red', 0, 2999),
  sku(20, 'M', 'Red', 3, 4200),
  sku(30, 'm', ' red ', 9, 4400),
  sku(11, 'M', 'Blue', 4, 5200),
  sku(15, 'S', 'Blue', 6, 5600),
  sku(16, 'S', 'Silver', 0, 2000),
  sku(21, 'L', 'Silver', 3, 2000, false),
  sku(22, 'Custom', 'Blue', 0, 1100),
]
const product = { base_price: 6000, sale_price: 5000 }

test('shared SKU choice is deterministic and skips a sold-out earlier duplicate', () => {
  const selected = standardVariants(values)
  const red = selected.find(item => item.color === 'Red')
  assert.equal(red.id, 20)
  assert.equal(standardVariants([...values].reverse()).find(item => item.color === 'Red').id, red.id)
  assert.equal(quickAddChoice(values.filter(item => item.color?.trim().toLowerCase() === 'red'), 'M').variant.id, 20)
  assert.equal(quickAddChoice(values, 'S').variant.id, 15)
})

test('multi-color quick add carries the chosen size without guessing another color', () => {
  assert.deepEqual(quickAddChoice(values, 'M'), { variant: undefined, needsColor: true })
  const selected = chooseSize(standardVariants(values), 'm')
  assert.equal(selected.size, 'M')
  assert.deepEqual(selected.choices.map(choice => choice.key).sort(), ['blue', 'red'])
  assert.deepEqual(chooseSize(standardVariants(values), ['S']).choices, [])
  assert.equal(chooseSize(standardVariants(values), 'Custom').size, '')
  assert.deepEqual(variantSizes(standardVariants(values)), ['S', 'M'])
})

test('from price reflects explicitly purchasable options without fictitious sale labels', () => {
  assert.deepEqual(catalogPrice(product, values), { low: 4200, high: 5600, compareAt: undefined })
  assert.deepEqual(catalogPrice(product, [sku(1, 'M', null, 3, null)]), { low: 5000, high: 5000, compareAt: 6000 })
  assert.deepEqual(catalogPrice(product, [sku(1, 'M', null, 3, 5000)]), { low: 5000, high: 5000, compareAt: undefined })
  assert.equal(variantPrice(product, sku(1, 'M', null, 1, 0)), 0)
})

test('legacy plain descriptions preserve text and breaks without inventing markup', () => {
  const legacy = 'Lawn < cotton\r\nDry clean only.\r\n\r\nHand wash cold &amp; air dry.'
  assert.deepEqual(descriptionBlocks(legacy), [
    {type:'paragraph',spans:[{text:'Lawn < cotton\nDry clean only.'}]},
    {type:'paragraph',spans:[{text:'Hand wash cold & air dry.'}]},
  ])
  assert.equal(plainProductDescription(legacy), 'Lawn < cotton Dry clean only. Hand wash cold & air dry.')
})

test('legacy HTML exposes only formatted text and safe structure; metadata stays plain', () => {
  const html = '<h2>Fabric &amp; care</h2><p>Soft <strong>Lawn</strong><br>Hand wash only</p><ol><li>Line dry</li><li><em>Cool iron</em></li></ol>'
    + '<a href="javascript:void(0)" onclick="void(0)">Label</a><img src="unrequested" onerror="void(0)">'
    + '<script>ignore script</script><style>ignore css</style><iframe>ignore iframe</iframe><svg><text>ignore svg</text></svg>'
  assert.deepEqual(descriptionBlocks(html), [
    {type:'heading',spans:[{text:'Fabric & care'}]},
    {type:'paragraph',spans:[{text:'Soft '},{text:'Lawn',bold:true},{text:'\nHand wash only'}]},
    {type:'list',ordered:true,items:[[{text:'Line dry'}],[{text:'Cool iron',italic:true}]]},
    {type:'paragraph',spans:[{text:'Label'}]},
  ])
  const result = productSeo({id:1,slug:'fixture',name:'Fixture',status:'active',base_price:100,description:html,images:[],variants:[]},'https://shop.example.test')
  assert.equal(result.description,'Fabric & care Soft Lawn Hand wash only Line dry Cool iron Label')
  assert.equal(result.schema.description,result.description)
})

test('variant deep links resolve only the available storefront choice, including sold-out sizes', async () => {
  const { variantFromQuery } = await import('../utils/catalog-merchandising.ts')
  const variant = { id: 5, size: 'M', color: 'Ivory', is_active: true, stock_quantity: 0 }
  const duplicate = { ...variant, id: 8, stock_quantity: 2 }
  const custom = { ...variant, id: 9, size: 'Custom' }
  assert.equal(variantFromQuery([variant], '5'), variant)
  assert.equal(variantFromQuery([variant, duplicate], '5'), undefined)
  assert.equal(variantFromQuery([variant, duplicate, custom], '8'), duplicate)
  for (const value of [null, ['8'], '08', '5.5', '9', '9007199254740992']) {
    assert.equal(variantFromQuery([variant, duplicate, custom], value), undefined)
  }
})
