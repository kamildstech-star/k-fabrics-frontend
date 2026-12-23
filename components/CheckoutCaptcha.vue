<script setup lang="ts">
import { captchaConfig, captchaScriptUrl } from '~/utils/bot-check'

/**
 * Env-gated CAPTCHA widget for guest checkout.
 *
 * Renders NOTHING (and loads no third-party script) unless
 * NUXT_PUBLIC_CAPTCHA_SITE_KEY is set at deploy time — so with CAPTCHA
 * off, checkout is exactly as before and real customers see no extra step.
 * Provider: NUXT_PUBLIC_CAPTCHA_PROVIDER = turnstile (default) |
 * hcaptcha | recaptcha. The token is emitted for the `captcha_token`
 * checkout field; the secret key lives only on the backend.
 */
const emit = defineEmits<{ 'update:token': [token: string] }>()
const config = useRuntimeConfig()
const { $storefrontLanguage } = useNuxtApp() as {
  $storefrontLanguage: { isUrdu: ComputedRef<boolean> }
}
const captcha = computed(() => captchaConfig({
  provider: (config.public as Record<string, unknown>).captchaProvider,
  siteKey: (config.public as Record<string, unknown>).captchaSiteKey,
}))

const container = ref<HTMLElement | null>(null)
const loadFailed = ref(false)
let widgetId: string | number | undefined
let disposed = false

type CaptchaApi = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string | number
  reset: (id?: string | number) => void
  remove?: (id?: string | number) => void
}

function providerApi(): CaptchaApi | undefined {
  const w = window as unknown as Record<string, CaptchaApi | undefined>
  return w[captcha.value.provider === 'recaptcha' ? 'grecaptcha' : captcha.value.provider]
}

function loadScript(): Promise<void> {
  const src = captchaScriptUrl(captcha.value.provider, $storefrontLanguage.isUrdu.value ? 'ur' : 'en')
  const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`)
  if (existing) {
    return providerApi() ? Promise.resolve() : new Promise((resolve, reject) => {
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', () => reject(new Error('captcha script failed')), { once: true })
    })
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = src
    script.async = true
    script.defer = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('captcha script failed'))
    document.head.appendChild(script)
  })
}

async function renderWidget() {
  if (!captcha.value.enabled || !container.value) return
  try {
    await loadScript()
    // grecaptcha needs its ready() handshake; the others render directly.
    const api = providerApi() as (CaptchaApi & { ready?: (cb: () => void) => void }) | undefined
    if (!api || disposed || !container.value) throw new Error('captcha unavailable')
    const render = () => {
      if (disposed || !container.value) return
      widgetId = api.render(container.value, {
        sitekey: captcha.value.siteKey,
        callback: (token: string) => emit('update:token', token),
        'expired-callback': () => emit('update:token', ''),
        'error-callback': () => emit('update:token', ''),
        ...(captcha.value.provider === 'turnstile'
          ? { language: $storefrontLanguage.isUrdu.value ? 'ur' : 'en' }
          : {}),
      })
    }
    if (api.ready) api.ready(render)
    else render()
  } catch {
    if (!disposed) loadFailed.value = true
  }
}

onMounted(() => { void renderWidget() })
onBeforeUnmount(() => {
  disposed = true
  try { providerApi()?.remove?.(widgetId) } catch { /* Widget already gone. */ }
})

/** Tokens are single-use: after a failed attempt, get a fresh one. */
function reset() {
  emit('update:token', '')
  try { providerApi()?.reset(widgetId) } catch { /* Widget not ready. */ }
}
defineExpose({ reset, enabled: captcha })
</script>

<template>
  <div v-if="captcha.enabled" class="space-y-2">
    <p class="text-sm font-semibold">{{ $tr("Quick verification") }}</p>
    <div ref="container" />
    <p v-if="loadFailed" role="alert" class="text-sm text-red-800">
      {{ $tr("The verification check could not load. Check your connection and refresh, or message us on WhatsApp and we will place your order for you.") }}
    </p>
  </div>
</template>
