export type DescriptionSpan = { text: string; bold?: boolean; italic?: boolean }
export type DescriptionBlock =
  | { type: 'paragraph' | 'heading'; spans: DescriptionSpan[] }
  | { type: 'list'; ordered: boolean; items: DescriptionSpan[][] }

const entities: Record<string, string> = {
  amp: '&', apos: "'", quot: '"', lt: '<', gt: '>', nbsp: ' ',
  ndash: '–', mdash: '—', hellip: '…', bull: '•', middot: '·', times: '×',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', lsqb: '[', rsqb: ']', sol: '/',
  copy: '©', reg: '®', trade: '™', laquo: '«', raquo: '»', shy: '',
}
const hidden = new Set(['script', 'style', 'iframe', 'object', 'template', 'noscript', 'svg', 'math', 'video', 'audio'])
const containers = new Set(['p', 'div', 'article', 'section', 'aside', 'blockquote', 'pre', 'table', 'tr', 'td', 'th', 'hr'])

function decodeEntities(text: string): string {
  return text.replace(/&(#(?:x[0-9a-f]+|[0-9]+)|[a-z][a-z0-9]+);/gi, (source, entity: string) => {
    if (!entity.startsWith('#')) return Object.hasOwn(entities, entity.toLowerCase()) ? entities[entity.toLowerCase()]! : source
    const numeric = entity.slice(1)
    const hex = numeric[0]?.toLowerCase() === 'x'
    const point = Number.parseInt(hex ? numeric.slice(1) : numeric, hex ? 16 : 10)
    return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff)
      ? String.fromCodePoint(point) : '�'
  })
}

function trimSpans(spans: DescriptionSpan[]): DescriptionSpan[] {
  while (spans.length && !spans[0]!.text.trim()) spans.shift()
  while (spans.length && !spans.at(-1)!.text.trim()) spans.pop()
  if (spans[0]) spans[0].text = spans[0].text.trimStart()
  if (spans.at(-1)) spans.at(-1)!.text = spans.at(-1)!.text.trimEnd()
  return spans
}

export function descriptionBlocks(input: unknown): DescriptionBlock[] {
  if (typeof input !== 'string' || !input.trim()) return []
  const blocks: DescriptionBlock[] = []
  const seen = input.replace(/\r\n?/g, '\n')
  const rich = /<\/?(?:p|div|br|ul|ol|li|h[1-6]|strong|b|i|em|span|a|script|style|iframe|object|svg)[\s/>]/i.test(seen)
  if (!rich && !/<\/?[a-z][\w-]*(?:\s[^>]*|\/)?>|<!--/i.test(seen)) {
    return seen.split(/\n[^\S\n]*\n+/).flatMap(text => {
      const plain = decodeEntities(text).trim()
      return plain ? [{ type: 'paragraph', spans: [{ text: plain }] }] : []
    })
  }

  let spans: DescriptionSpan[] = []
  let heading = false
  let bold = 0
  let italic = 0
  let list: Extract<DescriptionBlock, { type: 'list' }> | undefined
  let inItem = false
  const suppressed: string[] = []

  const flush = () => {
    const content = trimSpans(spans)
    if (content.length) {
      if (list && inItem) list.items.push(content)
      else blocks.push({ type: heading ? 'heading' : 'paragraph', spans: content })
    }
    spans = []
  }
  const endList = () => {
    flush()
    if (list?.items.length) blocks.push(list)
    list = undefined
    inItem = false
  }
  const append = (value: string) => {
    if (!value) return
    const current = spans.at(-1)
    if (current && Boolean(current.bold) === Boolean(bold) && Boolean(current.italic) === Boolean(italic)) current.text += value
    else spans.push({ text: value, ...(bold ? { bold: true } : {}), ...(italic ? { italic: true } : {}) })
  }

  // This tokenizer only extracts text, safe structural tokens and emphasis.
  // Never render its raw tokens or attributes as HTML, URLs or image sources.
  const tokens = seen.matchAll(/<!--[\s\S]*?(?:-->|$)|<\/?[a-z][\w:-]*(?:[^>"']|"[^"]*"|'[^']*')*>|[^<]+|</gi)
  for (const match of tokens) {
    const raw = match[0]
    if (raw.startsWith('<!--')) continue
    const tag = /^<(\/?)([a-z][\w:-]*)/i.exec(raw)
    if (!tag) {
      if (suppressed.length) continue
      const text = decodeEntities(raw).replace(/\s+/g, ' ')
      if (spans.length || text.trim()) append(text)
      continue
    }
    const closing = tag[1] === '/'
    const name = tag[2]!.toLowerCase()
    if (hidden.has(name)) {
      if (closing) {
        const last = suppressed.lastIndexOf(name)
        if (last >= 0) suppressed.splice(last)
      } else if (!raw.endsWith('/>')) {
        suppressed.push(name)
      }
      continue
    }
    if (suppressed.length) continue
    if (name === 'strong' || name === 'b') bold = Math.max(0, bold + (closing ? -1 : 1))
    else if (name === 'em' || name === 'i') italic = Math.max(0, italic + (closing ? -1 : 1))
    else if (name === 'br' && !closing) append('\n')
    else if (name === 'ul' || name === 'ol') {
      endList()
      if (!closing) list = { type: 'list', ordered: name === 'ol', items: [] }
    } else if (name === 'li') {
      if (!closing && !list) {
        flush()
        list = { type: 'list', ordered: false, items: [] }
      } else flush()
      inItem = !closing
    } else if (/^h[1-6]$/.test(name)) {
      flush()
      heading = !closing
    } else if (containers.has(name) && (!list || !inItem)) flush()
  }
  endList()
  return blocks
}

export function plainProductDescription(input: unknown): string {
  return descriptionBlocks(input).flatMap(block =>
    (block.type === 'list' ? block.items : [block.spans]).map(spans => spans.map(span => span.text).join('')),
  ).join(' ').replace(/\s+/g, ' ').trim()
}
