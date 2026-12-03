import { readStorefrontLanguage, storefrontLanguageCookie, translateStorefront } from '~/utils/storefront-language'

import { landingLocale, localizedLandingPath } from '~/utils/localized-seo'

export default defineNuxtPlugin(() => {
  const preference = useCookie<string | null>(storefrontLanguageCookie, {
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
  })
  const route = useRoute()
  const pathLocale = computed(() => landingLocale(route.path))
  const language = computed(() => pathLocale.value ?? readStorefrontLanguage(preference.value))
  const localizedHref = (path: string) => localizedLandingPath(path, language.value)
  const alternateHref = computed(() => pathLocale.value
    ? localizedLandingPath(route.fullPath, language.value === 'ur' ? 'en' : 'ur') : undefined)
  if (import.meta.client) {
    watch(pathLocale, locale => { if (locale) preference.value = locale }, { immediate: true })
  }
  const isUrdu = computed(() => language.value === 'ur')

  if (import.meta.server) {
    const vary = useResponseHeader('Vary')
    if (!vary.value) vary.value = 'Cookie'
    else if (!String(vary.value).split(',').some(value => ['cookie', '*'].includes(value.trim().toLowerCase()))) {
      vary.value = `${vary.value}, Cookie`
    }
  }

  return {
    provide: {
      storefrontLanguage: {
        language,
        isUrdu,
        localizedHref,
        alternateHref,
        toggle: () => { preference.value = isUrdu.value ? 'en' : 'ur' },
      },
      tr: (english: string, values?: Record<string, string | number>) => translateStorefront(language.value, english, values),
    },
  }
})
