<script setup lang="ts">
import { useCartStore } from '~/stores/cart'
import { useWishlistStore } from '~/stores/wishlist'
import { catalogPrice, quickAddChoice, standardVariants, variantPrice, variantSizes } from '~/utils/catalog-merchandising'
import type { ProductVariant } from '~/utils/catalog-merchandising'
import { hoverProductMedia, pickMediaUrl, primaryProductMedia, type ProductMediaInput } from '~/utils/product-media'

const props = defineProps<{
  product: {
    id: number
    name: string
    slug: string
    fabric_type: string
    piece_type: string
    base_price: number
    sale_price?: number | null
    is_featured?: boolean
    primary_image?: ProductMediaInput
    primary_image_alt_text?: string | null
    hover_image?: ProductMediaInput
    hover_image_alt_text?: string | null
    images?: ProductMediaInput[]
    variants?: ProductVariant[]
  }
}>()

const cart = useCartStore()
const wishlist = useWishlistStore()

const isInWishlist = computed(() => wishlist.isInWishlist(props.product.id))

const toggleWishlist = () => {
  wishlist.toggle(props.product)
}

const formatPrice = (amount: number) => {
  return 'Rs. ' + Number(amount).toLocaleString('en-PK')
}

const readyVariants = computed(() => standardVariants(props.product.variants).filter(variant => variant.stock_quantity > 0))
const availableSizes = computed(() => variantSizes(readyVariants.value))
const pricing = computed(() => catalogPrice(props.product, props.product.variants))
const productLocation = computed(() => `/products/${encodeURIComponent(props.product.slug)}`)
const choiceForSize = (size: string) => quickAddChoice(readyVariants.value, size)
const primaryMedia = computed(() => primaryProductMedia(props.product))
const hoverMedia = computed(() => {
  const hover = hoverProductMedia(props.product)
  return hover && hover.url !== primaryMedia.value?.url ? hover : null
})
// Touch phones never see the hover swap, so do not download that image
// there at all; only fine-pointer devices that can hover get it.
const canHover = ref(false)
onMounted(() => {
  canHover.value = window.matchMedia('(hover: hover) and (pointer: fine)').matches
})

const quickAddSize = (size: string) => {
  const { variant, needsColor } = choiceForSize(size)
  if (needsColor) return navigateTo({ path: productLocation.value, query: { size }, hash: '#product-options' })
  if (!variant) return

  cart.addProduct({
    productId: props.product.id,
    variantId: variant.id,
    name: props.product.name,
    slug: props.product.slug,
    size: variant.size,
    color: variant.color || undefined,
    price: variantPrice(props.product, variant),
    image: pickMediaUrl(primaryMedia.value, 'card'),
    quantity: 1,
  })
}
</script>

<template>
  <div class="group relative flex flex-col bg-brand-white">
    <div class="relative overflow-hidden aspect-[3/4] bg-brand-cream">
      <NuxtLink
        :to="productLocation"
        :aria-label="$tr('View {arg0}', { arg0: product.name })"
        class="absolute inset-0 block focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-charcoal"
      >
        <!-- Primary Image -->
        <ProductImage
          v-if="primaryMedia"
          :src="primaryMedia"
          :alt="primaryMedia.altText || product.name"
          purpose="card"
          class="absolute inset-0 w-full h-full object-cover transition-opacity duration-500 ease-in-out"
          :width="480"
          :height="640"
          sizes="xs:50vw md:33vw lg:25vw"
        />
        <div v-else class="absolute inset-0 flex items-center justify-center bg-brand-cream text-brand-muted text-xs">
          {{ $tr("No Image") }}
        </div>

        <!-- Secondary Hover Image -->
        <ProductImage
          v-if="hoverMedia && canHover"
          :src="hoverMedia"
          :alt="hoverMedia.altText || product.name"
          purpose="card"
          class="absolute inset-0 w-full h-full object-cover opacity-0 group-hover:opacity-100 transition-opacity duration-500 ease-in-out"
          :width="480"
          :height="640"
          sizes="xs:50vw md:33vw lg:25vw"
        />

      </NuxtLink>

      <!-- Badges -->
      <div class="absolute top-3 start-3 z-20 flex flex-col space-y-1">
        <span
          v-if="pricing.compareAt !== undefined"
          class="bg-brand-charcoal text-white text-[13px] uppercase tracking-luxury font-semibold px-2 py-0.5"
        >
          {{ $tr("Sale") }}
        </span>
        <span
          v-if="product.is_featured"
          class="bg-brand-gold text-white text-[13px] uppercase tracking-luxury font-semibold px-2 py-0.5"
        >
          {{ $tr("Featured") }}
        </span>
      </div>

      <!-- Luxury Wishlist Heart Button -->
      <button
        type="button"
        class="absolute top-2 end-2 z-20 w-11 h-11 rounded-full bg-white/80 hover:bg-white text-brand-charcoal hover:text-brand-gold backdrop-blur-sm transition-all shadow-sm flex items-center justify-center group/btn"
        :aria-label="isInWishlist ? $tr('Remove from Wishlist') : $tr('Save to Wishlist')"
        :aria-pressed="isInWishlist"
        :title="isInWishlist ? $tr('Saved in Wishlist') : $tr('Add to Wishlist')"
        @click="toggleWishlist"
      >
        <svg
          class="w-5 h-5 transition-transform group-hover/btn:scale-110"
          :class="[isInWishlist ? 'fill-brand-gold text-brand-gold' : 'fill-none stroke-current']"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
        </svg>
      </button>

      <!-- Slide-Up Quick Size Selector / Action Bar -->
      <div
        v-if="availableSizes.length"
        role="group"
        :aria-label="$tr('Quick add {arg0}', { arg0: product.name })"
        class="absolute bottom-0 inset-x-0 z-20 border-t border-brand-border bg-brand-white/95 p-1.5 backdrop-blur-sm transition-transform duration-300 [@media(hover:hover)]:translate-y-full [@media(hover:hover)]:group-hover:translate-y-0 [@media(hover:hover)]:group-focus-within:translate-y-0"
      >
        <p class="text-[13px] uppercase tracking-luxury text-brand-muted text-center mb-1.5 font-medium">
          {{ $tr("Quick Add") }}
        </p>
        <div class="flex items-center justify-center gap-1 flex-wrap">
          <button
            v-for="size in availableSizes"
            :key="size"
            type="button"
            class="min-h-11 min-w-11 text-sm font-medium border border-brand-border hover:border-brand-charcoal hover:bg-brand-charcoal hover:text-white px-2.5 py-1.5 transition-colors"
            :aria-label="choiceForSize(size).needsColor ? $tr('Choose options for size {arg0}', { arg0: size }) : $tr('Add size {arg0} to bag', { arg0: size })"
            @click="quickAddSize(size)"
          >
            {{ size }}
          </button>
        </div>
      </div>
    </div>

    <!-- Product Text Meta -->
    <div class="pt-3 pb-1 flex flex-col">
      <!-- Fabric and Piece Meta -->
      <span class="text-[13px] uppercase tracking-luxury text-brand-muted font-medium mb-1">
        {{ product.fabric_type }} · {{ product.piece_type }}
      </span>

      <!-- Title -->
      <NuxtLink
        :to="productLocation"
        class="font-serif text-base font-medium text-brand-charcoal hover:text-brand-gold transition-colors line-clamp-2 mb-1"
      >
        {{ product.name }}
      </NuxtLink>

      <!-- Represent the actual purchasable option prices, not a universal base offer. -->
      <div class="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs">
        <span class="font-semibold text-brand-charcoal text-base">
          {{ pricing.low !== pricing.high ? $tr("From {arg0}", { arg0: formatPrice(pricing.low) }) : formatPrice(pricing.low) }}
        </span>
        <del v-if="pricing.compareAt !== undefined" class="text-brand-muted text-sm">
          <span class="sr-only">{{ $tr("Original price") }} </span>{{ formatPrice(pricing.compareAt) }}
        </del>
      </div>
    </div>
  </div>
</template>
