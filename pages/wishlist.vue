<script setup lang="ts">
import { useWishlistStore } from '~/stores/wishlist'
import { useCartStore } from '~/stores/cart'
import ProductCard from '~/components/ProductCard.vue'

useSeoMeta({ title: 'Wishlist | K. Fabrics Studio', robots: 'noindex, nofollow' })
const wishlist = useWishlistStore()
const cart = useCartStore()

onMounted(() => {
  wishlist.initWishlist()
})

const confirmClearOpen = ref(false)
const clearing = ref(false)
async function clearAll() {
  clearing.value = true
  try {
    await wishlist.clearWishlist()
    confirmClearOpen.value = false
  } finally {
    clearing.value = false
  }
}

const formatPrice = (val: number) => 'Rs. ' + Number(val).toLocaleString('en-PK')
</script>

<template>
  <div class="bg-brand-white min-h-screen py-10 sm:py-16">
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      <!-- Breadcrumbs -->
      <nav class="flex items-center space-x-2 rtl:space-x-reverse text-[13px] uppercase tracking-luxury text-brand-muted mb-8">
        <NuxtLink to="/" class="hover:text-brand-charcoal transition-colors">{{ $tr("Home") }}</NuxtLink>
        <span>/</span>
        <span class="text-brand-charcoal font-semibold">{{ $tr("Wishlist") }}</span>
      </nav>

      <!-- Header -->
      <div class="flex flex-col sm:flex-row sm:items-end justify-between border-b border-brand-border pb-6 mb-10">
        <div>
          <span class="text-[13px] uppercase tracking-[0.25em] text-brand-gold font-semibold block mb-1">
            {{ $tr("Personal Curation") }}
          </span>
          <h1 class="font-serif text-3xl sm:text-4xl font-bold text-brand-charcoal">
            {{ $tr("Saved Pieces") }}
          </h1>
          <p class="text-sm text-brand-muted mt-1">
            {{ wishlist.items.length }} {{ wishlist.items.length === 1 ? $tr("garment") : $tr("garments") }} {{ $tr("saved to your personal atelier wishlist") }}
          </p>
        </div>

        <button
          v-if="wishlist.items.length > 0"
          class="text-[13px] uppercase tracking-luxury text-brand-muted hover:text-red-600 transition-colors mt-4 sm:mt-0 underline underline-offset-4"
          @click="wishlist.clearWishlist()"
        >
          {{ $tr("Clear All") }}
        </button>
      </div>

      <p v-if="wishlist.actionError" role="alert" class="mb-6 border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">{{ $tr(wishlist.actionError) }}</p>

      <!-- Loading: never flash "empty" while the wishlist is still loading -->
      <div v-if="(!wishlist.initialized || wishlist.isLoading) && wishlist.items.length === 0" class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6" aria-hidden="true">
        <div v-for="i in 4" :key="i" class="aspect-[3/4] animate-pulse bg-brand-border/40" />
      </div>
      <p v-if="(!wishlist.initialized || wishlist.isLoading) && wishlist.items.length === 0" role="status" class="sr-only">{{ $tr("Loading your wishlist…") }}</p>

      <!-- Load error: distinct from an empty wishlist, with retry -->
      <div
        v-else-if="wishlist.loadError && wishlist.items.length === 0"
        role="alert"
        class="max-w-md mx-auto text-center py-16 border border-brand-border bg-brand-cream/30 p-8 space-y-4"
      >
        <h2 class="font-serif text-xl font-bold text-brand-charcoal">{{ $tr("We could not load your wishlist") }}</h2>
        <p class="text-sm text-brand-muted">{{ $tr("Your saved pieces may still be there. Check your connection and try again.") }}</p>
        <button type="button" class="min-h-11 border border-brand-charcoal bg-white px-5 py-2.5 text-sm font-medium" @click="wishlist.syncWithBackend()">{{ $tr("Try again") }}</button>
      </div>

      <!-- Empty State -->
      <div
        v-else-if="wishlist.items.length === 0"
        class="max-w-md mx-auto text-center py-20 border border-brand-border bg-brand-cream/30 p-8"
      >
        <div class="w-12 h-12 mx-auto text-brand-muted/40 mb-3">
          <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" class="w-full h-full">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
          </svg>
        </div>
        <h2 class="font-serif text-xl font-bold text-brand-charcoal mb-2">
          {{ $tr("Your Wishlist is Empty") }}
        </h2>
        <p class="text-sm text-brand-muted max-w-xs mx-auto mb-6">
          {{ $tr("Explore our latest Pret collection or bespoke tailored ensembles and tap the heart icon to save your favorites.") }}
        </p>
        <NuxtLink
          to="/shop"
          class="inline-block px-8 py-3.5 bg-brand-charcoal text-white text-[13px] uppercase tracking-luxury font-medium hover:bg-brand-gold transition-colors"
        >
          {{ $tr("Explore Collection") }}
        </NuxtLink>
      </div>

      <div v-if="wishlist.loadError && wishlist.items.length > 0" role="alert" class="mb-6 flex flex-wrap items-center gap-3 border border-brand-border bg-brand-cream p-3 text-sm">
        <p>{{ $tr("We could not refresh your wishlist. Showing your last saved pieces.") }}</p>
        <button type="button" class="min-h-11 border border-brand-charcoal bg-white px-4 py-2 font-medium" @click="wishlist.syncWithBackend()">{{ $tr("Try again") }}</button>
      </div>

      <!-- Wishlist Product Grid -->
      <div v-if="wishlist.items.length > 0" class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
        <ProductCard
          v-for="product in wishlist.items"
          :key="product.id"
          :product="product"
        />
      </div>

    <!-- Clear All confirmation (translated, unlike native confirm()) -->
    <div
      v-if="confirmClearOpen"
      class="fixed inset-0 z-50 flex items-center justify-center bg-brand-charcoal/60 p-4 backdrop-blur-sm"
      @click.self="confirmClearOpen = false"
    >
      <div role="alertdialog" aria-modal="true" aria-labelledby="clear-wishlist-title" aria-describedby="clear-wishlist-desc" class="w-full max-w-sm border border-brand-border bg-brand-white p-6 shadow-2xl">
        <h2 id="clear-wishlist-title" class="font-serif text-xl font-bold">{{ $tr("Clear your wishlist?") }}</h2>
        <p id="clear-wishlist-desc" class="mt-2 text-sm text-brand-muted">{{ $tr("All {count} saved pieces will be removed. This cannot be undone.", { count: wishlist.items.length }) }}</p>
        <div class="mt-5 flex flex-wrap gap-2">
          <button type="button" class="min-h-11 flex-1 border border-brand-charcoal bg-white px-4 py-2.5 text-sm font-medium" :disabled="clearing" @click="confirmClearOpen = false">{{ $tr("Keep my wishlist") }}</button>
          <button type="button" class="min-h-11 flex-1 bg-red-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50" :disabled="clearing" @click="clearAll">{{ clearing ? $tr("Clearing…") : $tr("Clear All") }}</button>
        </div>
      </div>
    </div>
    </div>
  </div>
</template>
