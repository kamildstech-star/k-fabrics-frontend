<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()
const { whatsapp } = useStoreContact()
const chatUrl = computed(() => whatsapp())
const isNotFound = computed(() => props.error?.statusCode === 404)

useSeoMeta({
  title: () => isNotFound.value ? 'Page not found | K. Fabrics Studio' : 'Something went wrong | K. Fabrics Studio',
  robots: 'noindex, nofollow',
})

const goHome = () => clearError({ redirect: '/' })
const goShop = () => clearError({ redirect: '/shop' })
</script>

<template>
  <div class="flex min-h-[70vh] items-center justify-center bg-brand-cream/60 px-4 py-16">
    <div class="w-full max-w-md border border-brand-border bg-brand-white p-8 text-center shadow-sm sm:p-10">
      <p class="font-serif text-lg font-bold uppercase tracking-luxury text-brand-charcoal" lang="en" dir="ltr">
        K. Fabrics
      </p>
      <div class="mx-auto my-5 h-0.5 w-12 bg-brand-gold-decoration" aria-hidden="true" />
      <p class="text-[13px] font-semibold uppercase tracking-luxury text-brand-gold">
        {{ error?.statusCode || 500 }}
      </p>
      <h1 class="mt-2 font-serif text-3xl font-bold text-brand-charcoal">
        {{ isNotFound ? $tr("This page could not be found") : $tr("Something went wrong") }}
      </h1>
      <p class="mt-3 text-sm leading-relaxed text-brand-muted">
        {{ isNotFound
          ? $tr("The page may have moved, or the item is no longer available. Browse the collection instead.")
          : $tr("Please try again in a moment. If it keeps happening, message us on WhatsApp and we will help.") }}
      </p>
      <div class="mt-7 flex flex-col gap-2.5">
        <button
          type="button"
          class="min-h-12 w-full bg-brand-charcoal px-6 py-3.5 text-sm font-semibold uppercase tracking-luxury text-white transition-colors hover:bg-brand-gold"
          @click="goShop"
        >
          {{ $tr("Browse the collection") }}
        </button>
        <button
          type="button"
          class="min-h-12 w-full border border-brand-charcoal bg-white px-6 py-3.5 text-sm font-semibold uppercase tracking-luxury text-brand-charcoal transition-colors hover:bg-brand-cream"
          @click="goHome"
        >
          {{ $tr("Go to home page") }}
        </button>
        <a
          v-if="chatUrl"
          :href="chatUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex min-h-11 items-center justify-center px-2 text-sm font-medium underline underline-offset-4"
        >
          {{ $tr("Chat on WhatsApp") }}
        </a>
      </div>
    </div>
  </div>
</template>
