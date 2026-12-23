import type { AnalyticsConsent, AnalyticsEventName } from '~/utils/analytics'

export interface AnalyticsApi {
  configured: ComputedRef<boolean>
  enabled: ComputedRef<boolean>
  consent: Ref<AnalyticsConsent>
  settingsOpen: Ref<boolean>
  setConsent: (choice: Exclude<AnalyticsConsent, null>) => void
  openSettings: () => void
  track: (event: AnalyticsEventName, params?: Record<string, unknown>) => void
}

/**
 * Safe analytics access from any component/store. The plugin is client-only
 * and env+consent gated, so on the server (or with analytics off) every
 * call here is a harmless no-op.
 */
export function useAnalytics(): AnalyticsApi {
  let analytics: AnalyticsApi | undefined
  try {
    analytics = (useNuxtApp() as { $analytics?: AnalyticsApi }).$analytics
  } catch { /* Outside Nuxt context (e.g. a Pinia action). */ }
  if (!analytics && import.meta.client) {
    analytics = (window as unknown as { __kfAnalytics?: AnalyticsApi }).__kfAnalytics
  }
  if (analytics) return analytics
  return {
    configured: computed(() => false),
    enabled: computed(() => false),
    consent: ref<AnalyticsConsent>(null),
    settingsOpen: ref(false),
    setConsent: () => {},
    openSettings: () => {},
    track: () => {},
  }
}
