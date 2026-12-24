<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'
import { safeRedirectPath } from '~/utils/auth-redirect'

const auth = useAuthStore()
const router = useRouter()
const route = useRoute()

useSeoMeta({ title: 'Sign in | K. Fabrics', robots: 'noindex, nofollow' })

const form = reactive({
  email: '',
  password: '',
})

const errorMsg = ref('')
const isSubmitting = ref(false)

const handleLogin = async () => {
  if (!form.email || !form.password) {
    errorMsg.value = 'Please provide both your email and password.'
    return
  }

  errorMsg.value = ''
  isSubmitting.value = true

  try {
    await auth.login({
      email: form.email.trim(),
      password: form.password,
    })

    // Back to the page the customer intended (checkout, product, account…)
    await router.push(safeRedirectPath(route.query.redirect))
  } catch (err: any) {
    errorMsg.value = err.message || 'Login failed. Please check your credentials.'
  } finally {
    isSubmitting.value = false
  }
}

</script>

<template>
  <div class="bg-brand-white min-h-[80vh] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
    <div class="max-w-md w-full border border-brand-border bg-brand-cream/40 p-8 sm:p-10 shadow-sm">
      <!-- Header -->
      <div class="text-center mb-8">
        <span class="text-[13px] uppercase tracking-[0.3em] text-brand-gold font-semibold block mb-1">
          {{ $tr("Atelier Member Portal") }}
        </span>
        <h1 class="font-serif text-3xl font-bold text-brand-charcoal">
          {{ $tr("Sign In") }}
        </h1>
        <p class="text-sm text-brand-muted mt-2">
          {{ $tr("Access your saved measurements, track order progress, and reorder bespoke pieces.") }}
        </p>
      </div>

      <!-- Error Alert -->
      <div v-if="errorMsg" role="alert" class="mb-6 p-3 bg-red-50 border border-red-200 text-red-800 text-sm font-medium">
        {{ $tr(errorMsg) }}
      </div>

      <!-- Login Form -->
      <form class="space-y-5" @submit.prevent="handleLogin">
        <div>
          <label for="login-email" class="text-[13px] uppercase tracking-luxury text-brand-charcoal font-semibold block mb-1.5">
            {{ $tr("Email Address *") }}
          </label>
          <input dir="ltr"
            id="login-email"
            v-model="form.email"
            autocomplete="username"
            type="email"
            required
            placeholder="e.g. ayesha@example.com"
            class="w-full min-h-11 bg-white border border-brand-border px-3.5 py-3 text-base text-brand-charcoal focus:border-brand-gold focus:outline-none"
          >
        </div>

        <div>
          <div class="flex items-center justify-between mb-1.5">
            <label for="login-password" class="text-[13px] uppercase tracking-luxury text-brand-charcoal font-semibold block">
              {{ $tr("Password *") }}
            </label>
            <NuxtLink to="/forgot-password" class="text-sm font-semibold underline">{{ $tr("Forgot password?") }}</NuxtLink>
          </div>
          <input dir="ltr"
            id="login-password"
            v-model="form.password"
            autocomplete="current-password"
            type="password"
            required
            placeholder="••••••••"
            class="w-full min-h-11 bg-white border border-brand-border px-3.5 py-3 text-base text-brand-charcoal focus:border-brand-gold focus:outline-none"
          >
        </div>

        <button
          type="submit"
          :disabled="isSubmitting"
          class="w-full py-4 bg-brand-charcoal text-white text-[13px] uppercase tracking-luxury font-medium hover:bg-brand-gold transition-colors duration-200 disabled:opacity-50 shadow-md"
        >
          <span v-if="isSubmitting">{{ $tr("Authenticating...") }}</span>
          <span v-else>{{ $tr("Sign In") }}</span>
        </button>
      </form>

      <!-- Registration Link -->
      <div class="mt-8 pt-6 border-t border-brand-border space-y-4 text-center text-xs">
        <p class="text-brand-muted">
          {{ $tr("New to K. Fabrics?") }}
          <NuxtLink
            :to="{ path: '/register', query: route.query.redirect ? { redirect: route.query.redirect } : {} }"
            class="text-brand-charcoal font-semibold hover:text-brand-gold ms-1 underline underline-offset-4"
          >
            {{ $tr("Create an Account") }}
          </NuxtLink>
        </p>
      </div>
    </div>
  </div>
</template>
