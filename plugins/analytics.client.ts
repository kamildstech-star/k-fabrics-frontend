import {
  ANALYTICS_CONSENT_COOKIE,
  ANALYTICS_CONSENT_MAX_AGE,
  META_EVENT_NAMES,
  analyticsConfig,
  analyticsConfigured,
  analyticsScripts,
  isAnalyticsEvent,
  metaEventParams,
  readAnalyticsConsent,
  sanitizeAnalyticsParams,
} from '~/utils/analytics'
import type { AnalyticsConsent } from '~/utils/analytics'

/**
 * Consent-gated GA4 / Meta Pixel.
 *
 * - No valid ID in env ⇒ complete no-op (no banner, no script, no cookie).
 * - IDs set but no consent yet ⇒ banner asks; nothing loads meanwhile.
 * - Accept ⇒ scripts load immediately (no reload needed) and events flow.
 * - Decline / withdraw ⇒ tracking stops and GA/Meta cookies are deleted.
 *
 * Every event passes the allow-list sanitizer in utils/analytics.ts, so
 * phone/address/name/measurements/tracking code can never be sent.
 * `$analytics.track(...)` is always safe to call.
 */
export default defineNuxtPlugin(() => {
  const config = useRuntimeConfig()
  const route = useRoute()
  const consentCookie = useCookie<string | null>(ANALYTICS_CONSENT_COOKIE, {
    path: '/',
    maxAge: ANALYTICS_CONSENT_MAX_AGE,
    sameSite: 'lax',
  })
  const consent = ref<AnalyticsConsent>(readAnalyticsConsent(consentCookie.value))
  const settingsOpen = ref(false)
  const loaded = ref(false)

  const currentConfig = () => analyticsConfig({
    ga4Id: config.public.ga4Id,
    metaPixelId: config.public.metaPixelId,
    consentCookie: consent.value,
  })
  const configured = computed(() => analyticsConfigured(currentConfig()))
  const enabled = computed(() => analyticsScripts(currentConfig()).length > 0)

  type Trackers = {
    gtag?: (...args: unknown[]) => void
    fbq?: ((...args: unknown[]) => void) & { queue?: unknown[][]; loaded?: boolean }
    dataLayer?: unknown[]
    [key: string]: unknown
  }
  const win = () => window as unknown as Trackers

  function loadScripts() {
    if (loaded.value) return
    const scripts = analyticsScripts(currentConfig())
    if (!scripts.length) return
    loaded.value = true
    const analytics = currentConfig()
    const w = win()

    if (scripts.includes('ga4') && analytics.ga4Id) {
      const dataLayer = (w.dataLayer = w.dataLayer || [])
      const gtag = (...args: unknown[]) => { dataLayer.push(args) }
      w.gtag = gtag
      gtag('js', new Date())
      // No automatic page_view: we send page_path only (never query strings,
      // which can carry recovery/tracking codes).
      gtag('config', analytics.ga4Id, { send_page_view: false })
      const script = document.createElement('script')
      script.async = true
      script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(analytics.ga4Id)}`
      document.head.appendChild(script)
    }
    if (scripts.includes('meta') && analytics.metaPixelId) {
      const fbq = ((...args: unknown[]) => {
        const queue = (fbq as { queue?: unknown[][] }).queue ??= []
        queue.push(args)
      }) as NonNullable<Trackers['fbq']>
      fbq.loaded = true
      w.fbq = fbq
      fbq('init', analytics.metaPixelId)
      const script = document.createElement('script')
      script.async = true
      script.src = 'https://connect.facebook.net/en_US/fbevents.js'
      document.head.appendChild(script)
    }
    sendPageView(route.path)
  }

  function sendPageView(path: string) {
    if (!enabled.value) return
    const params = sanitizeAnalyticsParams({ page_path: path })
    win().gtag?.('event', 'page_view', params)
    win().fbq?.('track', 'PageView')
  }

  function clearTrackingCookies() {
    const host = window.location.hostname
    const domains = ['', host, `.${host}`]
    for (const entry of document.cookie.split(';')) {
      const name = entry.split('=')[0]?.trim() ?? ''
      if (!/^(_ga|_gid|_gat|_fbp|_fbc)/.test(name)) continue
      for (const domain of domains) {
        document.cookie = `${name}=; path=/; max-age=0${domain ? `; domain=${domain}` : ''}`
      }
    }
    // GA kill-switch for the already-loaded library, plus Meta consent revoke.
    const analytics = currentConfig()
    if (analytics.ga4Id) win()[`ga-disable-${analytics.ga4Id}`] = true
    win().fbq?.('consent', 'revoke')
  }

  function setConsent(choice: Exclude<AnalyticsConsent, null>) {
    consent.value = choice
    consentCookie.value = choice
    settingsOpen.value = false
    if (choice === 'granted') {
      const analytics = currentConfig()
      if (analytics.ga4Id) delete win()[`ga-disable-${analytics.ga4Id}`]
      win().fbq?.('consent', 'grant')
      loadScripts()
    } else if (loaded.value) {
      clearTrackingCookies()
    }
  }

  const track = (event: string, params: Record<string, unknown> = {}) => {
    if (!enabled.value || !isAnalyticsEvent(event)) return
    const clean = sanitizeAnalyticsParams(params)
    win().gtag?.('event', event, clean)
    win().fbq?.('track', META_EVENT_NAMES[event], metaEventParams(clean))
  }

  // Page views + WhatsApp clicks, only while consent is granted. The
  // WhatsApp listener covers every wa.me link on the site (footer, header,
  // product page, FAQ, payment help) without touching each component; it
  // sends only the page path — never the prefilled message or number.
  const router = useRouter()
  router.afterEach((to) => { sendPageView(to.path) })
  document.addEventListener('click', (event) => {
    if (!enabled.value) return
    const anchor = (event.target as Element | null)?.closest?.('a[href*="wa.me/"]')
    if (!anchor) return
    track('whatsapp_click', {
      page_path: route.path,
      link_location: anchor.getAttribute('data-analytics-location') || 'whatsapp_link',
    })
  }, { capture: true })

  if (enabled.value) loadScripts()

  const api = {
    configured,
    enabled,
    consent,
    settingsOpen,
    setConsent,
    openSettings: () => { settingsOpen.value = true },
    track,
  }
  // Fallback for callers outside Nuxt setup context (e.g. Pinia actions).
  ;(window as unknown as Record<string, unknown>).__kfAnalytics = api
  return { provide: { analytics: api } }
})
