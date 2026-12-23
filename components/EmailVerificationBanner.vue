<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import { isEmailUnverified, resendCooldownRemaining, type ResendState } from '~/utils/email-verification'

const auth = useAuthStore()
const { resend } = useEmailVerification()

// Only shown when the API explicitly reports an unverified email; an
// older backend without email_verified_at never triggers a false banner.
const show = computed(() => isEmailUnverified(auth.user))

const state = ref<ResendState>('idle')
const lastSentAt = ref<number | null>(null)
const now = ref(Date.now())
let ticker: ReturnType<typeof setInterval> | undefined

const cooldown = computed(() => resendCooldownRemaining(lastSentAt.value, now.value))
const canResend = computed(() => state.value !== 'sending' && cooldown.value === 0)

async function handleResend() {
  if (!canResend.value) return
  state.value = 'sending'
  const result = await resend()
  state.value = result
  if (result === 'sent' || result === 'throttled') {
    lastSentAt.value = Date.now()
    now.value = Date.now()
  }
  if (result === 'sent') {
    // Pick up email_verified_at if the customer verified in another tab.
    void auth.fetchUser().catch(() => {})
  }
}

onMounted(() => {
  ticker = setInterval(() => { now.value = Date.now() }, 1000)
})
onBeforeUnmount(() => clearInterval(ticker))
</script>

<template>
  <div
    v-if="show"
    class="mb-6 border border-brand-gold bg-brand-cream p-4 text-xs text-brand-charcoal"
    role="status"
  >
    <p class="font-semibold">
      {{ $tr("Please verify your email address") }}
    </p>
    <p class="mt-1 text-brand-muted">
      {{ $tr("We sent a verification link to {arg0}. Open it to confirm your account. Check your spam folder if it does not arrive in a few minutes.", { arg0: auth.userEmail }) }}
    </p>
    <div class="mt-3 flex flex-wrap items-center gap-3">
      <button
        type="button"
        class="border border-brand-charcoal px-4 py-2 text-[11px] uppercase tracking-luxury font-medium hover:bg-brand-charcoal hover:text-white transition-colors disabled:opacity-50"
        :disabled="!canResend"
        @click="handleResend"
      >
        <span v-if="state === 'sending'">{{ $tr("Sending…") }}</span>
        <span v-else-if="cooldown > 0">{{ $tr("Resend in {arg0}s", { arg0: cooldown }) }}</span>
        <span v-else>{{ $tr("Resend verification email") }}</span>
      </button>
      <span v-if="state === 'sent'" class="text-brand-muted">{{ $tr("Verification email sent again.") }}</span>
      <span v-else-if="state === 'throttled'" class="text-brand-muted">{{ $tr("Please wait a little before asking for another email.") }}</span>
      <span v-else-if="state === 'error'" role="alert" class="text-red-700">{{ $tr("Could not send the email. Please try again.") }}</span>
    </div>
  </div>
</template>
