// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2024-11-01',
  devtools: { enabled: false },
  // Keep the existing root-level pages, components and stores on Nuxt 4.
  srcDir: '.',

  css: [
    '@fontsource-variable/playfair-display',
    '@fontsource-variable/plus-jakarta-sans',
    '@fontsource-variable/noto-sans-arabic',
    '~/assets/css/main.css',
  ],

  modules: [
    '@nuxtjs/tailwindcss',
    '@nuxt/image',
    '@pinia/nuxt',
  ],

  runtimeConfig: {
    public: {
      apiBase: 'http://localhost:8000/api/v1',
      siteUrl: 'https://kfabrics.com',
      supportEmail: 'kamalshehzad857766@gmail.com',
      supportWhatsapp: '+92 329 4281571',
      instagramUrl: 'https://www.instagram.com/kfabrics.pk',
      heroImage: '',
    },
  },

  image: {
    domains: [
      'images.unsplash.com',
    ],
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
