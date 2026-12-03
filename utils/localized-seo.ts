export const translatedLandingPaths = ['/shop', '/stitching', '/faq'] as const

export function landingLocale(path: string): 'en' | 'ur' | undefined {
  const clean = path.replace(/\/+$/, '')
  const english = clean.startsWith('/ur/') ? clean.slice(3) : clean
  return translatedLandingPaths.some(entry => entry === english)
    ? (english !== clean ? 'ur' : 'en') : undefined
}

export function localizedLandingPath(path: string, language: 'en' | 'ur' | undefined) {
  const pathname = path.split(/[?#]/, 1)[0] ?? ''
  const locale = landingLocale(pathname)
  if (!locale || !language || locale === language) return path
  return language === 'ur' ? '/ur' + path : path.slice(3)
}
