<script setup lang="ts">
import { useCartStore } from '~/stores/cart'
import { useAuthStore } from '~/stores/auth'
import { checkoutCart } from '~/utils/checkout'
import type { CheckoutQuote } from '~/utils/checkout'
import { applyQuotePrices, cartQuoteFingerprint } from '~/utils/cart-revalidation'

const cart = useCartStore()
const auth = useAuthStore()

// The bag persists in localStorage, so prices can go stale. Every time the
// drawer opens (and when quantities change inside it) the bag is re-quoted
// against the same endpoint checkout uses, so the drawer total — flat
// Rs. 300 shipping included — matches checkout instead of old saved prices.
const revalidating = ref(false)
const revalidateError = ref(false)
const pricesUpdated = ref(false)
let lastQuotedFingerprint = ''
let revalidateRun = 0
let revalidateTimer: ReturnType<typeof setTimeout> | undefined

async function revalidateBag(force = false) {
  if (!cart.items.length) return
  const fingerprint = cartQuoteFingerprint(cart.items)
  if (!force && fingerprint === lastQuotedFingerprint) return
  const run = ++revalidateRun
  revalidating.value = true
  revalidateError.value = false
  try {
    const { body } = checkoutCart(cart.items)
    const response = await auth.apiFetch<{ data: CheckoutQuote }>('/checkout/quote', {
      method: 'POST', body, retry: false,
    })
    if (run !== revalidateRun) return
    const quote = response.data
    if (!quote || !Array.isArray(quote.items)) throw new Error('Quote unavailable')
    const { items, changed } = applyQuotePrices(cart.items, quote)
    if (changed) {
      cart.items = items
      cart.persist()
      pricesUpdated.value = true
    }
    lastQuotedFingerprint = cartQuoteFingerprint(cart.items)
  } catch {
    if (run === revalidateRun) revalidateError.value = true
  } finally {
    if (run === revalidateRun) revalidating.value = false
  }
}

watch(() => cart.isOpen, (open) => {
  if (open) {
    pricesUpdated.value = false
    void revalidateBag()
  }
})
watch(() => cartQuoteFingerprint(cart.items), () => {
  if (!cart.isOpen) return
  clearTimeout(revalidateTimer)
  revalidateTimer = setTimeout(() => void revalidateBag(), 350)
})
onBeforeUnmount(() => clearTimeout(revalidateTimer))
const { dialog, focusInitial, onCancel, onKeydown } = useStorefrontDialog(
  () => cart.isOpen, () => cart.closeCart(), '#site-cart-trigger',
)

const restoreFocusIfRemoved = async (action: () => void) => {
  action()
  await nextTick()
  if (dialog.value?.open && !dialog.value.contains(document.activeElement)) focusInitial()
}

onMounted(() => {
  cart.initCart()
})

const formatPrice = (value: number) => {
  return 'Rs. ' + Number(value).toLocaleString('en-PK')
}
</script>

<template>
  <Teleport to="body">
    <dialog
      id="shopping-bag-dialog"
      ref="dialog"
      aria-labelledby="shopping-bag-title"
      aria-modal="true"
      class="storefront-dialog storefront-dialog--right fixed inset-y-0 start-auto end-0 m-0 h-[100dvh] max-h-none w-full max-w-md border-s border-brand-border bg-brand-white p-0 text-brand-charcoal shadow-2xl"
      @cancel="onCancel"
      @keydown="onKeydown"
      @click.self="cart.closeCart()"
    >
      <div v-if="cart.isOpen" class="flex h-full min-h-0 flex-col">
        <!-- Drawer Header -->
        <div class="flex shrink-0 items-center justify-between border-b border-brand-border p-4 sm:p-6">
          <div class="flex items-center space-x-2 rtl:space-x-reverse">
            <h2 id="shopping-bag-title" class="font-serif text-lg tracking-luxury uppercase text-brand-charcoal">
              {{ $tr("Shopping Bag") }}
            </h2>
            <span class="text-xs font-medium text-brand-muted" aria-live="polite">({{ cart.totalItems }})</span>
          </div>
          <button
            type="button"
            class="grid h-11 w-11 place-items-center text-brand-charcoal hover:text-brand-gold transition-colors"
            :aria-label="$tr('Close bag')"
            data-dialog-initial-focus
            @click="cart.closeCart()"
          >
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div class="shrink-0 border-b border-brand-border bg-brand-cream px-4 py-3 text-sm sm:px-6">
          {{ $tr("Flat Rs. 300 delivery on every order to selected major cities in Pakistan.") }}
          <NuxtLink to="/policies/shipping" class="underline ms-1" @click="cart.closeCart()">{{ $tr("Shipping & Delivery") }}</NuxtLink>
        </div>

        <!-- Cart Items List -->
        <div class="min-h-0 flex-1 divide-y divide-brand-border overflow-y-auto overscroll-contain p-4 sm:p-6">
          <!-- Empty State -->
          <div v-if="cart.items.length === 0" class="flex min-h-full flex-col items-center justify-center py-6 text-center sm:py-12">
            <div class="w-16 h-16 mb-4 text-brand-muted/40">
              <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" class="w-full h-full">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
              </svg>
            </div>
            <p class="font-serif text-lg text-brand-charcoal mb-2">{{ $tr("Your Bag is Empty") }}</p>
            <p class="text-sm text-brand-muted max-w-xs mb-6">{{ $tr("Discover our latest Pret collection or book custom bespoke stitching tailored to your measurements.") }}</p>
            <NuxtLink
              to="/shop"
              class="inline-block px-8 py-3 bg-brand-charcoal text-white text-[13px] uppercase tracking-luxury hover:bg-brand-gold transition-colors duration-200"
              @click="cart.closeCart()"
            >
              {{ $tr("Explore Collection") }}
            </NuxtLink>
          </div>

          <!-- Items -->
          <div
            v-for="item in cart.items"
            :key="item.id"
            class="flex gap-3 py-4 first:pt-0 last:pb-0 sm:gap-4"
          >
            <!-- Thumbnail -->
            <div class="h-24 w-16 sm:h-28 sm:w-20 bg-brand-cream border border-brand-border overflow-hidden shrink-0 relative">
              <ProductImage
                v-if="item.image"
                :src="item.image"
                :alt="item.name"
                purpose="thumb"
                :width="80"
                :height="112"
                sizes="80px"
                class="w-full h-full object-cover"
              />
              <!-- Design reference previews are local object URLs; never optimize. -->
              <img
                v-else-if="item.designReferenceImage"
                :src="item.designReferenceImage"
                :alt="item.name"
                loading="lazy"
                class="w-full h-full object-cover"
              >
              <div v-else class="w-full h-full flex items-center justify-center bg-brand-cream text-brand-gold">
                <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M14.121 14.121L19 19m-7-7l7-7m-7 7l-2.879 2.879M12 12L9.121 9.121m0 5.758a3 3 0 10-4.243 4.243 3 3 0 004.243-4.243zm0-5.758a3 3 0 10-4.243-4.243 3 3 0 004.243 4.243z" />
                </svg>
              </div>
            </div>

            <!-- Details -->
            <div class="flex min-w-0 flex-1 flex-col justify-between">
              <div>
                <div class="flex items-start justify-between">
                  <h3 class="font-serif text-base font-medium text-brand-charcoal line-clamp-2">
                    {{ item.name }}
                  </h3>
                  <button
                    type="button"
                    class="ms-0.5 grid h-11 w-11 shrink-0 place-items-center text-brand-muted transition-colors hover:text-red-700"
                    :aria-label="$tr('Remove {arg0} from your bag', { arg0: item.name })"
                    @click="restoreFocusIfRemoved(() => cart.removeItem(item.id))"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </div>

                <!-- Attributes -->
                <div class="text-sm text-brand-muted mt-1 space-x-2 rtl:space-x-reverse">
                  <span v-if="item.size" class="border border-brand-border px-1.5 py-0.5">{{ $tr("Size:") }} {{ item.size }}</span>
                  <span v-if="item.color">{{ item.color }}</span>
                </div>

                <!-- Custom Fitting Tag -->
                <div v-if="item.customFitting" class="mt-2 inline-flex items-center space-x-1 rtl:space-x-reverse text-[13px] uppercase font-medium tracking-wider text-brand-gold bg-brand-gold/10 px-2 py-0.5 border border-brand-gold/30">
                  <span>{{ $tr("Custom Fitted") }}</span>
                </div>

                <!-- Standalone Tailoring Tag -->
                <div v-if="item.type === 'stitching'" class="mt-2 text-xs text-brand-muted space-y-0.5">
                  <p v-if="item.estimatedDays">{{ $tr("Turnaround:") }} {{ item.estimatedDays }} {{ $tr("days") }}</p>
                  <p v-if="item.neckStyle">{{ $tr("Neck:") }} {{ item.neckStyle }}</p>
                </div>
              </div>

              <!-- Price & Quantity -->
              <div class="mt-3 flex flex-wrap items-center justify-between gap-1">
                <!-- Quantity Controls for Ready-to-Wear -->
                <div v-if="item.type === 'product' && !item.customFitting" class="flex items-center border border-brand-border">
                  <button
                    type="button"
                    class="min-h-11 min-w-11 px-2 py-1 text-base text-brand-charcoal hover:bg-brand-cream transition-colors"
                    :aria-label="$tr('Decrease quantity of {arg0}', { arg0: item.name })"
                    @click="restoreFocusIfRemoved(() => cart.updateQuantity(item.id, -1))"
                  >
                    -
                  </button>
                  <span class="px-2 py-1 text-base font-medium text-brand-charcoal min-w-[32px] text-center">
                    {{ item.quantity }}
                  </span>
                  <button
                    type="button"
                    class="min-h-11 min-w-11 px-2 py-1 text-base text-brand-charcoal hover:bg-brand-cream transition-colors"
                    :aria-label="$tr('Increase quantity of {arg0}', { arg0: item.name })"
                    @click="cart.updateQuantity(item.id, 1)"
                  >
                    +
                  </button>
                </div>
                <div v-else class="text-xs text-brand-muted">
                  {{ $tr("Bespoke Stitching") }}
                </div>

                <div class="text-base font-semibold text-brand-charcoal">
                  {{ formatPrice(item.price * item.quantity) }}
                </div>
              </div>
            </div>
          </div>

          <!-- Recently Viewed Strip -->
          <RecentlyViewed layout="compact" />
        </div>

        <!-- Drawer Footer -->
        <div v-if="cart.items.length > 0" class="max-h-[45dvh] shrink-0 space-y-3 overflow-y-auto border-t border-brand-border bg-brand-white p-4 sm:space-y-4 sm:p-6">
          <!-- Custom fit advance notice -->
          <div
            v-if="cart.hasTailoring"
            class="p-3 bg-brand-cream border border-brand-gold/40 text-[13px] text-brand-charcoal leading-relaxed"
          >
            <span class="font-semibold text-brand-gold uppercase tracking-wider block mb-0.5">{{ $tr("Custom Tailoring Notice") }}</span>
            {{ $tr("Custom fit orders take a 30% advance by JazzCash, Easypaisa or bank transfer, with the remaining 70% cash on delivery. Checkout will show the exact amounts and payment instructions. For privacy, tailoring measurements and reference photos are not saved if you reload or close this tab.") }}
          </div>

          <p v-if="revalidating" role="status" class="text-sm text-brand-muted">{{ $tr("Checking latest prices…") }}</p>
          <div v-else-if="revalidateError" role="alert" class="space-y-2 border border-brand-border bg-brand-cream p-3 text-sm">
            <p>{{ $tr("We could not check the latest prices. Totals below may change at checkout.") }}</p>
            <button type="button" class="min-h-11 border border-brand-charcoal bg-white px-4 py-2 font-medium" @click="revalidateBag(true)">{{ $tr("Retry price check") }}</button>
          </div>
          <p v-else-if="pricesUpdated" role="status" class="text-sm font-medium text-brand-charcoal">{{ $tr("Prices updated to the latest rates.") }}</p>

          <!-- Price Calculation -->
          <div class="space-y-1.5 text-sm text-brand-muted">
            <div class="flex justify-between">
              <span>{{ $tr("Estimated subtotal") }}</span>
              <span class="text-brand-charcoal font-medium">{{ formatPrice(cart.subtotal) }}</span>
            </div>
            <div class="flex justify-between">
              <span>{{ $tr("Shipping (flat)") }}</span>
              <span class="text-brand-charcoal">{{ formatPrice(cart.shippingFee) }}</span>
            </div>
            <div class="border-t border-brand-border pt-2 flex justify-between text-base font-serif font-bold text-brand-charcoal">
              <span>{{ $tr("Estimated Total") }}</span>
              <span class="font-sans text-brand-charcoal">{{ formatPrice(cart.totalAmount) }}</span>
            </div>
          </div>

          <!-- Checkout CTA -->
          <div class="space-y-2 pt-2">
            <NuxtLink
              to="/checkout"
              class="flex min-h-12 w-full items-center justify-center text-center py-3.5 bg-brand-charcoal text-white text-sm uppercase tracking-luxury font-semibold hover:bg-brand-gold transition-colors duration-200"
              @click="cart.closeCart()"
            >
              {{ $tr("Proceed to Checkout") }}
            </NuxtLink>
            <button
              type="button"
              class="block w-full min-h-11 text-center text-sm text-brand-muted hover:text-brand-charcoal underline underline-offset-4 py-2"
              @click="cart.closeCart()"
            >
              {{ $tr("Continue Shopping") }}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  </Teleport>
</template>
