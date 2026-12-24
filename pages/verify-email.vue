<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import {
  isEmailUnverified,
  verificationRequestFromQuery,
  type ResendState,
  type VerificationState,
} from '~/utils/email-verification'

useSeoMeta({ title: 'Verify your email | K. Fabrics Studio', robots: 'noindex, nofollow' })

const route = useRoute()
const auth = useAuthStore()
const { verify, resend } = useEmailVerification()

const state = ref<VerificationState>('idle')
const resendState = ref<ResendState>('idle')

const request = computed(() => verificationRequestFromQuery(route.query))
// Signed Laravel links usually need the signed-in session; send the
// customer to login and straight back to this exact link afterwards.
const loginLocation = computed(() => ({
  path: '/login',
  query: { redirect: route.fullPath },
}))
const canResend = computed(() =>
  auth.isAuthenticated && isEmailUnverified(auth.user)
  && ['invalid-link', 'expired-link', 'error'].includes(state.value))

async function runVerification() {
  if (state.value === 'verifying') return
  state.value = 'verifying'
  await auth.initAuth().catch(() => {})
  state.value = await verify(request.value)
  if (state.value === 'verified' || state.value === 'already-verified') {
    // Refresh the session user so banners clear everywhere.
    await auth.fetchUser().catch(() => {})
  }
}

async function handleResend() {
  if (resendState.value === 'sending') return
  resendState.value = 'sending'
  resendState.value = await resend()
}

onMounted(runVerification)
</script>

<template>
  <div class="bg-brand-white min-h-[80vh] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
    <div class="max-w-md w-full border border-brand-border bg-brand-cream/40 p-8 sm:p-10 shadow-sm text-center">
      <span class="text-[13px] uppercase tracking-[0.3em] text-brand-gold font-semibold block mb-1">
        {{ $tr("K. Fabrics Studio") }}
      </span>
      <h1 class="font-serif text-3xl font-bold text-brand-charcoal mb-4">
        {{ $tr("Verify your email") }}
      </h1>

      <p v-if="state === 'idle' || state === 'verifying'" role="status" class="text-xs text-brand-muted">
        {{ $tr("Confirming your email address…") }}
      </p>

      <template v-else-if="state === 'verified' || state === 'already-verified'">
        <p role="status" class="text-xs text-brand-muted">
          {{ state === 'verified'
            ? $tr("Your email address is verified. Thank you!")
            : $tr("Your email address is already verified.") }}
        </p>
        <NuxtLink
          to="/account"
          class="mt-6 inline-block px-8 py-3.5 bg-brand-charcoal text-white text-[13px] uppercase tracking-luxury font-medium hover:bg-brand-gold transition-colors"
        >
          {{ $tr("Go to my account") }}
        </NuxtLink>
      </template>

      <template v-else-if="state === 'login-required'">
        <p role="status" class="text-xs text-brand-muted">
          {{ $tr("Please sign in first, then open the verification link again.") }}
        </p>
        <NuxtLink
          :to="loginLocation"
          class="mt-6 inline-block px-8 py-3.5 bg-brand-charcoal text-white text-[13px] uppercase tracking-luxury font-medium hover:bg-brand-gold transition-colors"
        >
          {{ $tr("Sign In") }}
        </NuxtLink>
      </template>

      <template v-else>
        <p role="alert" class="text-xs text-brand-muted">
          {{ state === 'expired-link'
            ? $tr("This verification link has expired. Ask for a new one below.")
            : state === 'invalid-link'
              ? $tr("This verification link is not valid. It may have already been used, or the address was copied incompletely.")
              : $tr("We could not verify your email just now. Please try again in a moment.") }}
        </p>
        <div class="mt-6 flex flex-col items-center gap-3">
          <button
            v-if="canResend"
            type="button"
            class="px-8 py-3.5 bg-brand-charcoal text-white text-[13px] uppercase tracking-luxury font-medium hover:bg-brand-gold transition-colors disabled:opacity-50"
            :disabled="resendState === 'sending'"
            @click="handleResend"
          >
            {{ resendState === 'sending' ? $tr("Sending…") : $tr("Resend verification email") }}
          </button>
          <span v-if="resendState === 'sent'" role="status" class="text-xs text-brand-muted">
            {{ $tr("Verification email sent again. Check your inbox and spam folder.") }}
          </span>
          <span v-else-if="resendState === 'throttled'" role="status" class="text-xs text-brand-muted">
            {{ $tr("Please wait a little before asking for another email.") }}
          </span>
          <span v-else-if="resendState === 'error'" role="alert" class="text-xs text-red-700">
            {{ $tr("Could not send the email. Please try again.") }}
          </span>
          <NuxtLink v-if="!auth.isAuthenticated" :to="loginLocation" class="text-xs underline underline-offset-4">
            {{ $tr("Sign in to resend the verification email") }}
          </NuxtLink>
          <button
            v-if="state === 'error'"
            type="button"
            class="text-xs underline underline-offset-4"
            @click="runVerification"
          >
            {{ $tr("Try again") }}
          </button>
        </div>
      </template>
    </div>
  </div>
</template>
