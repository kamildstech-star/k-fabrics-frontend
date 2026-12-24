<script setup lang="ts">
import { useCartStore, type CustomFittingMeasurements } from '~/stores/cart'
import { useWishlistStore } from '~/stores/wishlist'
import { useAuthStore } from '~/stores/auth'
import { convertMeasurements, measurementPayload, requiredMeasurementLabels } from '~/utils/checkout'
import { useRecentlyViewed } from '~/composables/useRecentlyViewed'
import { productPageStatus, productSeo, seoJson } from '~/utils/seo'
import { catalogPrice, chooseSize, colorKey, isCustomVariant, sizeKey, standardVariants, variantColors, variantPrice, variantSizes } from '~/utils/catalog-merchandising'
import type { ProductVariant } from '~/utils/catalog-merchandising'
import { normalizeGallery, orderGalleryForVariant, pickMediaUrl, primaryProductMedia, type ProductMedia } from '~/utils/product-media'
import { clampQuantity, isVerifiedReview } from '~/utils/product-page'

const config = useRuntimeConfig()
const apiBase = config.public.apiBase || 'http://localhost:8000/api/v1'

const route = useRoute()
const router = useRouter()
const slug = computed(() => route.params.slug as string)
const cart = useCartStore()
const wishlist = useWishlistStore()
const auth = useAuthStore()
const { recordView } = useRecentlyViewed()
const { whatsapp } = useStoreContact()

const savedProfiles = ref<any[]>([])
const selectedSavedProfileId = ref<number | null>(null)
const savedProfilesError = ref(false)
const savedProfilesLoading = ref(false)

async function loadSavedProfiles() {
  if (!auth.isAuthenticated) return
  savedProfilesLoading.value = true
  savedProfilesError.value = false
  try {
    const res = await auth.apiFetch<{ data: any[] }>('/user/measurements')
    savedProfiles.value = res.data || []
  } catch {
    savedProfilesError.value = true
  } finally {
    savedProfilesLoading.value = false
  }
}

onMounted(async () => {
  await auth.initAuth()
  void loadSavedProfiles()
})

const applySavedProfile = (profileId: number) => {
  const profile = savedProfiles.value.find(p => p.id === profileId)
  if (!profile) return
  measurementUnit.value = profile.unit || 'inches'
  measurements.unit = profile.unit || 'inches'
  measurements.shirt_length = profile.shirt_length
  measurements.shoulder = profile.shoulder
  measurements.chest = profile.chest
  measurements.waist = profile.waist
  measurements.hips = profile.hips
  measurements.sleeve_length = profile.sleeve_length
  measurements.trouser_length = profile.trouser_length
  measurements.trouser_waist = profile.trouser_waist
  measurements.pancha = profile.pancha
  measurements.special_instructions = profile.extra_notes || ''
}

const isInWishlist = computed(() => {
  if (!product.value) return false
  return wishlist.isInWishlist(product.value.id)
})

const handleToggleWishlist = () => {
  if (!product.value) return
  wishlist.toggle(product.value as any)
}

// Only a confirmed upstream absence is a 404. A failed request or malformed
// success payload is a temporary problem and must not look like a removed item.
const productApiUrl = computed(() => `${apiBase}/products/${encodeURIComponent(slug.value)}`)
const { data: productResponse, pending, error, refresh } = await useFetch<any>(
  productApiUrl, { lazy: false, retry: 0, timeout: 8_000 },
)
const httpStatus = computed(() => productPageStatus(productResponse.value?.data, error.value))
const product = computed(() => !pending.value && httpStatus.value === 200 ? productResponse.value?.data : null)
const notFound = computed(() => httpStatus.value === 404)
if (import.meta.server && httpStatus.value !== 200) {
  setResponseStatus(httpStatus.value)
  useResponseHeader('Cache-Control').value = 'no-store'
  if (httpStatus.value === 503) useResponseHeader('Retry-After').value = '60'
}


// null means the customer has not chosen one of multiple colour options.
const selectedColor = ref<string | null>(null)
const selectedSize = ref('')
const sizeError = ref(false)
const sizeSelector = ref<HTMLElement | null>(null)
const colorSelector = ref<HTMLElement | null>(null)
const selectionError = ref('')

// Custom Fit toggle & measurement form state
const isCustomFit = ref(false)
const measurementUnit = ref<'inches' | 'cm'>('inches')
const measurements = reactive<CustomFittingMeasurements>({
  unit: 'inches',
  shirt_length: null,
  shoulder: null,
  chest: null,
  waist: null,
  hips: null,
  sleeve_length: null,
  trouser_length: null,
  trouser_waist: null,
  pancha: null,
  special_instructions: '',
})

// Sync measurement unit change
watch(measurementUnit, unit => convertMeasurements(measurements, unit), { flush: 'sync' })

// Custom Fit Fee
const customFitFee = computed(() => Number(product.value?.custom_fitting_fee ?? 0))

// Accordion Open/Closed States
const activeAccordions = reactive({
  details: true,
  delivery: false,
  care: false,
})

const toggleAccordion = (key: 'details' | 'delivery' | 'care') => {
  activeAccordions[key] = !activeAccordions[key]
}

// Size Guide Modal State
const sizeGuideOpen = ref(false)
const sizeGuideUnit = ref<'inches' | 'cm'>('inches')

// Size guidance must come from the actual garment; do not guess missing sizes.
const sizeChart = computed<{ size: string; bust?: number; waist?: number; hips?: number; length?: number }[]>(() =>
  ['garment', 'body'].includes(product.value?.size_chart_type) && Array.isArray(product.value?.size_chart)
    ? product.value.size_chart : [])
function chartMeasurement(value?: number) {
  const amount = Number(value)
  if (!Number.isFinite(amount) || amount <= 0) return '—'
  return sizeGuideUnit.value === 'inches' ? `${amount}″` : `${Math.round(amount * 25.4) / 10} cm`
}

const variants = computed<ProductVariant[]>(() => product.value?.variants || [])
const readyChoices = computed(() => standardVariants(variants.value))
const customChoices = computed(() => variants.value.filter(variant => variant.is_active && isCustomVariant(variant)).sort((a, b) => a.id - b.id))
const availableColors = computed(() => variantColors([
  ...readyChoices.value,
  ...(product.value?.tailoring_checkout_available === true || !readyChoices.value.length ? customChoices.value : []),
]))
const selectedColorName = computed(() => availableColors.value.find(option => option.key === selectedColor.value)?.color || '')
const selectedSizeOptions = computed(() => chooseSize(readyChoices.value, selectedSize.value))
const displayedColors = computed(() => selectedColor.value === null && selectedSizeOptions.value.choices.length
  ? selectedSizeOptions.value.choices : availableColors.value)
const chooseColorFirst = computed(() => selectedColor.value === null && displayedColors.value.length > 1)
const colorVariants = computed(() => selectedColor.value === null
  ? readyChoices.value : readyChoices.value.filter(variant => colorKey(variant.color) === selectedColor.value))
const colorSizes = computed(() => {
  const offered = variantSizes(colorVariants.value)
  if (selectedSize.value && !offered.includes(selectedSize.value) && selectedSizeOptions.value.size) {
    return variantSizes([...colorVariants.value, ...readyChoices.value.filter(variant => sizeKey(variant.size) === selectedSize.value)])
  }
  return offered
})
const getVariantForSize = (size: string) => selectedColor.value !== null
  ? colorVariants.value.find(variant => sizeKey(variant.size) === size) ?? null : null
const isSizeAvailable = (size: string) => selectedColor.value === null
  ? colorVariants.value.some(variant => sizeKey(variant.size) === size && variant.stock_quantity > 0)
  : Boolean((getVariantForSize(size)?.stock_quantity ?? 0) > 0)

const customVariant = computed(() => {
  if (selectedColor.value === null) return null
  return customChoices.value.find(variant => colorKey(variant.color) === selectedColor.value)
    ?? customChoices.value.find(variant => !colorKey(variant.color)) ?? null
})
const customFitAvailable = computed(() => Boolean(customVariant.value && product.value?.tailoring_checkout_available === true))
const activeVariant = computed(() => isCustomFit.value && customFitAvailable.value ? customVariant.value : getVariantForSize(selectedSize.value))
const variantUnavailable = computed(() => Boolean(selectedSize.value && selectedColor.value !== null && !activeVariant.value && !isCustomFit.value))
const isOutOfStock = computed(() => Boolean(!isCustomFit.value && activeVariant.value && activeVariant.value.stock_quantity <= 0))
const includeTrousers = computed(() => product.value?.piece_type !== '1-piece')

// Quantity: ready-to-wear can be ordered in multiples, capped by the
// chosen variant's stock (and the checkout line cap). Custom fit stays
// one garment per measurement set.
const quantity = ref(1)
const maxQuantity = computed(() => isCustomFit.value
  ? 1
  : clampQuantity(Number.MAX_SAFE_INTEGER, activeVariant.value?.stock_quantity))
watch([activeVariant, isCustomFit], () => {
  quantity.value = clampQuantity(quantity.value, isCustomFit.value ? 1 : activeVariant.value?.stock_quantity)
})
const setQuantity = (value: number) => {
  quantity.value = clampQuantity(value, isCustomFit.value ? 1 : activeVariant.value?.stock_quantity)
}

// Gallery: tolerant of the old shape (images[].image_url) and the new media
// API (url/alt_text/shot/variant_id/colour/renditions). When the customer
// picks a colour/variant, that variant's photos move to the front.
const activeImageIndex = ref(0)
const rawGallery = computed<ProductMedia[]>(() => {
  const images = normalizeGallery(product.value?.images)
  if (images.length) return images
  const primary = primaryProductMedia(product.value)
  return primary ? [primary] : []
})
const gallery = computed<ProductMedia[]>(() => orderGalleryForVariant(rawGallery.value, {
  variantId: activeVariant.value?.id,
  colour: selectedColorName.value || activeVariant.value?.color,
}))
watch([slug, () => selectedColor.value], () => { activeImageIndex.value = 0 })
let swipeStart: { x: number; y: number } | undefined
let swipedAt = 0
function beginSwipe(event: TouchEvent) {
  const point = event.touches[0]
  swipeStart = event.touches.length === 1 && point ? { x: point.clientX, y: point.clientY } : undefined
}
function endSwipe(event: TouchEvent) {
  const point = event.changedTouches[0]
  const start = swipeStart
  swipeStart = undefined
  if (!point || !start) return
  const x = point.clientX - start.x
  if (Math.abs(x) < 44 || Math.abs(x) <= Math.abs(point.clientY - start.y)) return
  swipedAt = Date.now()
  const count = gallery.value.length
  if (!count) return
  activeImageIndex.value = (activeImageIndex.value + (x > 0 ? -1 : 1) + count) % count
}

const pricePreview = computed(() => product.value ? catalogPrice(product.value,
  selectedSize.value && selectedColor.value === null
    ? readyChoices.value.filter(variant => sizeKey(variant.size) === selectedSize.value)
    : colorVariants.value,
) : null)
const finalUnitPrice = computed(() => product.value
  ? (activeVariant.value ? variantPrice(product.value, activeVariant.value) : (pricePreview.value?.low ?? variantPrice(product.value)))
    + (isCustomFit.value ? customFitFee.value : 0)
  : 0)
const showFrom = computed(() => !activeVariant.value && Boolean(pricePreview.value && pricePreview.value.low !== pricePreview.value.high))
const compareAt = computed(() => {
  if (!product.value || isCustomFit.value) return undefined
  return activeVariant.value ? catalogPrice(product.value, [activeVariant.value]).compareAt : pricePreview.value?.compareAt
})
const formatPrice = (val: number) => 'Rs. ' + Number(val).toLocaleString('en-PK')

function resetOptionErrors() {
  sizeError.value = false
  selectionError.value = ''
}

function selectColor(color: string) {
  selectedColor.value = color
  resetOptionErrors()
}

function selectSize(size: string) {
  selectedSize.value = size
  isCustomFit.value = false
  if (selectedColor.value === null && selectedSizeOptions.value.choices.length === 1) {
    selectedColor.value = selectedSizeOptions.value.choices[0]?.key ?? null
  }
  resetOptionErrors()
}

function initializeOptions() {
  if (!product.value) return
  const requested = chooseSize(readyChoices.value, route.query.size)
  const options = requested.size ? requested.choices : availableColors.value
  selectedSize.value = requested.size
  isCustomFit.value = false
  selectedColor.value = options.length > 1 ? null : options[0]?.key ?? ''
  resetOptionErrors()
}
watch([() => product.value?.id, () => route.query.size], initializeOptions, { immediate: true })
watch(customFitAvailable, available => { if (!available) isCustomFit.value = false })

function focusSizeChoice() {
  const node = chooseColorFirst.value ? colorSelector.value : sizeSelector.value
  if (!node) return
  const focusTarget = node.querySelector<HTMLElement>('button[data-size], button[data-color]')
    ?? document.querySelector<HTMLElement>('#custom-fit-checkbox') ?? node
  focusTarget.focus({ preventScroll: true })
  node.scrollIntoView({ block: 'center' })
}
onMounted(async () => {
  if (route.query.size && chooseColorFirst.value) {
    await nextTick()
    focusSizeChoice()
  }
})

// Stock Alert Subscription
const restockAlertsEnabled = computed(() => product.value?.restock_alerts_enabled === true)
const stockAlertContact = ref('')
const stockAlertLoading = ref(false)
const stockAlertSuccess = ref(false)
const stockAlertError = ref('')
watch(activeVariant, () => {
  stockAlertSuccess.value = false
  stockAlertError.value = ''
})

const handleStockAlert = async () => {
  if (!restockAlertsEnabled.value || !stockAlertContact.value.trim() || !activeVariant.value || stockAlertLoading.value) return
  const variantId = activeVariant.value.id
  stockAlertLoading.value = true
  stockAlertError.value = ''
  try {
    await auth.apiFetch('/stock-alerts', {
      method: 'POST',
      body: {
        product_variant_id: variantId,
        contact: stockAlertContact.value.trim(),
      },
    })
    if (activeVariant.value?.id === variantId) {
      stockAlertSuccess.value = true
      stockAlertContact.value = ''
    }
  } catch (err: any) {
    if (activeVariant.value?.id === variantId) stockAlertError.value = err?.data?.errors?.product_variant_id?.[0] || 'Could not save your request. Check the address and try again.'
  } finally {
    stockAlertLoading.value = false
  }
}

const scrollToStockAlert = () => {
  const el = document.getElementById('stock-alert-section')
  el?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true })
  el?.scrollIntoView({ block: 'center' })
}

// Optional panels should not block or fetch for unavailable products.
const [
  { data: reviewsResponse, error: reviewsError, pending: reviewsPending, refresh: refreshReviews },
  { data: relatedResponse, error: relatedError, pending: relatedPending, refresh: refreshRelated },
] = await Promise.all([
  useAsyncData(
    () => `pdp-reviews:${slug.value}`,
    () => product.value ? $fetch<any>(`${productApiUrl.value}/reviews`, { retry: 0, timeout: 3_000 }) : Promise.resolve({ data: [] }),
    { watch: [product] },
  ),
  useAsyncData(
    () => `pdp-related:${slug.value}`,
    () => product.value ? $fetch<any>(`${productApiUrl.value}/related`, { retry: 0, timeout: 3_000 }) : Promise.resolve({ data: [] }),
    { watch: [product] },
  ),
])
const reviews = computed(() => reviewsResponse.value?.data || [])
const reviewsMeta = computed(() => reviewsResponse.value?.meta || { average_rating: null, total_reviews: 0, distribution: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } })
const relatedProducts = computed(() => relatedResponse.value?.data || [])

// Record product view into Recently Viewed & fire view_item (consent-gated,
// catalog data only — slug + price, nothing personal).
const analytics = useAnalytics()
let viewedProductId: number | undefined
watch(
  product,
  (p) => {
    if (p) {
      if (import.meta.client && viewedProductId !== p.id) {
        viewedProductId = p.id
        const price = Number(p.sale_price ?? p.base_price)
        analytics.track('view_item', {
          currency: 'PKR',
          ...(Number.isFinite(price) ? { value: price } : {}),
          items: [{ item_id: p.slug, ...(Number.isFinite(price) ? { price } : {}), quantity: 1 }],
        })
      }
      const primaryMedia = primaryProductMedia(p)
      recordView({
        id: p.id,
        name: p.name,
        slug: p.slug,
        fabric_type: p.fabric_type,
        piece_type: p.piece_type,
        base_price: p.base_price,
        sale_price: p.sale_price,
        primary_image: primaryMedia ?? undefined,
        primary_image_alt_text: primaryMedia?.altText,
        variants: p.variants,
      })


    }
  },
  { immediate: true }
)

// Use the catalog record rather than request parameters or invented fallback offers.
const seo = computed(() => productSeo(product.value, config.public.siteUrl))
useSeoMeta({
  title: () => seo.value?.title ?? (notFound.value ? 'Item not found | K. Fabrics' : 'Item temporarily unavailable | K. Fabrics'),
  description: () => seo.value?.description?.slice(0, 160),
  ogTitle: () => seo.value?.title,
  ogDescription: () => seo.value?.description?.slice(0, 200),
  ogUrl: () => seo.value?.url,
  ogImage: () => seo.value?.primaryImage,
  twitterCard: () => seo.value?.primaryImage ? 'summary_large_image' : 'summary',
  robots: () => notFound.value ? 'noindex, follow' : undefined,
})
useHead(() => seo.value ? {
  meta: [{ property: 'og:type', content: 'product' }],
  link: [{ rel: 'canonical', href: seo.value.url }],
  script: [{ key: 'product-data', type: 'application/ld+json', innerHTML: seoJson(seo.value.schema) }],
} : {})

// Review Form & Lightbox State
const zoomImage = ref<{ src: ProductMedia | string, alt: string } | null>(null)
const zoomedIn = ref(false)
function openZoom(img: ProductMedia | undefined) {
  if (!img || Date.now() - swipedAt < 350) return
  zoomImage.value = { src: img, alt: img.altText || product.value?.name || '' }
  zoomedIn.value = false
}
const writeReviewOpen = ref(false)
const reviewFilter = ref<'all' | 'photos' | number>('all')
const activePhotoModal = ref<string | null>(null)
const dialogContent = ref<HTMLElement | null>(null)
let previousFocus: HTMLElement | null = null
watch([sizeGuideOpen, activePhotoModal, zoomImage], async ([size, photo, zoom]) => {
  if (!import.meta.client) return
  if (size || photo) {
    previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    await nextTick()
    dialogContent.value?.querySelector<HTMLElement>('button')?.focus()
  } else {
    await nextTick()
    previousFocus?.focus()
    previousFocus = null
  }
})
function dialogKey(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    sizeGuideOpen.value = false
    activePhotoModal.value = null
    zoomImage.value = null
  }
  if (event.key !== 'Tab') return
  const controls = dialogContent.value?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], [tabindex="0"]')
  if (!controls?.length) return
  const first = controls[0]
  const last = controls[controls.length - 1]
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last?.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first?.focus()
  }
}


const reviewForm = reactive({
  reviewer_name: '',
  rating: 5,
  comment: '',
})
const reviewPhotoFile = ref<File | null>(null)
const reviewPhotoPreview = ref<string | null>(null)
const reviewSubmitting = ref(false)
const reviewSuccess = ref(false)
const reviewError = ref('')

watch(
  () => auth.userName,
  (name) => {
    if (name && !reviewForm.reviewer_name) {
      reviewForm.reviewer_name = name.split(/\s+/)[0] || ''
    }
  },
  { immediate: true }
)

const onPhotoSelected = (e: Event) => {
  const target = e.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return
  removeReviewPhoto()
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
    reviewError.value = 'Choose a JPEG, PNG or WebP image up to 5 MB.'
    target.value = ''
    return
  }
  reviewError.value = ''
  reviewPhotoFile.value = file
  reviewPhotoPreview.value = URL.createObjectURL(file)
}

const removeReviewPhoto = () => {
  reviewPhotoFile.value = null
  if (reviewPhotoPreview.value) {
    URL.revokeObjectURL(reviewPhotoPreview.value)
    reviewPhotoPreview.value = null
  }
}

onBeforeUnmount(removeReviewPhoto)

const submitReview = async () => {
  if (reviewSubmitting.value) return
  if (!reviewForm.reviewer_name.trim() || !reviewForm.comment.trim()) {
    reviewError.value = 'Please provide your name and review comment.'
    return
  }
  reviewSubmitting.value = true
  reviewError.value = ''
  try {
    const formData = new FormData()
    formData.append('reviewer_name', reviewForm.reviewer_name.trim())
    formData.append('rating', String(reviewForm.rating))
    formData.append('comment', reviewForm.comment.trim())
    if (reviewPhotoFile.value) {
      formData.append('photo', reviewPhotoFile.value)
    }

    await auth.apiFetch(`/products/${encodeURIComponent(slug.value)}/reviews`, {
      method: 'POST',
      body: formData,
    })

    reviewSuccess.value = true
    reviewForm.comment = ''
    removeReviewPhoto()
  } catch (err: any) {
    reviewError.value = err?.data?.message || 'Failed to submit review. Please try again.'
  } finally {
    reviewSubmitting.value = false
  }
}

const filteredReviews = computed(() => {
  const list = reviews.value
  if (reviewFilter.value === 'all') return list
  if (reviewFilter.value === 'photos') return list.filter((r: any) => Boolean(r.photo_url))
  return list.filter((r: any) => r.rating === reviewFilter.value)
})

// Add to Cart
const handleAddToCart = () => {
  if (isCustomFit.value && !customFitAvailable.value) {
    selectionError.value = 'Custom fitting is unavailable online right now.'
    return
  }
  if (chooseColorFirst.value) {
    focusSizeChoice()
    return
  }
  if (!selectedSize.value && !isCustomFit.value) {
    sizeError.value = true
    focusSizeChoice()
    return
  }
  sizeError.value = false

  if (!product.value || !activeVariant.value || isOutOfStock.value) {
    selectionError.value = 'Choose an available size and colour.'
    return
  }
  selectionError.value = ''
  let fitting: CustomFittingMeasurements | null = null
  if (isCustomFit.value) {
    try {
      fitting = measurementPayload(measurements, true)
      const missing = requiredMeasurementLabels(fitting, includeTrousers.value)
      if (missing.length) throw new Error(`Complete these measurements: ${missing.join(', ')}.`)
    } catch (error) {
      selectionError.value = error instanceof Error ? error.message : 'Check the measurements you entered.'
      document.getElementById('fit-shirt-length')?.focus()
      return
    }
  }

  cart.addProduct({
    productId: product.value.id,
    variantId: activeVariant.value.id,
    name: product.value.name,
    slug: product.value.slug,
    size: isCustomFit.value ? 'Custom Fit' : selectedSize.value,
    color: activeVariant.value.color || undefined,
    price: finalUnitPrice.value,
    image: pickMediaUrl(gallery.value[0] ?? primaryProductMedia(product.value), 'card'),
    quantity: isCustomFit.value ? 1 : quantity.value,
    customFitting: fitting,
  })

}

const productWhatsApp = computed(() => product.value
  ? whatsapp(`Hello K. Fabrics, I have a question about ${product.value.name}.`)
  : null)
</script>

<template>
  <div class="pdp-shell bg-brand-white min-h-screen">
    <!-- Loading State -->
    <div v-if="pending" class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-12">
        <div class="lg:col-span-7 space-y-4">
          <div class="aspect-[3/4] bg-brand-border/40 animate-pulse" />
        </div>
        <div class="lg:col-span-5 space-y-6">
          <div class="h-6 w-1/3 bg-brand-border/40 animate-pulse" />
          <div class="h-10 w-3/4 bg-brand-border/40 animate-pulse" />
          <div class="h-8 w-1/4 bg-brand-border/40 animate-pulse" />
          <div class="h-32 bg-brand-border/40 animate-pulse" />
        </div>
      </div>
    </div>

    <!-- Error / Not Found State -->
    <div v-else-if="!product" class="max-w-xl mx-auto text-center py-24 px-4">
      <div class="w-16 h-16 mx-auto text-brand-muted/40 mb-4">
        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" class="w-full h-full">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
        </svg>
      </div>
      <h1 class="font-serif text-2xl font-bold text-brand-charcoal mb-2">{{ notFound ? $tr("Item not found") : $tr("Could not load this item") }}</h1>
      <p class="text-sm text-brand-muted mb-6">{{ notFound ? $tr("This item may no longer be available.") : $tr("Try again in a moment.") }}</p>
      <button v-if="!notFound" type="button" class="inline-block px-5 py-3 me-3 border border-brand-charcoal" @click="refresh()">{{ $tr("Try again") }}</button>
      <NuxtLink
        to="/shop"
        class="inline-block px-8 py-3.5 bg-brand-charcoal text-white text-[13px] uppercase tracking-luxury hover:bg-brand-gold transition-colors"
      >
        {{ $tr("Return to Shop") }}
      </NuxtLink>
    </div>

    <!-- Product Detail Container -->
    <div v-else class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-3 pb-8 sm:pt-6 lg:py-12">
      <nav :aria-label="$tr('Breadcrumb')" class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-brand-muted mb-2 lg:mb-8">
        <NuxtLink to="/shop" class="inline-flex items-center gap-1 min-h-11 text-sm hover:underline">
          <span aria-hidden="true" class="lg:hidden">‹</span> {{ $tr("Shop") }}
        </NuxtLink>
        <template v-if="product.category">
          <span aria-hidden="true">/</span>
          <NuxtLink :to="`/shop?category=${product.category.slug}`" class="inline-flex items-center min-h-11 text-sm hover:underline">
            {{ $tr(product.category.name) }}
          </NuxtLink>
        </template>
        <span aria-hidden="true" class="hidden lg:inline">/</span>
        <span aria-current="page" class="sr-only lg:not-sr-only lg:max-w-full lg:truncate">{{ product.name }}</span>
      </nav>

      <!-- Heading and price are first for mobile shoppers and assistive technology.
           Desktop keeps the full gallery next to the buying information. -->
      <div class="pdp-grid grid gap-y-4 lg:gap-x-14 lg:gap-y-6">
        <header class="pdp-intro min-w-0 space-y-1.5 lg:space-y-4 lg:border-b lg:border-brand-border lg:pb-5">
          <p v-if="product.fabric_type || product.piece_type || (availableColors.length === 1 && selectedColorName)" class="text-[13px] uppercase tracking-wider text-brand-gold font-semibold">
            {{ [product.fabric_type, product.piece_type, availableColors.length === 1 ? selectedColorName : ''].filter(Boolean).join(' · ') }}
          </p>
          <h1 class="font-serif text-[1.65rem] sm:text-4xl font-bold text-brand-charcoal leading-tight break-words">{{ product.name }}</h1>
          <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1" aria-live="polite" aria-atomic="true">
            <span class="font-serif text-xl sm:text-3xl font-bold text-brand-charcoal">{{ showFrom ? $tr("From {arg0}", { arg0: formatPrice(finalUnitPrice) }) : formatPrice(finalUnitPrice) }}</span>
            <template v-if="compareAt !== undefined">
              <del class="text-brand-muted text-sm"><span class="sr-only">{{ $tr("Original price") }} </span>{{ formatPrice(compareAt) }}</del>
              <span class="bg-brand-charcoal text-white text-[13px] uppercase tracking-wider font-semibold px-2 py-0.5">{{ $tr("Sale") }}</span>
            </template>
            <span v-if="isCustomFit" class="text-xs text-brand-gold font-medium">{{ $tr("Includes") }} {{ formatPrice(customFitFee) }} {{ $tr("custom fitting") }}</span>
          </div>
        </header>

        <div class="pdp-gallery min-w-0">
          <!-- Desktop Layout: Vertical Stack of High-Res Images -->
          <div class="hidden lg:flex flex-col space-y-6">
            <button
              v-for="(img, idx) in gallery"
              :key="img.id ?? img.url"
              type="button"
              class="group relative block aspect-[3/4] w-full cursor-zoom-in overflow-hidden border border-brand-border bg-brand-cream text-start"
              :aria-label="$tr('Zoom in on photo {arg0}', { arg0: idx + 1 })"
              @click="openZoom(img)"
            >
              <ProductImage
                :src="img" :alt="img.altText || product.name" purpose="large"
                :width="720" :height="960" sizes="lg:55vw"
                :loading="idx === 0 ? 'eager' : 'lazy'"
                class="w-full h-full object-cover"
              />
              <span class="absolute bottom-3 end-3 inline-flex min-h-11 items-center gap-1.5 bg-white/90 px-3 text-sm font-medium text-brand-charcoal shadow-sm backdrop-blur-sm">
                <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v6m3-3H7" /></svg>
                {{ $tr("Zoom") }}
              </span>
            </button>
          </div>

          <!-- Mobile gallery supports touch and keyboard controls. -->
          <div class="lg:hidden">
            <div class="pdp-mobile-photo relative bg-brand-cream overflow-hidden border border-brand-border"
              @touchstart.passive="beginSwipe" @touchend.passive="endSwipe">
              <ProductImage
                :src="gallery[activeImageIndex]" :alt="gallery[activeImageIndex]?.altText || product.name" purpose="large"
                :width="600" :height="800" sizes="xs:95vw sm:95vw" loading="eager" fit="inside" fetchpriority="high"
                class="w-full h-full object-contain"
              />
              <button
                type="button"
                class="absolute inset-0 h-full w-full cursor-zoom-in"
                :aria-label="$tr('Zoom in on photo {arg0}', { arg0: activeImageIndex + 1 })"
                @click="openZoom(gallery[activeImageIndex])"
              />
              <span class="pointer-events-none absolute bottom-3 end-3 z-10 inline-flex min-h-11 items-center gap-1.5 bg-white/90 px-3 text-sm font-medium text-brand-charcoal shadow-sm backdrop-blur-sm">
                <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v6m3-3H7" /></svg>
                {{ $tr("Zoom") }}
              </span>

              <!-- Carousel Controls if multiple images -->
              <div
                v-if="gallery.length > 1"
                class="absolute inset-y-0 inset-x-2 z-10 flex items-center justify-between pointer-events-none"
              >
                <button
                  type="button" class="pointer-events-auto grid place-items-center min-w-11 min-h-11 bg-white/90 backdrop-blur-sm text-brand-charcoal hover:bg-white shadow"
                  :aria-label="$tr('Previous image')"
                  @click="activeImageIndex = (activeImageIndex - 1 + gallery.length) % gallery.length"
                >
                  <svg data-directional-icon class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
                <button
                  type="button" class="pointer-events-auto grid place-items-center min-w-11 min-h-11 bg-white/90 backdrop-blur-sm text-brand-charcoal hover:bg-white shadow"
                  :aria-label="$tr('Next image')"
                  @click="activeImageIndex = (activeImageIndex + 1) % gallery.length"
                >
                  <svg data-directional-icon class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              </div>

            </div>
            <p v-if="gallery.length > 1" aria-live="polite" aria-atomic="true" class="mt-1 text-center text-xs text-brand-muted">
              {{ $tr("Photo") }} {{ activeImageIndex + 1 }} {{ $tr("of") }} {{ gallery.length }}
            </p>
          </div>
        </div>

        <div id="product-options" class="pdp-buy min-w-0 scroll-mt-28">
          <div class="space-y-4 lg:space-y-6">
            <!-- Color Swatches (if available) -->
            <div v-if="displayedColors.length > 1" ref="colorSelector" tabindex="-1" class="space-y-1.5 lg:space-y-2.5">
              <div class="flex items-center justify-between">
                <span class="text-[13px] uppercase tracking-luxury text-brand-charcoal font-medium">
                  {{ $tr("Color:") }} <span class="font-semibold text-brand-charcoal">{{ selectedColor === null ? $tr('Choose a color') : selectedColorName || $tr('Colour not specified') }}</span>
                </span>
              </div>
              <p v-if="chooseColorFirst && selectedSize" class="text-sm">{{ $tr("Choose a color for size {arg0}.", { arg0: selectedSize }) }}</p>
              <div role="group" :aria-label="$tr('Colour')" class="flex flex-wrap items-center gap-2">
                <button
                  v-for="item in displayedColors"
                  :key="item.key"
                  data-color
                  type="button"
                  class="w-11 h-11 rounded-full border-2 transition-all p-1.5"
                  :class="[
                    selectedColor === item.key
                      ? 'border-brand-charcoal ring-2 ring-brand-charcoal/30'
                      : 'border-brand-border hover:border-brand-charcoal'
                  ]"
                  :title="item.color || $tr('Colour not specified')"
                  :aria-label="item.color || $tr('Colour not specified')"
                  :aria-pressed="selectedColor === item.key"
                  @click="selectColor(item.key)"
                >
                  <span
                    class="block w-full h-full rounded-full border border-black/10"
                    :style="{ backgroundColor: item.hex || '#FFFFFF' }"
                  />
                </button>
              </div>
            </div>

            <!-- Size Selector & Size Guide Trigger -->
            <div id="product-sizing" ref="sizeSelector" tabindex="-1" class="space-y-2 lg:space-y-3">
              <div class="flex items-center justify-between gap-2">
                <span class="text-[13px] uppercase tracking-luxury text-brand-charcoal font-medium">
                  {{ colorSizes.length ? $tr("Select size") : $tr("Sizing") }}
                </span>
                <button
                  type="button"
                  class="inline-flex items-center min-h-11 px-2 text-sm text-brand-charcoal underline underline-offset-4 hover:text-brand-gold transition-colors font-medium"
                  @click="sizeGuideOpen = true"
                >
                  {{ $tr("Size Guide") }}
                </button>
              </div>

              <!-- Sharp Size Boxes -->
              <div v-if="colorSizes.length" role="group" :aria-label="$tr('Select size')" class="pdp-size-grid grid gap-1 lg:gap-2">
                <button
                  v-for="size in colorSizes"
                  data-size
                  :key="size"
                  type="button"
                  class="min-h-11 px-1 py-1 text-sm font-medium uppercase border transition-colors flex flex-col items-center justify-center break-all"
                  :class="[
                    selectedSize === size && !isCustomFit
                      ? 'border-brand-charcoal bg-brand-charcoal text-white font-bold'
                      : isSizeAvailable(size)
                        ? 'border-brand-border bg-white text-brand-charcoal hover:border-brand-charcoal'
                        : 'border-brand-border bg-brand-cream/60 text-brand-muted hover:border-brand-charcoal'
                  ]"
                  :aria-pressed="selectedSize === size && !isCustomFit"
                  @click="selectSize(size)"
                >
                  <span>{{ size }}</span>
                  <span
                    v-if="!isSizeAvailable(size)"
                    class="text-xs leading-tight"
                    :class="[selectedSize === size && !isCustomFit ? 'text-amber-200' : 'text-amber-700 font-semibold']"
                  >
                    {{ selectedColor !== null && !getVariantForSize(size) ? $tr("Unavailable in this color") : $tr("Sold Out") }}
                  </span>
                </button>
              </div>

              <p v-if="!colorSizes.length && !customFitAvailable" role="status" class="text-sm">{{ $tr("This item is currently unavailable.") }}</p>
              <p v-if="variantUnavailable" role="status" class="text-sm">{{ $tr("This size is not available in this color. Choose another size or color.") }}</p>
              <p v-if="sizeError" role="alert" class="text-sm text-red-800 font-medium">
                {{ customFitAvailable ? $tr("Select a size or choose Custom Fit.") : $tr("Select a size before adding to bag.") }}
              </p>
            </div>

            <!-- Custom Fit Atelier Toggle -->
            <p v-if="customVariant && !customFitAvailable" class="border border-brand-border p-4 bg-brand-cream/40 text-sm">{{ $tr("Custom fitting is paused until verified bank-transfer payment is available. You can still choose an available ready-to-wear size.") }}</p>
            <div v-if="customFitAvailable" class="border border-brand-border p-4 bg-brand-cream/40 transition-colors">
              <div class="flex items-start justify-between">
                <div class="flex items-start space-x-3 rtl:space-x-reverse">
                  <input
                    id="custom-fit-checkbox"
                    v-model="isCustomFit"
                    @change="sizeError = false; selectionError = ''"
                    type="checkbox"
                    class="mt-0.5 accent-brand-charcoal cursor-pointer"
                    @click.stop
                  >
                  <div>
                    <label for="custom-fit-checkbox" class="font-serif text-sm font-bold text-brand-charcoal cursor-pointer flex items-center space-x-2 rtl:space-x-reverse">
                      <span>{{ $tr("Bespoke Custom Fit") }}</span>
                      <span class="text-xs font-sans font-semibold bg-brand-gold text-white px-2 py-0.5 tracking-luxury">
                        +{{ formatPrice(customFitFee) }}
                      </span>
                    </label>
                    <p class="text-sm text-brand-muted mt-1 leading-relaxed">
                      {{ $tr("Enter all shirt measurements and, for sets, trouser length and waist. Pancha and notes are optional. Unsent measurements are not saved when you reload.") }}
                    </p>
                  </div>
                </div>
              </div>

              <!-- Smooth Expandable Measurement Form -->
              <Transition
                enter-active-class="transition duration-300 ease-out"
                enter-from-class="opacity-0 -translate-y-2 max-h-0"
                enter-to-class="opacity-100 translate-y-0 max-h-[1000px]"
                leave-active-class="transition duration-200 ease-in"
                leave-from-class="opacity-100 translate-y-0 max-h-[1000px]"
                leave-to-class="opacity-0 -translate-y-2 max-h-0"
              >
                <div v-if="isCustomFit" class="mt-5 pt-4 border-t border-brand-border space-y-4">
                  <!-- Saved Profile Quick-Fill (if logged in and has profiles) -->
                  <div v-if="savedProfilesError" role="alert" class="space-y-2 border border-brand-border bg-brand-white p-3 text-sm">
                    <p>{{ $tr("We could not load your saved measurement profiles.") }}</p>
                    <button type="button" class="min-h-11 border border-brand-charcoal bg-white px-4 py-2 font-medium" :disabled="savedProfilesLoading" @click="loadSavedProfiles">{{ $tr("Try again") }}</button>
                  </div>
                  <p v-else-if="savedProfilesLoading" role="status" class="text-sm text-brand-muted">{{ $tr("Loading your saved measurement profiles…") }}</p>
                  <div v-if="savedProfiles.length > 0" class="bg-brand-white p-2.5 border border-brand-border/80">
                    <label class="text-[13px] uppercase tracking-luxury text-brand-gold font-bold block mb-1">
                      {{ $tr("Load Saved Measurement Profile") }}
                    </label>
                    <select
                      v-model="selectedSavedProfileId"
                      class="w-full min-h-11 bg-brand-cream/60 border border-brand-border px-3 py-2.5 text-base text-brand-charcoal focus:outline-none focus:border-brand-gold"
                      @change="selectedSavedProfileId && applySavedProfile(selectedSavedProfileId)"
                    >
                      <option :value="null">{{ $tr("-- Select a Profile --") }}</option>
                      <option v-for="prof in savedProfiles" :key="prof.id" :value="prof.id">
                        {{ prof.profile_name }} ({{ prof.unit }})
                      </option>
                    </select>
                  </div>

                  <!-- Measurement Unit Toggle -->
                  <div class="flex items-center justify-between">
                    <span class="text-[13px] uppercase tracking-luxury text-brand-charcoal font-semibold">
                      {{ $tr("Measurement Unit") }}
                    </span>
                    <div class="flex border border-brand-border bg-white text-xs">
                      <button
                        class="px-3 py-1 font-medium transition-colors"
                        :class="[measurementUnit === 'inches' ? 'bg-brand-charcoal text-white' : 'text-brand-charcoal hover:bg-brand-cream']"
                        :aria-pressed="measurementUnit === 'inches'"
                        @click="measurementUnit = 'inches'"
                      >
                        {{ $tr("Inches") }}
                      </button>
                      <button
                        class="px-3 py-1 font-medium transition-colors"
                        :class="[measurementUnit === 'cm' ? 'bg-brand-charcoal text-white' : 'text-brand-charcoal hover:bg-brand-cream']"
                        :aria-pressed="measurementUnit === 'cm'"
                        @click="measurementUnit = 'cm'"
                      >
                        {{ $tr("Centimeters") }}
                      </button>
                    </div>
                  </div>

                  <!-- Shirt Fields -->
                  <div>
                    <p class="text-[13px] uppercase tracking-luxury text-brand-gold font-semibold mb-2">
                      {{ $tr("Shirt Specifications (") }}{{ measurementUnit }})
                    </p>
                    <div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label for="fit-shirt-length" class="text-[13px] uppercase text-brand-muted block mb-0.5">{{ $tr("Length") }}</label>
                        <input dir="ltr"
                          id="fit-shirt-length"
                          v-model.number="measurements.shirt_length"
                          type="number"
                          min="0.01"
                          max="300"
                          step="0.01"
                          placeholder="e.g. 40"
                          class="w-full min-h-11 bg-white border border-brand-border px-3 py-2.5 text-base text-brand-charcoal focus:border-brand-gold focus:outline-none"
                        >
                      </div>
                      <div>
                        <label for="fit-shoulder" class="text-[13px] uppercase text-brand-muted block mb-0.5">{{ $tr("Shoulder") }}</label>
                        <input dir="ltr"
                          id="fit-shoulder"
                          v-model.number="measurements.shoulder"
                          type="number"
                          min="0.01"
                          max="300"
                          step="0.01"
                          placeholder="e.g. 14.5"
                          class="w-full min-h-11 bg-white border border-brand-border px-3 py-2.5 text-base text-brand-charcoal focus:border-brand-gold focus:outline-none"
                        >
                      </div>
                      <div>
                        <label for="fit-chest" class="text-[13px] uppercase text-brand-muted block mb-0.5">{{ $tr("Chest / Bust") }}</label>
                        <input dir="ltr"
                          id="fit-chest"
                          v-model.number="measurements.chest"
                          type="number"
                          min="0.01"
                          max="300"
                          step="0.01"
                          placeholder="e.g. 38"
                          class="w-full min-h-11 bg-white border border-brand-border px-3 py-2.5 text-base text-brand-charcoal focus:border-brand-gold focus:outline-none"
                        >
                      </div>
                      <div>
                        <label for="fit-waist" class="text-[13px] uppercase text-brand-muted block mb-0.5">{{ $tr("Waist") }}</label>
                        <input dir="ltr"
                          id="fit-waist"
                          v-model.number="measurements.waist"
                          type="number"
                          min="0.01"
                          max="300"
                          step="0.01"
                          placeholder="e.g. 34"
                          class="w-full min-h-11 bg-white border border-brand-border px-3 py-2.5 text-base text-brand-charcoal focus:border-brand-gold focus:outline-none"
                        >
                      </div>
                      <div>
                        <label for="fit-hips" class="text-[13px] uppercase text-brand-muted block mb-0.5">{{ $tr("Hips") }}</label>
                        <input dir="ltr"
                          id="fit-hips"
                          v-model.number="measurements.hips"
                          type="number"
                          min="0.01"
                          max="300"
                          step="0.01"
                          placeholder="e.g. 42"
                          class="w-full min-h-11 bg-white border border-brand-border px-3 py-2.5 text-base text-brand-charcoal focus:border-brand-gold focus:outline-none"
                        >
                      </div>
                      <div>
                        <label for="fit-sleeve-length" class="text-[13px] uppercase text-brand-muted block mb-0.5">{{ $tr("Sleeve") }}</label>
                        <input dir="ltr"
                          id="fit-sleeve-length"
                          v-model.number="measurements.sleeve_length"
                          type="number"
                          min="0.01"
                          max="300"
                          step="0.01"
                          placeholder="e.g. 21"
                          class="w-full min-h-11 bg-white border border-brand-border px-3 py-2.5 text-base text-brand-charcoal focus:border-brand-gold focus:outline-none"
                        >
                      </div>
                    </div>
                  </div>

                  <!-- Trouser Fields -->
                  <div v-if="includeTrousers">
                    <p class="text-[13px] uppercase tracking-luxury text-brand-gold font-semibold mb-2">
                      {{ $tr("Trouser / Shalwar (") }}{{ measurementUnit }})
                    </p>
                    <div class="grid grid-cols-3 gap-2.5">
                      <div>
                        <label for="fit-trouser-length" class="text-[13px] uppercase text-brand-muted block mb-0.5">{{ $tr("Length") }}</label>
                        <input dir="ltr"
                          id="fit-trouser-length"
                          v-model.number="measurements.trouser_length"
                          type="number"
                          min="0.01"
                          max="300"
                          step="0.01"
                          placeholder="e.g. 38"
                          class="w-full min-h-11 bg-white border border-brand-border px-3 py-2.5 text-base text-brand-charcoal focus:border-brand-gold focus:outline-none"
                        >
                      </div>
                      <div>
                        <label for="fit-trouser-waist" class="text-[13px] uppercase text-brand-muted block mb-0.5">{{ $tr("Waist") }}</label>
                        <input dir="ltr"
                          id="fit-trouser-waist"
                          v-model.number="measurements.trouser_waist"
                          type="number"
                          min="0.01"
                          max="300"
                          step="0.01"
                          placeholder="e.g. 32"
                          class="w-full min-h-11 bg-white border border-brand-border px-3 py-2.5 text-base text-brand-charcoal focus:border-brand-gold focus:outline-none"
                        >
                      </div>
                      <div>
                        <label for="fit-pancha" class="text-[13px] uppercase text-brand-muted block mb-0.5">{{ $tr("Pancha") }}</label>
                        <input dir="ltr"
                          id="fit-pancha"
                          v-model.number="measurements.pancha"
                          type="number"
                          min="0.01"
                          max="300"
                          step="0.01"
                          placeholder="e.g. 6.5"
                          class="w-full min-h-11 bg-white border border-brand-border px-3 py-2.5 text-base text-brand-charcoal focus:border-brand-gold focus:outline-none"
                        >
                      </div>
                    </div>
                  </div>

                  <!-- Extra Notes -->
                  <div>
                    <label for="fitting-notes" class="text-[13px] uppercase text-brand-muted block mb-1">{{ $tr("Special Tailoring Instructions (optional)") }}</label>
                    <textarea
                      id="fitting-notes"
                      v-model="measurements.special_instructions"
                      rows="2"
                      :placeholder="$tr('e.g. Boat neckline, bell sleeves, loose silhouette...')"
                      class="w-full bg-white border border-brand-border px-3 py-2 text-xs text-brand-charcoal focus:border-brand-gold focus:outline-none"
                    />
                  </div>
                </div>
              </Transition>
            </div>

            <p v-if="selectionError" role="alert" class="text-red-800">{{ $tr(selectionError) }}</p>

            <!-- Quantity (ready-to-wear), capped by the chosen size's stock -->
            <div v-if="!isOutOfStock && (colorSizes.length || customFitAvailable)" class="space-y-1.5">
              <span id="quantity-label" class="text-[13px] uppercase tracking-luxury text-brand-charcoal font-medium">{{ $tr("Quantity") }}</span>
              <div v-if="!isCustomFit" class="flex flex-wrap items-center gap-3">
                <div class="flex items-center border border-brand-border" role="group" aria-labelledby="quantity-label">
                  <button type="button" class="min-h-11 min-w-11 px-2 text-lg" :disabled="quantity <= 1" :aria-label="$tr('Decrease quantity')" @click="setQuantity(quantity - 1)">−</button>
                  <input
                    dir="ltr" :value="quantity" type="number" inputmode="numeric" min="1" :max="maxQuantity"
                    class="w-14 border-x border-brand-border py-2 text-center text-base font-semibold"
                    :aria-label="$tr('Quantity')"
                    @change="setQuantity(Number(($event.target as HTMLInputElement).value))"
                  >
                  <button type="button" class="min-h-11 min-w-11 px-2 text-lg" :disabled="quantity >= maxQuantity" :aria-label="$tr('Increase quantity')" @click="setQuantity(quantity + 1)">+</button>
                </div>
                <p v-if="activeVariant" class="text-sm text-brand-muted" aria-live="polite">
                  {{ quantity }} × {{ formatPrice(finalUnitPrice) }} = <strong class="text-brand-charcoal">{{ formatPrice(finalUnitPrice * quantity) }}</strong>
                </p>
              </div>
              <p v-if="isCustomFit" class="text-sm text-brand-muted">{{ $tr("One custom-fit garment per measurement set. Add it again for another set.") }}</p>
              <p v-else-if="activeVariant && quantity >= maxQuantity" role="status" class="text-sm font-medium text-brand-charcoal">{{ $tr("That is the maximum available for this size right now.") }}</p>
            </div>

            <!-- Actions: ADD TO BAG / NOTIFY ME & VERIFIED SUPPORT -->
            <div class="space-y-3 pt-2">
              <!-- Out of Stock Back-in-Stock Alert Box -->
              <div
                v-if="isOutOfStock"
                id="stock-alert-section"
                class="p-4 bg-brand-cream border border-brand-border space-y-3 transition-all"
              >
                <div class="flex items-center space-x-2 rtl:space-x-reverse text-brand-charcoal">
                  <svg class="w-4 h-4 text-brand-gold shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                  </svg>
                  <p class="text-xs font-semibold uppercase tracking-luxury text-brand-charcoal">
                    {{ $tr("Size") }} {{ selectedSize }} {{ $tr("is Currently Sold Out") }}
                  </p>
                </div>
                <p v-if="!restockAlertsEnabled" class="text-sm text-brand-muted">{{ $tr("Choose another size or") }} <NuxtLink to="/shop" class="underline">{{ $tr("browse similar pieces") }}</NuxtLink>.</p>
                <p v-else class="text-sm text-brand-muted leading-relaxed">
                  {{ $tr("Leave your email so the store team can contact you about this size if it returns. This does not reserve stock.") }}
                </p>

                <div v-if="restockAlertsEnabled && stockAlertSuccess" role="status" class="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center space-x-2 rtl:space-x-reverse">
                  <svg class="w-4 h-4 text-emerald-600 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
                  </svg>
                  <span>{{ $tr("Request saved for the store team.") }}</span>
                </div>

                <form v-else-if="restockAlertsEnabled" class="flex flex-col sm:flex-row gap-2" @submit.prevent="handleStockAlert">
                  <input dir="ltr"
                    v-model="stockAlertContact"
                    :aria-label="$tr('Email address for restock')"
                    type="email" autocomplete="email" maxlength="254"
                    :placeholder="$tr('Email address')"
                    required
                    class="flex-1 min-w-0 bg-white border border-brand-border px-3 py-2.5 text-xs text-brand-charcoal placeholder-brand-muted focus:outline-none focus:border-brand-gold"
                  >
                  <button
                    type="submit"
                    :disabled="stockAlertLoading"
                    class="px-5 py-2.5 bg-brand-charcoal hover:bg-brand-gold text-white text-[13px] uppercase tracking-luxury font-medium transition-colors disabled:opacity-50 shrink-0"
                  >
                    {{ stockAlertLoading ? $tr("Saving…") : $tr("Request restock email") }}
                  </button>
                </form>
                <p v-if="restockAlertsEnabled && stockAlertError" role="alert" class="text-sm text-red-800">
                  {{ $tr(stockAlertError) }}
                </p>
              </div>

              <!-- Standard Add to Bag (When in stock) -->
              <button
                v-else-if="colorSizes.length || customVariant"
                class="w-full min-h-12 py-4 bg-brand-charcoal text-white text-sm uppercase tracking-luxury font-semibold hover:bg-brand-gold transition-colors duration-300 shadow-md flex items-center justify-center space-x-2 rtl:space-x-reverse"
                @click="handleAddToCart"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
                </svg>
                <span>{{ activeVariant ? $tr("Add to Bag") : chooseColorFirst ? $tr("Choose a color") : $tr("Choose a size") }}</span>
              </button>

              <a
                v-if="productWhatsApp"
                :href="productWhatsApp"
                target="_blank"
                rel="noopener noreferrer"
                class="w-full min-h-12 py-3.5 border border-[#25D366] text-brand-charcoal hover:bg-[#25D366] hover:text-white text-sm uppercase tracking-luxury font-semibold transition-colors duration-200 flex items-center justify-center space-x-2 rtl:space-x-reverse"
              >
                <svg class="w-4 h-4 fill-[#25D366] group-hover:fill-white" viewBox="0 0 24 24">
                  <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.711 2.592 2.654-.696c1.002.547 1.799.821 2.806.821h.005c3.18 0 5.767-2.586 5.768-5.766.001-3.182-2.585-5.77-5.773-5.771zm3.392 8.244c-.144.405-.837.774-1.17.824-.312.045-.69.058-1.12-.08-.415-.133-.94-.317-1.616-.615-1.396-.616-2.298-2.025-2.368-2.118-.07-.093-.568-.756-.568-1.442s.36-1.025.488-1.164c.129-.139.281-.174.375-.174s.188.005.27.009c.087.004.204-.033.319.245.12.289.41 1.002.446 1.075.036.073.06.158.01.255-.05.097-.075.158-.15.244-.075.086-.157.192-.224.258-.075.074-.153.155-.066.305.087.15.387.638.83 1.032.571.508 1.052.665 1.202.739.15.074.238.065.326-.036.088-.101.376-.438.476-.588.1-.15.2-.125.337-.074.137.051.874.412 1.024.487.15.075.25.112.287.175.037.063.037.367-.107.772zM12 2C6.477 2 2 6.477 2 12c0 1.891.526 3.66 1.439 5.174L2 22l4.981-1.306C8.423 21.547 10.15 22 12 22c5.523 0 10-4.477 10-10S17.523 2 12 2z"/>
                </svg>
                <span>{{ $tr("Ask about this item on WhatsApp") }}</span>
              </a>

              <!-- Save to Wishlist Toggle Button -->
              <button
                type="button"
                class="w-full min-h-12 py-3 border border-brand-border text-brand-charcoal hover:border-brand-charcoal text-sm uppercase tracking-luxury font-semibold transition-colors flex items-center justify-center space-x-2 rtl:space-x-reverse"
                @click="handleToggleWishlist"
              >
                <svg
                  class="w-4 h-4 transition-colors"
                  :class="[isInWishlist ? 'fill-brand-gold text-brand-gold' : 'fill-none stroke-current']"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                </svg>
                <span>{{ isInWishlist ? $tr("Saved in Wishlist") : $tr("Add to Wishlist") }}</span>
              </button>
            </div>

            <div class="flex flex-wrap gap-x-5 gap-y-2 text-sm">
              <NuxtLink to="/policies/shipping" class="underline underline-offset-4">{{ $tr("Delivery estimates") }}</NuxtLink>
              <NuxtLink to="/policies/returns" class="underline underline-offset-4">{{ isCustomFit ? $tr("Custom order policy") : $tr("Ready-to-wear returns and exchanges") }}</NuxtLink>
            </div>

            <!-- Delivery estimate: locked dispatch/delivery/custom-fit timings -->
            <div class="border border-brand-border bg-brand-cream/60 p-4 text-sm leading-relaxed">
              <h2 class="mb-1 font-serif text-base font-bold">{{ $tr("Delivery estimate") }}</h2>
              <p>{{ $tr("Ready-to-wear orders are dispatched in 1–3 working days and delivered in 2–5 days. Custom fit stitching takes 7–10 working days after your advance payment is verified.") }}</p>
              <p class="mt-1 font-medium">{{ $tr("Delivery is a flat Rs. 300 on every order.") }}</p>
            </div>

            <!-- Collapsible Luxury Accordions -->
            <div class="border-t border-brand-border divide-y divide-brand-border pt-4">
              <!-- 1. Fabric & Product Details -->
              <div class="py-4">
                <button
                  class="w-full flex items-center justify-between text-start"
                  :aria-expanded="activeAccordions.details" aria-controls="pdp-details"
                  @click="toggleAccordion('details')"
                >
                  <span class="font-serif text-sm font-semibold uppercase tracking-luxury text-brand-charcoal">
                    {{ $tr("Fabric & Product Details") }}
                  </span>
                  <span class="text-brand-charcoal font-serif text-lg leading-none">
                    {{ activeAccordions.details ? '−' : '+' }}
                  </span>
                </button>
                <div id="pdp-details" v-show="activeAccordions.details" class="pt-3 text-sm text-brand-muted leading-relaxed space-y-2">
                  <ProductDescription :description="product.description" />
                  <p v-if="product.fit_notes" class="whitespace-pre-line"><strong>{{ $tr("Fit:") }}</strong> {{ product.fit_notes }}</p>
                  <ul class="list-disc ps-4 space-y-1 text-brand-charcoal">
                    <li><strong class="font-medium">{{ $tr("Fabric:") }}</strong> {{ product.fabric_type }}</li>
                    <li v-if="product.piece_type"><strong class="font-medium">{{ $tr("Pieces:") }}</strong> {{ product.piece_type }}</li>
                    <li v-if="product.category"><strong class="font-medium">{{ $tr("Category:") }}</strong> {{ $tr(product.category.name) }}</li>
                  </ul>
                </div>
              </div>

              <!-- 2. Delivery & Exchange Policy -->
              <div class="py-4">
                <button
                  class="w-full flex items-center justify-between text-start"
                  :aria-expanded="activeAccordions.delivery" aria-controls="pdp-delivery"
                  @click="toggleAccordion('delivery')"
                >
                  <span class="font-serif text-sm font-semibold uppercase tracking-luxury text-brand-charcoal">
                    {{ $tr("Delivery & Exchange Policy") }}
                  </span>
                  <span class="text-brand-charcoal font-serif text-lg leading-none">
                    {{ activeAccordions.delivery ? '−' : '+' }}
                  </span>
                </button>
                <div id="pdp-delivery" v-show="activeAccordions.delivery" class="pt-3 text-sm text-brand-muted leading-relaxed space-y-2">
                  <p>{{ $tr("Ready-to-wear orders are dispatched in 1–3 working days and delivered in 2–5 days. Custom fit stitching takes 7–10 working days after your advance payment is verified.") }} {{ $tr("Check the") }} <NuxtLink to="/policies/shipping" class="underline">{{ $tr("delivery policy") }}</NuxtLink>.</p>
                  <p>{{ $tr("See the") }} <NuxtLink to="/policies/returns" class="underline">{{ $tr("exchange policy") }}</NuxtLink> {{ $tr("for garment condition and custom-order eligibility.") }}</p>
                </div>
              </div>

              <!-- 3. Care Instructions -->
              <div class="py-4">
                <button
                  class="w-full flex items-center justify-between text-start"
                  :aria-expanded="activeAccordions.care" aria-controls="pdp-care"
                  @click="toggleAccordion('care')"
                >
                  <span class="font-serif text-sm font-semibold uppercase tracking-luxury text-brand-charcoal">
                    {{ $tr("Care Instructions") }}
                  </span>
                  <span class="text-brand-charcoal font-serif text-lg leading-none">
                    {{ activeAccordions.care ? '−' : '+' }}
                  </span>
                </button>
                <div id="pdp-care" v-show="activeAccordions.care" class="pt-3 text-sm text-brand-muted leading-relaxed space-y-1.5">
                  <p v-if="product.care_instructions" class="whitespace-pre-line">{{ product.care_instructions }}</p>
                  <p v-else>{{ $tr("Follow the care label supplied with the garment.") }}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ================= SECTION: Verified Product Reviews & Customer Fits ================= -->
      <section id="reviews-section" class="mt-16 pt-12 border-t border-brand-border">
        <!-- Section Header & Rating Summary -->
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-8 pb-10 border-b border-brand-border/60">
          <div>
            <span class="text-[13px] uppercase tracking-luxury text-brand-gold font-semibold block mb-1">
              {{ $tr("Storefront Feedback & Transparency") }}
            </span>
            <h2 class="font-serif text-2xl sm:text-3xl text-brand-charcoal">
              {{ $tr("Customer Reviews & Fits") }}
            </h2>
          </div>

          <!-- Overall Rating Metrics -->
          <div class="flex items-center gap-6">
            <div class="text-center">
              <span class="font-serif text-4xl font-bold text-brand-charcoal block leading-none">
                {{ reviewsMeta.total_reviews && reviewsMeta.average_rating !== null ? Number(reviewsMeta.average_rating).toFixed(1) : '—' }}
              </span>
              <div v-if="reviewsMeta.total_reviews" class="flex items-center justify-center space-x-1 rtl:space-x-reverse my-1 text-brand-gold text-sm" aria-hidden="true">
                <span v-for="star in 5" :key="star">
                  {{ star <= Math.round(reviewsMeta.average_rating || 0) ? '★' : '☆' }}
                </span>
              </div>
              <span class="text-[13px] text-brand-muted block">
                {{ reviewsMeta.total_reviews }} {{ reviewsMeta.total_reviews === 1 ? $tr("Review") : $tr("Reviews") }}
              </span>
            </div>

            <!-- Distribution Progress Bars -->
            <div class="w-44 sm:w-56 space-y-1 text-xs">
              <div v-for="star in [5, 4, 3, 2, 1]" :key="star" class="flex items-center space-x-2 rtl:space-x-reverse text-[13px]">
                <span class="w-3 text-brand-muted font-medium">{{ star }}</span>
                <span class="text-brand-gold text-xs">★</span>
                <div class="flex-1 h-1.5 bg-brand-cream border border-brand-border overflow-hidden">
                  <div
                    class="h-full bg-brand-gold"
                    :style="{
                      width: reviewsMeta.total_reviews > 0
                        ? `${((reviewsMeta.distribution?.[star] || 0) / reviewsMeta.total_reviews) * 100}%`
                        : '0%'
                    }"
                  />
                </div>
                <span class="w-5 text-end text-brand-muted text-xs">
                  {{ reviewsMeta.distribution?.[star] || 0 }}
                </span>
              </div>
            </div>

            <!-- Write a Review Button -->
            <button
              type="button"
              class="hidden sm:inline-flex items-center px-6 py-3 bg-brand-charcoal hover:bg-brand-gold text-white text-[13px] uppercase tracking-luxury font-medium transition-colors shrink-0"
              @click="writeReviewOpen = !writeReviewOpen"
            >
              <span>{{ writeReviewOpen ? $tr("Close Form") : $tr("Write a Review") }}</span>
            </button>
          </div>

          <!-- Mobile Write Review Button -->
          <button
            type="button"
            class="sm:hidden w-full py-3 bg-brand-charcoal text-white text-[13px] uppercase tracking-luxury font-medium"
            @click="writeReviewOpen = !writeReviewOpen"
          >
            {{ writeReviewOpen ? $tr("Close Form") : $tr("Write a Review") }}
          </button>
        </div>

        <!-- Slide-Down "Write a Review" Form -->
        <Transition
          enter-active-class="transition duration-300 ease-out"
          enter-from-class="opacity-0 -translate-y-4"
          enter-to-class="opacity-100 translate-y-0"
          leave-active-class="transition duration-200 ease-in"
          leave-from-class="opacity-100 translate-y-0"
          leave-to-class="opacity-0 -translate-y-4"
        >
          <div
            v-if="writeReviewOpen"
            class="my-8 p-6 sm:p-8 bg-brand-cream/50 border border-brand-gold/40 max-w-3xl mx-auto shadow-sm"
          >
            <div class="flex items-center justify-between pb-4 mb-4 border-b border-brand-border/60">
              <h3 class="font-serif text-lg font-bold text-brand-charcoal uppercase tracking-luxury">
                {{ $tr("Share Your Experience") }}
              </h3>
              <span class="text-xs text-brand-gold uppercase tracking-wider font-semibold">
                {{ $tr("Customer Fit & Fabric Review") }}
              </span>
            </div>

            <!-- Success Alert -->
            <div
              v-if="reviewSuccess"
              role="status"
              class="p-4 bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs flex items-center space-x-3 rtl:space-x-reverse mb-4"
            >
              <svg class="w-5 h-5 text-emerald-600 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
              </svg>
              <span>{{ $tr("Thank you. Your review has been submitted for moderation.") }}</span>
            </div>

            <form v-else class="space-y-4" @submit.prevent="submitReview">
              <!-- Rating Selector -->
              <div>
                <p id="rating-label" class="block text-[13px] uppercase tracking-luxury text-brand-charcoal font-medium mb-1.5">
                  {{ $tr("Rating (1 to 5 Stars) *") }}
                </p>
                <div role="group" aria-labelledby="rating-label" class="flex flex-wrap items-center gap-2">
                  <button
                    v-for="star in 5"
                    :key="star"
                    type="button"
                    class="grid h-11 w-11 place-items-center text-3xl transition-transform hover:scale-110"
                    :class="[star <= reviewForm.rating ? 'text-brand-gold' : 'text-gray-300']"
                    :aria-label="$tr('Rate {arg0} out of 5', { arg0: star })"
                    :aria-pressed="reviewForm.rating === star"
                    @click="reviewForm.rating = star"
                  >
                    ★
                  </button>
                  <span class="ms-2 text-xs text-brand-muted font-medium">
                    {{ reviewForm.rating }} {{ $tr("of 5 Stars") }}
                  </span>
                </div>
              </div>

              <div>
                <label for="reviewer-name" class="block text-[13px] uppercase tracking-luxury text-brand-charcoal font-medium mb-1">{{ $tr("Display name *") }}</label>
                <input id="reviewer-name" v-model="reviewForm.reviewer_name" type="text" maxlength="255" required class="w-full min-h-11 bg-white border border-brand-border px-3 py-3 text-base">
                <p class="mt-1 text-xs text-brand-muted">{{ $tr("Your display name will appear publicly if your review is approved.") }}</p>
              </div>

              <!-- Comment -->
              <div>
                <label for="review-comment" class="block text-[13px] uppercase tracking-luxury text-brand-charcoal font-medium mb-1">
                  {{ $tr("Your Review / Fit Feedback *") }}
                </label>
                <textarea
                  id="review-comment" v-model="reviewForm.comment"
                  rows="4"
                  required
                  :placeholder="$tr('How did the fabric feel? How was the bespoke stitching, drape, and sizing? Share your honest thoughts...')"
                  class="w-full bg-white border border-brand-border px-3 py-3 text-base text-brand-charcoal focus:outline-none focus:border-brand-gold"
                />
              </div>

              <!-- Customer Photo Upload -->
              <div>
                <label for="review-photo" class="block text-[13px] uppercase tracking-luxury text-brand-charcoal font-medium mb-1">
                  {{ $tr("Upload Fit Photo") }} <span class="text-brand-muted lowercase text-xs">{{ $tr("(optional, see your dress on our storefront)") }}</span>
                </label>
                <div class="flex items-center space-x-4 rtl:space-x-reverse">
                  <input
                    id="review-photo" type="file"
                    accept="image/jpeg,image/png,image/webp"
                    class="min-w-0 max-w-full text-xs text-brand-charcoal file:me-3 file:py-2 file:px-4 file:border-0 file:text-xs file:uppercase file:tracking-luxury file:bg-brand-charcoal file:text-white hover:file:bg-brand-gold file:transition-colors file:cursor-pointer"
                    @change="onPhotoSelected"
                  >
                  <div v-if="reviewPhotoPreview" class="relative w-12 h-16 border border-brand-border overflow-hidden">
                    <img :src="reviewPhotoPreview" :alt="$tr('Preview')" class="w-full h-full object-cover">
                    <button
                      type="button"
                      class="absolute -top-3 -end-3 grid h-11 w-11 place-items-center rounded-full bg-red-700 text-white text-base shadow"
                      :title="$tr('Remove image')"
                      @click="removeReviewPhoto"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              </div>

              <p v-if="reviewError" class="text-xs text-red-600">
                {{ $tr(reviewError) }}
              </p>

              <!-- Form Submit -->
              <div class="pt-2 flex justify-end space-x-3 rtl:space-x-reverse">
                <button
                  type="button"
                  class="px-5 py-2 text-[13px] uppercase tracking-luxury text-brand-muted hover:text-brand-charcoal"
                  @click="writeReviewOpen = false"
                >
                  {{ $tr("Cancel") }}
                </button>
                <button
                  type="submit"
                  :disabled="reviewSubmitting"
                  class="px-8 py-2.5 bg-brand-charcoal hover:bg-brand-gold text-white text-[13px] uppercase tracking-luxury font-medium transition-colors disabled:opacity-50"
                >
                  {{ reviewSubmitting ? $tr("Submitting...") : $tr("Post review") }}
                </button>
              </div>
            </form>
          </div>
        </Transition>

        <div v-if="reviewsError && !reviewsPending" role="alert" class="mx-auto my-8 max-w-md space-y-3 border border-brand-border p-6 text-center">
          <p class="text-base">{{ $tr("We could not load reviews just now. This does not mean there are none.") }}</p>
          <button type="button" class="min-h-11 border border-brand-charcoal bg-white px-5 py-2.5 text-sm font-medium" @click="refreshReviews()">{{ $tr("Try again") }}</button>
        </div>
        <p v-else-if="reviewsPending" role="status" class="my-6 text-sm text-brand-muted">{{ $tr("Loading reviews…") }}</p>

        <!-- Filter Chips Bar -->
        <div v-if="!reviewsError" class="flex flex-wrap items-center gap-2 my-6">
          <button
            type="button"
            class="min-h-11 px-4 py-2 rounded-full text-sm transition-all border"
            :class="[reviewFilter === 'all' ? 'bg-brand-charcoal text-white border-brand-charcoal font-semibold' : 'bg-brand-cream border-brand-border text-brand-charcoal hover:border-brand-charcoal']"
            @click="reviewFilter = 'all'"
          >
            {{ $tr("All Reviews (") }}{{ reviews.length }})
          </button>
          <button
            type="button"
            class="min-h-11 px-4 py-2 rounded-full text-sm transition-all border inline-flex items-center space-x-1 rtl:space-x-reverse"
            :class="[reviewFilter === 'photos' ? 'bg-brand-charcoal text-white border-brand-charcoal font-semibold' : 'bg-brand-cream border-brand-border text-brand-charcoal hover:border-brand-charcoal']"
            @click="reviewFilter = 'photos'"
          >
            <span>{{ $tr("📷 With Customer Photos") }}</span>
            <span class="text-xs opacity-80">({{ reviews.filter((r: any) => Boolean(r.photo_url)).length }})</span>
          </button>
          <button
            v-for="st in [5, 4, 3]"
            :key="st"
            type="button"
            class="min-h-11 px-4 py-2 rounded-full text-sm transition-all border"
            :class="[reviewFilter === st ? 'bg-brand-charcoal text-white border-brand-charcoal font-semibold' : 'bg-brand-cream border-brand-border text-brand-charcoal hover:border-brand-charcoal']"
            @click="reviewFilter = st"
          >
            {{ st }} {{ $tr("Stars (") }}{{ reviews.filter((r: any) => r.rating === st).length }})
          </button>
        </div>

        <!-- Reviews Grid -->
        <div v-if="!reviewsError && filteredReviews.length > 0" class="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4">
          <div
            v-for="rev in filteredReviews"
            :key="rev.id"
            class="bg-brand-cream/30 border border-brand-border/70 p-6 flex flex-col justify-between"
          >
            <div>
              <div class="flex items-start justify-between mb-3">
                <div>
                  <div class="flex items-center space-x-2 rtl:space-x-reverse">
                    <h3 class="font-serif text-sm font-semibold text-brand-charcoal">
                      {{ rev.reviewer_name }}
                    </h3>
                    <span
                      v-if="isVerifiedReview(rev)"
                      class="inline-flex items-center space-x-1 rtl:space-x-reverse text-[13px] uppercase tracking-wider font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5"
                    >
                      <svg class="w-3 h-3 text-emerald-600" fill="currentColor" viewBox="0 0 20 20">
                        <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd" />
                      </svg>
                      <span>{{ $tr("Verified Buyer") }}</span>
                    </span>
                  </div>
                  <span class="text-xs text-brand-muted block mt-0.5">
                    {{ new Date(rev.created_at).toLocaleDateString('en-PK', { year: 'numeric', month: 'short', day: 'numeric' }) }}
                  </span>
                </div>

                <div class="flex items-center text-brand-gold text-xs">
                  <span v-for="s in 5" :key="s">
                    {{ s <= rev.rating ? '★' : '☆' }}
                  </span>
                </div>
              </div>

              <p class="text-sm text-brand-charcoal leading-relaxed whitespace-pre-line mb-4 font-sans">
                {{ rev.comment }}
              </p>
            </div>

            <!-- Customer Fit Photo Thumbnail -->
            <div v-if="rev.photo_url" class="pt-2 border-t border-brand-border/40 flex items-center space-x-3 rtl:space-x-reverse">
              <button
                type="button"
                class="group relative w-16 h-20 bg-brand-cream border border-brand-border overflow-hidden shrink-0 cursor-pointer focus:outline-none"
                :title="$tr('Click to view customer photo')"
                @click="activePhotoModal = rev.photo_url"
              >
                <ProductImage
                  :src="rev.photo_url"
                  :alt="$tr('Fit photo by {arg0}', { arg0: rev.reviewer_name })"
                  purpose="thumb" :width="64" :height="80" sizes="64px"
                  class="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300"
                />
                <div class="absolute inset-0 bg-black/20 group-hover:bg-transparent transition-colors flex items-center justify-center">
                  <svg class="w-4 h-4 text-white opacity-80" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </div>
              </button>
              <div class="text-[13px] text-brand-muted">
                <span class="font-medium text-brand-charcoal block">{{ $tr("Customer Fit Photo") }}</span>
                <span>{{ $tr("Click image to view in full resolution") }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- No Reviews in Filter State -->
        <div v-else-if="!reviewsError && !reviewsPending" class="py-12 text-center bg-brand-cream/20 border border-brand-border/50">
          <p class="font-serif text-brand-charcoal text-base mb-1">
            {{ $tr("No customer reviews match this filter.") }}
          </p>
          <p class="text-xs text-brand-muted mb-4">
            {{ $tr("Be the first to share your fitting experience with other shoppers.") }}
          </p>
          <button
            type="button"
            class="px-5 py-2 bg-brand-charcoal text-white text-[13px] uppercase tracking-luxury font-medium"
            @click="writeReviewOpen = true"
          >
            {{ $tr("Write a Review") }}
          </button>
        </div>
      </section>

      <!-- ================= SECTION: You May Also Like (Related Products) ================= -->
      <section v-if="relatedProducts.length > 0 || relatedError" class="mt-16 pt-12 border-t border-brand-border">
        <div class="flex items-center justify-between mb-8">
          <div>
            <span class="text-[13px] uppercase tracking-luxury text-brand-gold font-semibold block mb-1">
              {{ $tr("Curated Complements") }}
            </span>
            <h2 class="font-serif text-2xl sm:text-3xl text-brand-charcoal">
              {{ $tr("You May Also Like") }}
            </h2>
          </div>
          <NuxtLink
            to="/shop"
            class="text-xs font-semibold text-brand-charcoal hover:text-brand-gold transition-colors flex items-center space-x-1 rtl:space-x-reverse uppercase tracking-luxury"
          >
            <span>{{ $tr("View All") }}</span>
            <svg data-directional-icon class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
            </svg>
          </NuxtLink>
        </div>

        <div v-if="relatedError && !relatedPending" role="alert" class="max-w-md space-y-3 border border-brand-border p-6">
          <p class="text-base">{{ $tr("We could not load similar pieces just now.") }}</p>
          <button type="button" class="min-h-11 border border-brand-charcoal bg-white px-5 py-2.5 text-sm font-medium" @click="refreshRelated()">{{ $tr("Try again") }}</button>
        </div>
        <div v-else class="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6">
          <ProductCard
            v-for="rel in relatedProducts"
            :key="rel.id"
            :product="rel"
          />
        </div>
      </section>

      <!-- ================= SECTION: Recently Viewed Products ================= -->
      <RecentlyViewed :exclude-id="product.id" layout="grid" />
    </div>

    <!-- Mobile Sticky Bottom Action Bar -->
    <div v-if="!pending && product && !error && (colorSizes.length || customFitAvailable)" class="pdp-sticky-buy lg:hidden fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur-md border-t border-brand-border p-3 z-30 flex items-center gap-2 shadow-2xl">
      <div class="flex-1">
        <p class="text-[13px] text-brand-muted leading-tight">{{ isCustomFit ? $tr("Custom fit") : selectedSize ? $tr("Size {arg0}", { arg0: selectedSize }) : $tr("Select a size") }}<span v-if="!isCustomFit && quantity > 1"> · × {{ quantity }}</span></p>
        <p class="font-serif text-lg font-bold text-brand-charcoal leading-tight">
          {{ showFrom ? $tr("From {arg0}", { arg0: formatPrice(finalUnitPrice) }) : formatPrice(finalUnitPrice * (isCustomFit ? 1 : quantity)) }}
        </p>
      </div>

      <div v-if="isOutOfStock" class="flex-1">
        <button
          v-if="restockAlertsEnabled"
          class="w-full py-3 bg-brand-gold hover:bg-brand-charcoal text-white text-[13px] uppercase tracking-luxury font-medium transition-colors"
          @click="scrollToStockAlert"
        >
          {{ $tr("Request restock") }}
        </button>
        <button v-else type="button" class="w-full py-3 border border-brand-charcoal text-[13px] uppercase tracking-luxury font-medium" @click="focusSizeChoice">{{ $tr("See other sizes") }}</button>
      </div>
      <button
        v-else
        type="button"
        class="flex-1 min-h-12 px-2 py-3 bg-brand-charcoal text-white text-sm uppercase tracking-wider font-semibold"
        @click="activeVariant ? handleAddToCart() : focusSizeChoice()"
      >
        {{ activeVariant ? $tr("Add to Bag") : chooseColorFirst ? $tr("Choose a color") : $tr("Choose a size") }}
      </button>
    </div>

    <!-- Fabric close-up zoom: tap/click the photo to enlarge, tap again to shrink -->
    <Transition
      enter-active-class="transition-opacity duration-300 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition-opacity duration-200 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="zoomImage"
        class="fixed inset-0 z-50 flex items-center justify-center bg-brand-charcoal/85 p-3 backdrop-blur-sm sm:p-6"
        @click="zoomImage = null"
      >
        <div ref="dialogContent" role="dialog" aria-modal="true" :aria-label="$tr('Zoomed product photo')" class="relative flex max-h-[92dvh] w-full max-w-3xl flex-col bg-brand-white shadow-2xl" @click.stop @keydown="dialogKey">
          <div class="flex items-center justify-between gap-2 border-b border-brand-border px-4 py-2">
            <p class="text-sm font-medium">{{ zoomedIn ? $tr("Tap the photo to zoom out. Drag or scroll to look around.") : $tr("Tap the photo to zoom in and see the fabric close up.") }}</p>
            <button type="button" class="grid h-11 w-11 shrink-0 place-items-center" :aria-label="$tr('Close zoom')" @click="zoomImage = null">
              <svg class="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          </div>
          <div class="min-h-0 overflow-auto overscroll-contain bg-brand-cream">
            <button
              type="button"
              class="block w-full"
              :class="zoomedIn ? 'cursor-zoom-out' : 'cursor-zoom-in'"
              :aria-label="zoomedIn ? $tr('Zoom out') : $tr('Zoom in')"
              :aria-pressed="zoomedIn"
              @click="zoomedIn = !zoomedIn"
            >
              <ProductImage
                :src="zoomImage.src" :alt="zoomImage.alt" purpose="large"
                :width="1200" :height="1600" sizes="sm:95vw lg:60vw"
                class="mx-auto object-contain transition-[width] duration-200"
                :class="zoomedIn ? 'w-[220%] max-w-none' : 'w-full max-h-[78dvh]'"
              />
            </button>
          </div>
        </div>
      </div>
    </Transition>

    <!-- Size Guide Modal -->
    <Transition
      enter-active-class="transition-opacity duration-300 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition-opacity duration-200 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="sizeGuideOpen"
        class="fixed inset-0 bg-brand-charcoal/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
        @click="sizeGuideOpen = false"
      >
        <div
          ref="dialogContent"
          role="dialog"
          aria-modal="true"
          aria-labelledby="size-guide-title"
          class="bg-brand-white max-w-2xl w-full border border-brand-border p-4 sm:p-8 shadow-2xl relative max-h-[92dvh] overflow-y-auto"
          @click.stop
          @keydown="dialogKey"
        >
          <!-- Close button -->
          <button
            class="absolute top-2 end-2 grid h-11 w-11 place-items-center text-brand-charcoal hover:text-brand-gold"
            :aria-label="$tr('Close size guide')"
            @click="sizeGuideOpen = false"
          >
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>

          <!-- Modal Title -->
          <div class="flex flex-wrap items-center gap-3 border-b border-brand-border pb-4 mb-6 pe-6">
            <div>
              <h2 id="size-guide-title" class="font-serif text-xl sm:text-2xl font-bold uppercase tracking-luxury text-brand-charcoal">
                {{ $tr("Size Guide") }}
              </h2>
              <p class="text-sm text-brand-muted">{{ product?.name }}</p>
            </div>

            <!-- Unit switch -->
            <div v-if="sizeChart.length" class="flex border border-brand-border bg-white text-xs">
              <button
                class="px-3 py-1 font-medium transition-colors"
                :class="[sizeGuideUnit === 'inches' ? 'bg-brand-charcoal text-white' : 'text-brand-charcoal hover:bg-brand-cream']"
                :aria-pressed="sizeGuideUnit === 'inches'"
                @click="sizeGuideUnit = 'inches'"
              >
                {{ $tr("Inches") }}
              </button>
              <button
                class="px-3 py-1 font-medium transition-colors"
                :class="[sizeGuideUnit === 'cm' ? 'bg-brand-charcoal text-white' : 'text-brand-charcoal hover:bg-brand-cream']"
                :aria-pressed="sizeGuideUnit === 'cm'"
                @click="sizeGuideUnit = 'cm'"
              >
                {{ $tr("CM") }}
              </button>
            </div>
          </div>

          <p v-if="!sizeChart.length" class="mb-4 text-sm text-brand-muted">
            {{ $tr("A verified size chart is not available for this item yet.") }}
            <a v-if="productWhatsApp" :href="productWhatsApp" target="_blank" rel="noopener noreferrer" class="underline">{{ $tr("Ask the store for measurements") }}</a>
            <NuxtLink v-else to="/faq" class="underline">{{ $tr("See fit and support FAQs") }}</NuxtLink>.
          </p>
          <template v-else>
            <p id="chart-measurement-type" class="mb-3 text-sm text-brand-muted">
              {{ product?.size_chart_type === 'garment'
                ? $tr("Finished garment measurements. Compare with a similar garment that fits you. The bust, waist and hip figures are full circumferences, not flat widths.")
                : $tr("Recommended body measurements. Measure around your body, not the garment.") }}
            </p>
            <div class="overflow-x-auto mb-4" tabindex="0" role="region" :aria-label="$tr('Size measurements')">
              <table aria-describedby="chart-measurement-type" class="w-full min-w-[26rem] text-sm text-start">
                <thead>
                  <tr class="border-b border-brand-border text-sm text-brand-charcoal bg-brand-cream">
                    <th scope="col" class="px-3 py-2.5">{{ $tr("Size") }}</th>
                    <th scope="col" class="px-3 py-2.5">{{ $tr("Bust") }}</th>
                    <th scope="col" class="px-3 py-2.5">{{ $tr("Waist") }}</th>
                    <th scope="col" class="px-3 py-2.5">{{ $tr("Hips") }}</th>
                    <th scope="col" class="px-3 py-2.5">{{ $tr("Shirt length") }}</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-brand-border">
                  <tr v-for="row in sizeChart" :key="row.size" :class="selectedSize === row.size ? 'bg-brand-cream font-medium' : 'odd:bg-brand-cream/40'">
                    <th scope="row" class="p-2 text-brand-charcoal">{{ row.size }}</th>
                    <td class="px-3 py-2.5">{{ chartMeasurement(row.bust) }}</td>
                    <td class="px-3 py-2.5">{{ chartMeasurement(row.waist) }}</td>
                    <td class="px-3 py-2.5">{{ chartMeasurement(row.hips) }}</td>
                    <td class="px-3 py-2.5">{{ chartMeasurement(row.length) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>
          <p v-if="product?.fit_notes" class="whitespace-pre-line text-sm"><strong>{{ $tr("Fit notes:") }}</strong> {{ product.fit_notes }}</p>
        </div>
      </div>
    </Transition>

    <!-- Customer Fit Photo Lightbox Modal -->
    <Transition
      enter-active-class="transition-opacity duration-300 ease-out"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition-opacity duration-200 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="activePhotoModal"
        class="fixed inset-0 bg-brand-charcoal/80 backdrop-blur-md z-50 flex items-center justify-center p-4"
        @click="activePhotoModal = null"
      >
        <div ref="dialogContent" role="dialog" aria-modal="true" :aria-label="$tr('Customer fit photo')" class="relative max-w-2xl max-h-[90vh] bg-black p-1 shadow-2xl" @click.stop @keydown="dialogKey">
          <button
            class="absolute -top-12 end-0 min-h-11 px-2 text-white hover:text-brand-gold flex items-center space-x-1 rtl:space-x-reverse text-sm uppercase tracking-luxury font-medium"
            @click="activePhotoModal = null"
          >
            <span>{{ $tr("Close") }}</span>
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
          <!-- Intentionally the original file: customer asked for full resolution. -->
          <img
            :src="activePhotoModal"
            :alt="$tr('Customer Dress Fit')"
            loading="lazy"
            class="max-w-full max-h-[85vh] object-contain"
          >
        </div>
      </div>
    </Transition>
  </div>
</template>
<style scoped>
.pdp-shell { padding-bottom: calc(5.5rem + env(safe-area-inset-bottom, 0px)); }
.pdp-sticky-buy { padding-bottom: calc(.75rem + env(safe-area-inset-bottom, 0px)); }
.pdp-mobile-photo { height: clamp(10rem, 32vh, 26rem); height: clamp(10rem, 32svh, 26rem); }
.pdp-size-grid { grid-template-columns: repeat(auto-fit, minmax(44px, 1fr)); }
@media (min-width: 1024px) {
  .pdp-shell { padding-bottom: 0; }
  .pdp-grid {
    grid-template-columns: minmax(0, 7fr) minmax(0, 5fr);
    grid-template-rows: auto minmax(0, 1fr);
    grid-template-areas: "photos intro" "photos buy";
    align-items: start;
  }
  .pdp-intro { grid-area: intro; }
  .pdp-gallery { grid-area: photos; }
  .pdp-buy { grid-area: buy; }
}
:where(input, textarea, select, button, a):focus-visible { outline: 2px solid #202020; outline-offset: 3px; }
</style>
