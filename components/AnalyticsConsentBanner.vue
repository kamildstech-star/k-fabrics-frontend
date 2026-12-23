<script setup lang="ts">
/**
 * Analytics consent banner (Urdu + English).
 *
 * Renders only when GA4/Meta IDs are actually configured and the visitor
 * has not chosen yet (or reopened it from the footer "Cookie settings"
 * link). Until Accept is pressed, no analytics script loads and no
 * tracking cookie is set — declining keeps it that way. Layout uses
 * logical properties so it mirrors correctly in Urdu RTL.
 */
const analytics = useAnalytics()
const mounted = ref(false)
onMounted(() => { mounted.value = true })

const visible = computed(() => mounted.value
  && analytics.configured.value
  && (analytics.consent.value === null || analytics.settingsOpen.value))
const reopened = computed(() => analytics.settingsOpen.value && analytics.consent.value !== null)
</script>

<template>
  <section
    v-if="visible"
    role="region"
    :aria-label="$tr('Cookie choices')"
    class="fixed bottom-4 start-4 end-4 sm:end-auto z-50 max-w-md border border-brand-border bg-white p-5 shadow-xl space-y-3"
  >
    <div class="flex items-start justify-between gap-3">
      <h2 class="font-serif text-lg font-bold text-brand-charcoal">
        {{ $tr("Your cookie choices") }}
      </h2>
      <button
        v-if="reopened"
        type="button"
        class="shrink-0 px-2 py-1 text-brand-muted hover:text-brand-charcoal"
        :aria-label="$tr('Close')"
        @click="analytics.settingsOpen.value = false"
      >
        ✕
      </button>
    </div>

    <p class="text-sm text-brand-muted leading-relaxed">
      We use Google Analytics and Meta Pixel cookies only if you accept, to
      understand which suits customers like. We never send your phone,
      address, measurements or tracking code to them.
      <NuxtLink to="/policies/privacy" class="underline underline-offset-2 text-brand-charcoal">
        {{ $tr("Privacy Policy & Terms") }}
      </NuxtLink>
    </p>
    <p dir="rtl" lang="ur" class="text-sm text-brand-muted leading-relaxed text-start">
      ہم Google Analytics اور Meta Pixel کوکیز صرف آپ کی اجازت سے استعمال کرتے ہیں تاکہ سمجھ سکیں کہ کسٹمرز کو کون سے سوٹ پسند آتے ہیں۔ آپ کا فون نمبر، پتہ، ناپ یا ٹریکنگ کوڈ کبھی ان کو نہیں بھیجا جاتا۔
    </p>

    <p v-if="reopened" class="text-xs text-brand-muted" role="status">
      {{ analytics.consent.value === 'granted'
        ? $tr("Analytics cookies are currently on.")
        : $tr("Analytics cookies are currently off.") }}
    </p>

    <div class="flex flex-wrap gap-2 pt-1">
      <button
        type="button"
        class="px-5 py-2.5 bg-brand-charcoal text-white text-sm font-semibold"
        @click="analytics.setConsent('granted')"
      >
        {{ $tr("Accept") }}
      </button>
      <button
        type="button"
        class="px-5 py-2.5 bg-white border border-brand-charcoal text-brand-charcoal text-sm font-semibold"
        @click="analytics.setConsent('denied')"
      >
        {{ $tr("Decline") }}
      </button>
    </div>
  </section>
</template>
