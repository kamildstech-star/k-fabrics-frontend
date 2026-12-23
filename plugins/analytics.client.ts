import {
  ANALYTICS_CONSENT_COOKIE,
  analyticsConfig,
  analyticsEnabled,
} from '~/utils/analytics'

/**
 * Env-gated GA4 / Meta Pixel scaffold.
 *
 * Loads NOTHING unless a valid ID is configured
 * (NUXT_PUBLIC_GA4_ID / NUXT_PUBLIC_META_PIXEL_ID) AND the visitor granted
 * consent via the `kf_analytics_consent=granted` cookie. There is no
 * consent banner yet, so today this plugin is a no-op even with IDs set —
 * add the banner (and update the privacy policy) before enabling IDs in
 * production. `$analytics.track(event, params)` is always safe to call.
 */
export default defineNuxtPlugin(() => {
  const config = useRuntimeConfig()
  const consent = useCookie<string | null>(ANALYTICS_CONSENT_COOKIE, { path: '/', sameSite: 'lax' })
  const analytics = analyticsConfig({
    ga4Id: config.public.ga4Id,
    metaPixelId: config.public.metaPixelId,
    consentCookie: consent.value,
  })
  const enabled = analyticsEnabled(analytics)

  const track = (event: string, params: Record<string, unknown> = {}) => {
    if (!enabled) return
    const w = window as unknown as {
      gtag?: (...args: unknown[]) => void
      fbq?: (...args: unknown[]) => void
    }
    w.gtag?.('event', event, params)
    w.fbq?.('trackCustom', event, params)
  }

  if (enabled) {
    const w = window as unknown as Record<string, unknown>
    if (analytics.ga4Id) {
      const dataLayer = (w.dataLayer = (w.dataLayer as unknown[]) || [])
      const gtag = (...args: unknown[]) => { dataLayer.push(args) }
      w.gtag = gtag
      gtag('js', new Date())
      gtag('config', analytics.ga4Id, { send_page_view: false })
      const script = document.createElement('script')
      script.async = true
      script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(analytics.ga4Id)}`
      document.head.appendChild(script)
    }
    if (analytics.metaPixelId) {
      const fbq = ((...args: unknown[]) => {
        const queue = (fbq as { queue?: unknown[][] }).queue ??= []
        queue.push(args)
      }) as ((...args: unknown[]) => void) & { queue?: unknown[][]; loaded?: boolean }
      fbq.loaded = true
      w.fbq = fbq
      fbq('init', analytics.metaPixelId)
      const script = document.createElement('script')
      script.async = true
      script.src = 'https://connect.facebook.net/en_US/fbevents.js'
      document.head.appendChild(script)
    }

    const router = useRouter()
    router.afterEach((to) => {
      const w2 = window as unknown as {
        gtag?: (...args: unknown[]) => void
        fbq?: (...args: unknown[]) => void
      }
      w2.gtag?.('event', 'page_view', { page_path: to.fullPath })
      w2.fbq?.('track', 'PageView')
    })
  }

  return { provide: { analytics: { enabled, track } } }
})
