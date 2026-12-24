// https://nuxt.com/docs/api/configuration/nuxt-config
import { parseImageDomains } from './utils/product-media'

// Image optimization allowlist is env-driven and evaluated at BUILD time
// (@nuxt/image/IPX bakes `image.domains` into the server bundle), so set
// these before `npm run build`, not only at container start:
//   NUXT_PUBLIC_API_BASE        Laravel API base — its host is always allowed,
//                               so Laravel/CDN-served product photos optimize
//                               through NuxtImg instead of shipping full-size.
//   NUXT_PUBLIC_IMAGE_DOMAINS   Extra comma-separated hosts (e.g. a CDN domain
//                               different from the API host). Exact hosts only;
//                               IPX does not understand wildcards.
// (@nuxt/image also merges its own NUXT_IMAGE_DOMAINS env, if set.)
// No @types/node in this project; read env through globalThis for typecheck.
const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {}
const apiBase = env.NUXT_PUBLIC_API_BASE || 'http://localhost:8000/api/v1'
const imageDomains = [...new Set([
  'images.unsplash.com', // demo/editorial imagery until the real catalog lands
  ...parseImageDomains(env.NUXT_PUBLIC_IMAGE_DOMAINS, apiBase),
])]

export default defineNuxtConfig({
  compatibilityDate: '2024-11-01',
  devtools: { enabled: false },
  // Keep the existing root-level pages, components and stores on Nuxt 4.
  srcDir: '.',

  css: [
    '@fontsource-variable/playfair-display',
    '@fontsource-variable/plus-jakarta-sans',
    // The Urdu font is NOT loaded globally: plugins/storefront-language.ts
    // imports it lazily only when Urdu mode is on, so English shoppers on
    // slow connections never download it.
    '~/assets/css/main.css',
  ],

  modules: [
    '@nuxtjs/tailwindcss',
    '@nuxt/image',
    '@pinia/nuxt',
  ],

  runtimeConfig: {
    public: {
      apiBase,
      siteUrl: 'https://kfabrics.com',
      supportEmail: 'kamalshehzad857766@gmail.com',
      supportWhatsapp: '+92 329 4281571',
      instagramUrl: 'https://www.instagram.com/kfabrics.pk',
      heroImage: '',
      // Mirror of the build-time allowlist so ProductImage knows which
      // remote hosts IPX will accept. Keep in sync via the same env vars.
      imageDomains: imageDomains.join(','),
      // Analytics: empty = never loads and no consent banner shows.
      // With IDs set, GA4/Meta load only after visitor consent.
      // See utils/analytics.ts.
      ga4Id: '',
      metaPixelId: '',
      // Guest-checkout CAPTCHA: empty site key = no widget, no script,
      // checkout unchanged. Provider: turnstile | hcaptcha | recaptcha.
      // The matching secret key belongs ONLY in the backend env.
      captchaProvider: 'turnstile',
      captchaSiteKey: '',
    },
  },

  image: {
    domains: imageDomains.filter(domain => !domain.startsWith('*.')),
    quality: 80,
  },

  app: {
    head: {
      title: 'K. Fabrics Studio | Ladies Suits & Custom Fit in Pakistan',
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        {
          name: 'description',
          content: 'Ready-to-wear ladies suits and custom fit from K. Fabrics Studio, Faisalabad. Flat Rs. 300 delivery to selected major cities in Pakistan, cash on delivery available.',
        },
      ],
      link: [
        { rel: 'icon', type: 'image/x-icon', href: '/favicon.ico' },
      ],
    },
  },
})
