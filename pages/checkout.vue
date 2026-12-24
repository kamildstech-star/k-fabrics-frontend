<script setup lang="ts">
import { useCartStore } from '~/stores/cart'
import { useAuthStore } from '~/stores/auth'
import { apiError, apiStatus } from '~/utils/api-error'
import { asciiDigits, formatPakistanDeadline, pendingCodDeadlineCopy } from '~/utils/checkout-localization'
import { checkoutAttemptStorageKey, checkoutMarker, isOriginalCheckoutBag, readCheckoutMarker } from '~/utils/pending-checkout'
import type { PendingCheckout } from '~/utils/pending-checkout'
import { checkoutCart, checkoutFieldErrorsFromApi, formatPrice, orderForm, validateCheckoutCustomer } from '~/utils/checkout'
import type { CheckoutCustomer, CheckoutFieldErrors, CheckoutFieldName, CheckoutQuote, PlacedOrder } from '~/utils/checkout'
import { normalizeAdvancePayment, paymentSplit } from '~/utils/advance-payment'
import { analyticsItem } from '~/utils/analytics'
import { captchaConfig, captchaFailedCopy, checkoutGuardCopy, checkoutGuardError } from '~/utils/bot-check'

const cart = useCartStore()
const auth = useAuthStore()
const trackingHandoff = useTrackingHandoff()
const router = useRouter()
const route = useRoute()
const { delivery, deliveryStatus } = useDeliveryCoverage()
const { emailHref, whatsapp } = useStoreContact()
// Current storefront language, sent as the order's `locale` so backend
// notifications (email/WhatsApp) go out in the same language.
const { $storefrontLanguage } = useNuxtApp() as {
  $storefrontLanguage: { language: ComputedRef<'en' | 'ur'> }
}

useSeoMeta({ title: 'Checkout | K. Fabrics', robots: 'noindex, nofollow' })
useHead({ meta: [{ name: 'referrer', content: 'no-referrer' }] })

const customer = reactive<CheckoutCustomer>({
  customer_name: '',
  customer_phone: '',
  customer_email: '',
  shipping_address: '',
  shipping_area_landmark: '',
  city: '',
  alternate_phone: '',
  notes: '',
  payment_method: '',
})

// Inline field errors: client validation before sending, backend 422
// messages mapped back under their inputs afterwards. The terms/returns
// acknowledgement must be ticked before an order can go through.
const fieldErrors = ref<CheckoutFieldErrors>({})
const termsAccepted = ref(false)
const fieldInputIds: Record<string, string> = {
  customer_name: 'customer-name',
  customer_phone: 'customer-phone',
  alternate_phone: 'customer-alternate-phone',
  customer_email: 'customer-email',
  shipping_address: 'customer-address',
  shipping_area_landmark: 'customer-landmark',
  city: 'customer-city',
  notes: 'customer-notes',
  payment_method: 'payment-method-heading',
  terms: 'terms-accepted',
}
function validateField(field: CheckoutFieldName | 'terms') {
  const errors = validateCheckoutCustomer(customer, { termsAccepted: termsAccepted.value })
  fieldErrors.value = { ...fieldErrors.value, [field]: errors[field] }
}
function clearFieldError(field: CheckoutFieldName | 'terms') {
  if (fieldErrors.value[field]) fieldErrors.value = { ...fieldErrors.value, [field]: undefined }
}
async function focusFirstFieldError() {
  await nextTick()
  const first = Object.keys(fieldInputIds).find(field => fieldErrors.value[field as keyof CheckoutFieldErrors])
  if (!first) return
  const node = document.getElementById(fieldInputIds[first]!)
  node?.focus({ preventScroll: true })
  node?.scrollIntoView({ block: 'center', behavior: 'smooth' })
}

const verifiedCities = computed(() => delivery.value?.coverage_mode === 'verified_list' ? delivery.value.cities : [])
const cityKnown = computed(() => !verifiedCities.value.length || verifiedCities.value.some(city => city.id === customer.city))
watch([verifiedCities, () => customer.city], ([cities, savedCity]) => {
  if (!savedCity || !cities.length || cities.some(city => city.id === savedCity)) return
  const normalized = savedCity.trim().replace(/\s+/g, ' ').toLowerCase()
  const match = cities.find(city => city.label.trim().replace(/\s+/g, ' ').toLowerCase() === normalized)
  if (match) customer.city = match.id
})

const ready = ref(false)
const quote = ref<CheckoutQuote | null>(null)
const quoteLoading = ref(false)
const quoteError = ref('')
const couponInput = ref('')
const appliedCoupon = ref('')
const couponError = ref('')
let quoteRun = 0
let quoteRequest: AbortController | undefined
let cartTimer: ReturnType<typeof setTimeout> | undefined

const quoteAdvance = computed(() => normalizeAdvancePayment(quote.value))
const quoteSplit = computed(() => paymentSplit({
  total: quote.value?.total_amount,
  advanceDue: quote.value?.advance_due,
  balanceDue: quote.value?.balance_due,
  requiresDeposit: quote.value?.requires_deposit,
  advancePercent: quoteAdvance.value.instructions?.advance_percent,
}))
const orderAdvance = computed(() => normalizeAdvancePayment(pendingOrder.value))
const showAdvancePanel = computed(() => Boolean(pendingOrder.value)
  && ((orderAdvance.value.advanceDue ?? 0) > 0 || orderAdvance.value.advanceStatus || orderAdvance.value.submission))
const paymentOption = computed(() => quote.value?.payment_options.find(option => option.id === customer.payment_method))
const requiresOtp = computed(() => paymentOption.value?.requires_otp === true)
const tailoringBlocked = computed(() => Boolean(quote.value?.has_tailoring && quote.value.checkout_block_reason))
const pendingOrder = ref<PlacedOrder | null>(null)
const orderInactive = computed(() => ['cancelled', 'returned'].includes(pendingOrder.value?.order_status ?? ''))
const paymentSettled = computed(() => ['paid', 'refunded'].includes(pendingOrder.value?.payment_status ?? ''))
const codConfirmationDeadline = computed(() => pendingOrder.value?.order_status === 'pending'
  ? formatPakistanDeadline(pendingOrder.value.cod_confirmation_expires_at) : '')
const submitError = ref('')
const submitErrorWhatsapp = ref(false)
const submitting = ref(false)
// Guest-checkout bot check: honeypot (humans never see/fill it), the time
// the form opened, and the CAPTCHA token when a site key is configured.
// With no site key there is no widget and checkout is unchanged.
const honeypot = ref('')
const honeypotInput = ref<HTMLInputElement | null>(null)
const formStartedAt = ref(0)
const captchaToken = ref('')
const captchaWidget = ref<{ reset: () => void } | null>(null)
const runtimeConfig = useRuntimeConfig()
const captcha = computed(() => captchaConfig({
  provider: (runtimeConfig.public as Record<string, unknown>).captchaProvider,
  siteKey: (runtimeConfig.public as Record<string, unknown>).captchaSiteKey,
}))
const analytics = useAnalytics()
const cartAnalyticsItems = () => cart.items
  .map(item => analyticsItem({
    slug: item.slug, productId: item.productId, variantId: item.variantId,
    serviceId: item.serviceId, price: item.price, quantity: item.quantity,
  }))
  .filter((item): item is NonNullable<typeof item> => Boolean(item))
const orderTitle = ref<HTMLElement | null>(null)
const retryWithSameDetails = ref(false)
let submission: { key: string; fingerprint: string } | undefined
const recoveryMarker = ref<PendingCheckout | null>(null)
const recoveryOnly = ref(false)
const recoveryBusy = ref(false)
const recoveryMessage = ref('')
const canDiscardAttempt = ref(false)
const checkoutStatusTitle = ref<HTMLElement | null>(null)

function saveRecoveryMarker(marker: PendingCheckout) {
  sessionStorage.setItem(checkoutAttemptStorageKey, JSON.stringify(marker))
  recoveryMarker.value = marker
}
function clearRecoveryMarker() {
  try { sessionStorage.removeItem(checkoutAttemptStorageKey) } catch { /* Storage unavailable. */ }
  recoveryMarker.value = null
  recoveryOnly.value = false
  recoveryMessage.value = ''
  canDiscardAttempt.value = false
}
async function acceptOrder(received: PlacedOrder, marker?: PendingCheckout) {
  if (!received?.order_number) throw new Error('No order receipt returned')
  // Keep the receipt in page memory only; the persisted marker contains no buyer details.
  pendingOrder.value = received
  Object.assign(customer, { customer_name: '', customer_phone: '', customer_email: '', shipping_address: '', shipping_area_landmark: '', city: '', alternate_phone: '', notes: '' })
  fieldErrors.value = {}
  termsAccepted.value = false
  if (!marker || isOriginalCheckoutBag(marker, cart.items)) cart.clearCart()
  clearRecoveryMarker()
  submission = undefined
  retryWithSameDetails.value = false
  await nextTick()
  orderTitle.value?.focus()
}

async function checkPreviousAttempt(discard = false) {
  const marker = recoveryMarker.value
  if (!marker || recoveryBusy.value || submitting.value) return
  recoveryBusy.value = true
  recoveryMessage.value = ''
  try {
    const { data } = await auth.apiFetch<{ data: PlacedOrder | null }>(`/checkout/attempt/${discard ? 'discard' : 'status'}`, {
      method: 'POST', headers: { 'Idempotency-Key': marker.key }, retry: false,
    })
    if (data) {
      await acceptOrder(data, marker)
    } else if (discard) {
      clearRecoveryMarker()
      // A fresh form opens now, so bot-check timing restarts with it.
      formStartedAt.value = Math.floor(Date.now() / 1000)
      retryWithSameDetails.value = false
      submission = undefined
      submitError.value = ''
      void updateQuote()
    } else {
      canDiscardAttempt.value = true
      recoveryMessage.value = 'No order has been recorded for this attempt yet. Check again or safely close the attempt before starting over.'
    }
  } catch (error) {
    const status = apiStatus(error)
    canDiscardAttempt.value = false
    recoveryMessage.value = status === 404 || status === 409
      ? 'We could not verify this checkout session. Ask the store to check for your order before placing another.'
      : 'Could not check your previous order. Try again before placing another.'
  } finally {
    recoveryBusy.value = false
  }
}

const itemCount = computed(() => cart.items.reduce((count, item) => count + item.quantity, 0))
const quotedLines = computed(() => {
  if (!quote.value) return new Map<string, number>()
  let productIndex = 0
  let bookingIndex = 0
  return new Map(cart.items.flatMap(item => {
    const amount = item.type === 'product'
      ? quote.value!.items[productIndex++]?.total_price
      : quote.value!.standalone_stitchings[bookingIndex++]?.stitching_fee
    return amount == null ? [] : [[item.id, Number(amount)] as const]
  }))
})

// begin_checkout once per visit, when the first real quote lands.
// Value/items only — no customer details ever reach analytics.
let beginCheckoutSent = false
watch(quote, (current) => {
  if (!current || beginCheckoutSent || pendingOrder.value || !cart.items.length) return
  beginCheckoutSent = true
  analytics.track('begin_checkout', {
    currency: 'PKR',
    value: Number(current.total_amount),
    items: cartAnalyticsItems(),
  })
})

const updateQuote = async (coupon = appliedCoupon.value, isCouponAttempt = false) => {
  clearTimeout(cartTimer)
  const run = ++quoteRun
  quoteRequest?.abort()
  quoteLoading.value = false
  if (!cart.items.length) {
    quote.value = null
    quoteError.value = ''
    return
  }
  const request = new AbortController()
  quoteRequest = request
  quoteLoading.value = true
  quoteError.value = ''
  couponError.value = ''
  try {
    const { body } = checkoutCart(cart.items, coupon)
    const response = await auth.apiFetch<{ data: CheckoutQuote }>('/checkout/quote', {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body,
      signal: request.signal,
      retry: false,
    })
    if (run !== quoteRun) return
    const received = response.data
    if (!received || !Number.isFinite(Number(received.total_amount)) || !Array.isArray(received.payment_options)) {
      throw new Error('Checkout quote was unavailable.')
    }
    quote.value = received
    appliedCoupon.value = coupon
    if (isCouponAttempt) couponInput.value = ''
    if (!received.payment_options.some(option => option.id === customer.payment_method)) {
      customer.payment_method = received.payment_options[0]?.id || ''
    }
  } catch (error) {
    if (run !== quoteRun) return
    if (isCouponAttempt && coupon !== appliedCoupon.value) {
      couponError.value = apiError(error, 'We could not apply that promo code. Try again.', 'coupon_code')
    } else {
      quote.value = null
      quoteError.value = apiError(error, error instanceof Error ? error.message : 'Could not calculate your order total. Try again.')
    }
  } finally {
    if (run === quoteRun) quoteLoading.value = false
  }
}

const applyCoupon = () => {
  const code = couponInput.value.trim().toUpperCase()
  if (code) void updateQuote(code, true)
}
const removeCoupon = () => {
  appliedCoupon.value = ''
  quote.value = null
  void updateQuote('')
}

watch(() => cart.items, () => {
  if (!ready.value || pendingOrder.value || recoveryOnly.value) return
  quote.value = null
  quoteError.value = ''
  quoteRun++
  quoteRequest?.abort()
  clearTimeout(cartTimer)
  cartTimer = setTimeout(() => void updateQuote(), 200)
}, { deep: true, flush: 'sync' })

const otpSent = ref(false)
const otpSending = ref(false)
const otpVerifying = ref(false)
const otpCode = ref('')
const otpInput = ref<HTMLInputElement | null>(null)
const otpToken = ref('')
const verifiedPhone = ref('')
const otpError = ref('')
const otpMessage = ref('')
const cooldown = ref(0)
let otpTimer: ReturnType<typeof setInterval> | undefined
let otpCycle = 0

const resetOtp = () => {
  otpCycle++
  otpSent.value = false
  otpSending.value = false
  otpVerifying.value = false
  otpCode.value = ''
  otpToken.value = ''
  verifiedPhone.value = ''
  otpError.value = ''
  otpMessage.value = ''
  cooldown.value = 0
  clearInterval(otpTimer)
}

watch(() => customer.customer_phone.trim(), resetOtp)
watch(() => customer.payment_method, resetOtp)

const sendOtp = async () => {
  if (!customer.customer_phone.trim() || otpSending.value || cooldown.value > 0) return
  const cycle = ++otpCycle
  otpError.value = ''
  otpMessage.value = ''
  otpSending.value = true
  try {
    const response = await auth.apiFetch<{ success: boolean; cooldown_seconds?: number }>('/checkout/send-otp', {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: { phone: customer.customer_phone.trim(), channel: 'sms' },
      retry: false,
    })
    if (cycle !== otpCycle) return
    if (!response.success) throw new Error('OTP was not sent')
    otpCode.value = ''
    otpSent.value = true
    otpMessage.value = 'Verification code sent by SMS.'
    cooldown.value = response.cooldown_seconds || 60
    clearInterval(otpTimer)
    otpTimer = setInterval(() => {
      cooldown.value = Math.max(0, cooldown.value - 1)
      if (cooldown.value === 0) clearInterval(otpTimer)
    }, 1000)
    await nextTick()
    otpInput.value?.focus()
  } catch (error) {
    if (cycle === otpCycle) otpError.value = apiError(error, 'Could not send a verification code. Try again.', 'phone')
  } finally {
    if (cycle === otpCycle) otpSending.value = false
  }
}

const verifyOtp = async () => {
  const code = asciiDigits(otpCode.value)
  if (!/^\d{4}$/.test(code) || otpVerifying.value || otpSending.value) return
  const cycle = otpCycle
  const phone = customer.customer_phone.trim()
  otpError.value = ''
  otpMessage.value = ''
  otpVerifying.value = true
  try {
    const response = await auth.apiFetch<{ success: boolean; verification_token?: string }>('/checkout/verify-otp', {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: { phone, code },
      retry: false,
    })
    if (cycle !== otpCycle) return
    if (!response.success || !response.verification_token) throw new Error('No verification token returned')
    otpToken.value = response.verification_token
    verifiedPhone.value = phone
    otpCode.value = ''
    otpMessage.value = 'Phone number verified.'
  } catch (error) {
    if (cycle === otpCycle) otpError.value = apiError(error, 'Could not verify this code. Try again.', 'code')
  } finally {
    if (cycle === otpCycle) otpVerifying.value = false
  }
}

const phoneVerified = computed(() => Boolean(otpToken.value && verifiedPhone.value === customer.customer_phone.trim()))
const submitDisabled = computed(() => recoveryOnly.value || recoveryBusy.value || submitting.value || quoteLoading.value || !quote.value || !paymentOption.value || !cityKnown.value || deliveryStatus.value === 'pending' || (requiresOtp.value && !phoneVerified.value) || (captcha.value.enabled && !captchaToken.value))

const placeOrder = async () => {
  if (submitDisabled.value || !quote.value) return
  fieldErrors.value = validateCheckoutCustomer(customer, { termsAccepted: termsAccepted.value })
  if (Object.values(fieldErrors.value).some(Boolean)) {
    submitError.value = 'Please check the highlighted fields and try again.'
    submitErrorWhatsapp.value = false
    await focusFirstFieldError()
    return
  }
  const form = orderFormSafely(quote.value)
  if (!form) return
  submitting.value = true
  submitError.value = ''
  submitErrorWhatsapp.value = false
  const fingerprint = JSON.stringify({
    customer: { ...customer },
    cart: cart.items,
    coupon: appliedCoupon.value,
    total: Number(quote.value.total_amount).toFixed(2),
  })

  if (retryWithSameDetails.value && submission?.fingerprint !== fingerprint) {
    submitError.value = 'The previous request may have succeeded. Restore the original order details before retrying, or contact the store to check the order before trying again.'
    submitting.value = false
    return
  }
  const uncertainBefore = retryWithSameDetails.value
  const bagAtSubmit = checkoutMarker('', cart.items)
  let sentOrder = false
  try {
    if (!recoveryMarker.value) {
      const prepared = await auth.apiFetch<{ data: null; attempt_key: string }>('/checkout/attempt', {
        method: 'POST', retry: false,
      })
      const marker = { ...bagAtSubmit, key: prepared.attempt_key }
      if (!readCheckoutMarker(JSON.stringify(marker))) throw new Error('Could not verify the checkout attempt')
      try {
        saveRecoveryMarker(marker)
      } catch {
        submitError.value = 'Enable browser session storage to place the order safely.'
        return
      }
      submission = { key: marker.key, fingerprint }
    }
    const marker = recoveryMarker.value
    if (!marker || !submission || submission.key !== marker.key) return
    // Snapshot for the purchase event before the bag is cleared. Value and
    // item SKUs/count only — never name, phone, address or tracking code.
    const purchaseSnapshot = {
      currency: 'PKR',
      value: Number(quote.value.total_amount),
      items: cartAnalyticsItems(),
    }
    sentOrder = true
    const response = await auth.apiFetch<{ data: PlacedOrder }>('/orders', {
      method: 'POST', body: form, headers: { 'Idempotency-Key': marker.key, 'X-Checkout-Attempt': '1' }, retry: false,
    })
    await acceptOrder(response.data, marker)
    // Only a fresh placement counts as purchase; a recovered earlier
    // attempt (checkPreviousAttempt) deliberately does not re-fire it.
    analytics.track('purchase', purchaseSnapshot)
  } catch (error) {
    const status = apiStatus(error)
    const data = (error as { data?: { errors?: Record<string, string[]> } })?.data
    // CAPTCHA tokens are single-use; whatever happened, get a fresh one.
    if (sentOrder) captchaWidget.value?.reset()
    if (uncertainBefore || (sentOrder && (!status || status >= 500 || status === 404 || status === 409 || data?.errors?.idempotency_key))) {
      retryWithSameDetails.value = true
      submitError.value = 'We could not confirm whether your order was placed. Retry with the same details to get the result without submitting a duplicate.'
    } else {
      // A definitive validation response to the first send cannot represent a committed order.
      clearRecoveryMarker()
      submission = undefined
      const guard = checkoutGuardError(error)
      if (guard === 'captcha') {
        submitError.value = captchaFailedCopy
        submitErrorWhatsapp.value = true
      } else if (guard === 'guard') {
        // Generic guard refusal (incl. backend 422 errors.checkout):
        // friendly Urdu/English copy + WhatsApp button, never reveal why.
        submitError.value = checkoutGuardCopy
        submitErrorWhatsapp.value = true
      } else {
        // Backend 422: each message goes under its own field; anything
        // that is not a form field stays in the summary alert.
        const mapped = checkoutFieldErrorsFromApi(data?.errors)
        if (Object.keys(mapped.fieldErrors).length) {
          fieldErrors.value = { ...fieldErrors.value, ...mapped.fieldErrors }
          submitError.value = mapped.otherMessages[0] || 'Please check the highlighted fields and try again.'
          void focusFirstFieldError()
        } else {
          submitError.value = apiError(error, 'Could not place the order. Check your details and try again.')
        }
      }
      if (data?.errors?.verification_token) resetOtp()
      if (status === 422 && !guard) void updateQuote()
    }
  } finally {
    submitting.value = false
  }
}

function orderFormSafely(currentQuote: CheckoutQuote) {
  try {
    return orderForm({
      customer,
      items: cart.items,
      quote: currentQuote,
      coupon: appliedCoupon.value,
      locale: $storefrontLanguage.language.value,
      verificationToken: requiresOtp.value ? otpToken.value : undefined,
      botCheck: {
        // Read the DOM value too: a bot that fills the field without
        // firing input events still shows up in the payload.
        honeypot: honeypotInput.value?.value ?? honeypot.value,
        formStartedAt: formStartedAt.value,
        captchaToken: captchaToken.value,
      },
    })
  } catch (error) {
    submitError.value = error instanceof Error ? error.message : 'Could not prepare the order. Check the items in your bag.'
    return null
  }
}

const copyMessage = ref('')
const copyTrackingCode = async () => {
  const token = pendingOrder.value?.tracking_token
  if (!token) return
  try {
    await navigator.clipboard.writeText(token)
    copyMessage.value = 'Tracking code copied.'
  } catch {
    copyMessage.value = 'Clipboard unavailable. Select and copy the tracking code above.'
  }
}

const openTracking = () => {
  const order = pendingOrder.value
  if (order?.tracking_token) trackingHandoff.value = { orderNumber: order.order_number, token: order.tracking_token }
  return navigateTo('/track-order')
}

onMounted(async () => {
  // Bot-check timing starts when the checkout form opens.
  formStartedAt.value = Math.floor(Date.now() / 1000)
  cart.initCart()
  try {
    recoveryMarker.value = readCheckoutMarker(sessionStorage.getItem(checkoutAttemptStorageKey))
  } catch { /* Storage unavailable. */ }
  if (recoveryMarker.value) recoveryOnly.value = true
  ready.value = true
  if (recoveryOnly.value) {
    await nextTick()
    checkoutStatusTitle.value?.focus()
    void checkPreviousAttempt()
  } else {
    void updateQuote()
  }
  if (route.query.recover) {
    const { recover, ...rest } = route.query
    void router.replace({ query: rest })
  }
  await auth.initAuth()
  if (!auth.isLoggedIn || !auth.user) return
  customer.customer_name ||= auth.user.name
  customer.customer_phone ||= auth.user.phone || ''
  customer.customer_email ||= auth.user.email
  try {
    const response = await auth.apiFetch<{ data: Array<{ address: string; city: string; phone?: string; is_default: boolean; shipping_area_landmark?: string; area_landmark?: string; alternate_phone?: string }> }>('/user/addresses')
    const address = response.data.find(item => item.is_default) || response.data[0]
    if (address) {
      customer.shipping_address ||= address.address
      customer.city ||= address.city
      customer.customer_phone ||= address.phone || ''
      customer.shipping_area_landmark ||= address.shipping_area_landmark || address.area_landmark || ''
      customer.alternate_phone ||= address.alternate_phone || ''
    }
  } catch {
    // Guest entry fields remain available when a saved address cannot be retrieved.
  }
})

onBeforeUnmount(() => {
  ++quoteRun
  ++otpCycle
  quoteRequest?.abort()
  clearTimeout(cartTimer)
  clearInterval(otpTimer)
})
</script>

<template>
  <div class="bg-brand-white min-h-screen py-10 sm:py-16">
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      <nav :aria-label="$tr('Breadcrumb')" class="flex items-center gap-2 text-[13px] uppercase text-brand-muted mb-8">
        <NuxtLink to="/">{{ $tr("Home") }}</NuxtLink><span aria-hidden="true">/</span>
        <NuxtLink to="/shop">{{ $tr("Shop") }}</NuxtLink><span aria-hidden="true">/</span>
        <span aria-current="page" class="font-semibold text-brand-charcoal">{{ $tr("Checkout") }}</span>
      </nav>

      <section v-if="pendingOrder" class="max-w-2xl mx-auto border border-brand-border bg-brand-cream/40 p-6 sm:p-12 space-y-6">
        <h1 ref="orderTitle" tabindex="-1" class="font-serif text-3xl font-bold">{{ $tr("Order received") }}</h1>
        <p v-if="orderInactive">{{ $tr("This order is no longer active. Do not send a payment.") }}</p>
        <p v-else-if="pendingOrder.payment_status === 'paid'">{{ $tr("Your payment has been recorded.") }}</p>
        <p v-else-if="pendingOrder.payment_status === 'refunded'">{{ $tr("A refund has been recorded. Check the order status before taking any further action.") }}</p>
        <p v-else>{{ $tr("Your order has been submitted. Save your order number and check its status before making any additional payment.") }}</p>
        <dl class="grid grid-cols-2 gap-3 border border-brand-border bg-white p-4">
          <dt>{{ $tr("Order number") }}</dt><dd class="font-bold break-all"><bdi dir="ltr">{{ pendingOrder.order_number }}</bdi></dd>
          <dt>{{ $tr("Total") }}</dt><dd class="font-bold">{{ formatPrice(pendingOrder.total_amount) }}</dd>
          <template v-if="Number(pendingOrder.advance_due) > 0">
            <dt>{{ $tr("Advance to pay now (30%)") }}</dt><dd class="font-semibold">{{ formatPrice(pendingOrder.advance_due!) }}</dd>
            <dt>{{ $tr("Balance cash on delivery (70%)") }}</dt><dd class="font-semibold">{{ formatPrice(pendingOrder.balance_due ?? 0) }}</dd>
          </template>
        </dl>
        <AdvancePaymentPanel
          v-if="showAdvancePanel && !orderInactive"
          :order-number="pendingOrder.order_number"
          :tracking-token="pendingOrder.tracking_token"
          :source="pendingOrder"
          :total="pendingOrder.total_amount"
          @submitted="data => { if (data && typeof data === 'object') Object.assign(pendingOrder!, data) }"
        />
        <div v-else-if="typeof pendingOrder.payment_instructions === 'string' && pendingOrder.payment_instructions && pendingOrder.next_payment_amount != null" class="border border-brand-border bg-white p-4 space-y-2">
          <h2 class="font-semibold">{{ $tr("Verified bank transfer instructions") }}</h2>
          <p><strong>{{ pendingOrder.next_payment_type === 'advance' ? $tr("Advance to send now") : $tr("Amount to send now") }}: {{ formatPrice(pendingOrder.next_payment_amount) }}</strong></p>
          <p dir="auto" class="whitespace-pre-wrap break-words">{{ pendingOrder.payment_instructions }}</p>
          <p>{{ $tr("Use your order number as the payment reference if your bank allows it.") }}</p>
          <p v-if="pendingOrder.next_payment_type === 'advance'">{{ $tr("Send your payment screenshot and transaction ID after paying the advance. We verify the payment against our account records before stitching begins. The remaining balance is cash on delivery.") }}</p>
        </div>
        <p v-else-if="!orderInactive && !paymentSettled && Number(pendingOrder.total_amount) > 0 && pendingOrder.payment_method === 'bank_transfer'">{{ $tr("Verified transfer instructions are unavailable. Contact the store about this order before sending payment.") }}</p>
        <p v-else-if="!orderInactive && !paymentSettled && pendingOrder.payment_method === 'cod' && !(Number(pendingOrder.advance_due) > 0)">{{ $tr("Cash on delivery. The store may contact you to confirm your order before dispatch.") }}</p>
        <p v-if="codConfirmationDeadline">{{ $tr(pendingCodDeadlineCopy, { deadline: codConfirmationDeadline }) }}</p>
        <div v-if="pendingOrder.tracking_token" class="space-y-2">
          <label for="order-tracking-code" class="block font-semibold">{{ $tr("Private tracking code") }}</label>
          <p id="save-tracking-note">{{ $tr("Save this code with your order number. Keep it private.") }}</p>
          <input dir="ltr" id="order-tracking-code" readonly :value="pendingOrder.tracking_token" aria-describedby="save-tracking-note" class="w-full px-3 py-2 bg-white border border-brand-border font-mono">
          <button type="button" class="outline-action" @click="copyTrackingCode">{{ $tr("Copy tracking code") }}</button>
          <p aria-live="polite">{{ $tr(copyMessage) }}</p>
        </div>
        <OrderReceiptActions v-if="pendingOrder.receipt" :receipt="pendingOrder.receipt" :tracking-code="pendingOrder.tracking_token" />
        <button v-if="pendingOrder.tracking_token" type="button" class="block w-fit primary-action" @click="openTracking">{{ $tr("Track order status") }}</button>
        <NuxtLink v-else to="/track-order" class="block w-fit primary-action">{{ $tr("Track order status") }}</NuxtLink>
      </section>

      <section v-else-if="recoveryOnly" class="max-w-2xl mx-auto border border-brand-border bg-brand-cream/40 p-6 space-y-4" aria-labelledby="checkout-attempt-title">
        <h1 id="checkout-attempt-title" ref="checkoutStatusTitle" tabindex="-1" class="font-serif text-2xl font-bold">{{ $tr("Check your previous checkout") }}</h1>
        <p>{{ $tr("We’ll check whether your previous order was received before letting you place another.") }}</p>
        <p v-if="recoveryBusy" role="status">{{ $tr("Checking your previous checkout…") }}</p>
        <p v-if="recoveryMessage" role="status">{{ $tr(recoveryMessage) }}</p>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="primary-action" :disabled="recoveryBusy" @click="checkPreviousAttempt()">{{ $tr("Check again") }}</button>
          <button v-if="canDiscardAttempt" type="button" class="outline-action" :disabled="recoveryBusy" @click="checkPreviousAttempt(true)">{{ $tr("Close attempt and return to checkout") }}</button>
          <a v-if="emailHref" :href="emailHref" class="outline-action">{{ $tr("Contact the store") }}</a>
          <a v-else-if="whatsapp()" :href="whatsapp() ?? undefined" class="outline-action">{{ $tr("Contact the store") }}</a>
          <NuxtLink v-else to="/track-order" class="outline-action">{{ $tr("Track order") }}</NuxtLink>
        </div>
      </section>
      <p v-else-if="!ready" role="status">{{ $tr("Loading your bag…") }}</p>
      <section v-else-if="!cart.items.length" class="max-w-md mx-auto text-center py-16 space-y-5">
        <h1 class="font-serif text-3xl">{{ $tr("Your bag is empty") }}</h1>
        <NuxtLink to="/shop" class="inline-block primary-action">{{ $tr("Explore the collection") }}</NuxtLink>
      </section>

      <form v-else class="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-12 pb-28 lg:pb-0" novalidate @submit.prevent="placeOrder">
        <!-- Honeypot: invisible to humans and screen readers, never tabbable.
             Only automated form-fillers complete it; the backend checks it. -->
        <div class="honeypot" aria-hidden="true">
          <input
            ref="honeypotInput"
            v-model="honeypot"
            type="text"
            name="website"
            autocomplete="off"
            tabindex="-1"
            aria-hidden="true"
          >
        </div>
        <div class="lg:col-span-7 space-y-8">
          <h1 class="font-serif text-3xl font-bold">{{ $tr("Checkout & delivery") }}</h1>
          <div class="lg:hidden border border-brand-border bg-brand-cream/40 p-4 space-y-2">
            <div aria-live="polite" aria-atomic="true">
              <dl v-if="quote && !quoteLoading" class="space-y-1 text-sm">
                <div class="flex flex-wrap justify-between gap-x-4 gap-y-1 text-base font-semibold">
                  <dt>{{ $tr("Order total") }}</dt><dd>{{ formatPrice(quote.total_amount) }}</dd>
                </div>
                <div v-if="quoteSplit.kind === 'advance'" class="flex flex-wrap justify-between gap-x-4 gap-y-1">
                  <dt>{{ $tr("Advance to pay now ({percent}%)", { percent: quoteSplit.advancePercent }) }}</dt><dd class="font-semibold">{{ formatPrice(quoteSplit.advance) }}</dd>
                </div>
                <div v-if="quoteSplit.kind === 'advance'" class="flex flex-wrap justify-between gap-x-4 gap-y-1">
                  <dt>{{ $tr("Balance cash on delivery ({percent}%)", { percent: 100 - quoteSplit.advancePercent }) }}</dt><dd class="font-semibold">{{ formatPrice(quoteSplit.balance) }}</dd>
                </div>
                <div v-else class="flex flex-wrap justify-between gap-x-4 gap-y-1">
                  <dt>{{ $tr("Cash on delivery") }}</dt><dd class="font-semibold">{{ formatPrice(quoteSplit.total) }}</dd>
                </div>
              </dl>
              <p v-else class="text-sm">{{ quoteError ? $tr("Order total unavailable") : $tr("Checking your order total…") }}</p>
            </div>
            <a href="#order-summary" class="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4">{{ $tr("View items, shipping and discounts") }}</a>
          </div>
          <fieldset class="space-y-4" :disabled="submitting || retryWithSameDetails">
            <legend class="font-serif text-lg font-bold mb-3">{{ $tr("1. Contact and delivery details") }}</legend>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label for="customer-name" class="checkout-label">{{ $tr("Full name *") }}</label>
                <input id="customer-name" v-model="customer.customer_name" class="checkout-input" :class="{ 'checkout-input-error': fieldErrors.customer_name }" autocomplete="name" maxlength="255" aria-required="true" :aria-invalid="Boolean(fieldErrors.customer_name)" :aria-describedby="fieldErrors.customer_name ? 'customer-name-error' : undefined" @blur="validateField('customer_name')" @input="clearFieldError('customer_name')">
                <p v-if="fieldErrors.customer_name" id="customer-name-error" role="alert" class="field-error">{{ $tr(fieldErrors.customer_name || '') }}</p>
              </div>
              <div>
                <label for="customer-phone" class="checkout-label">{{ $tr("Mobile phone *") }}</label>
                <input dir="ltr" id="customer-phone" v-model="customer.customer_phone" class="checkout-input" :class="{ 'checkout-input-error': fieldErrors.customer_phone }" type="tel" inputmode="tel" autocomplete="tel" maxlength="50" aria-required="true" :aria-invalid="Boolean(fieldErrors.customer_phone)" :aria-describedby="fieldErrors.customer_phone ? 'customer-phone-error' : undefined" @blur="validateField('customer_phone')" @input="clearFieldError('customer_phone')">
                <p v-if="fieldErrors.customer_phone" id="customer-phone-error" role="alert" class="field-error">{{ $tr(fieldErrors.customer_phone || '') }}</p>
              </div>
              <div>
                <label for="customer-alternate-phone" class="checkout-label">{{ $tr("Alternate phone (optional)") }}</label>
                <input dir="ltr" id="customer-alternate-phone" v-model="customer.alternate_phone" class="checkout-input" :class="{ 'checkout-input-error': fieldErrors.alternate_phone }" type="tel" inputmode="tel" autocomplete="tel" maxlength="50" :aria-invalid="Boolean(fieldErrors.alternate_phone)" :aria-describedby="fieldErrors.alternate_phone ? 'customer-alternate-phone-error' : 'customer-alternate-phone-hint'" @blur="validateField('alternate_phone')" @input="clearFieldError('alternate_phone')">
                <p v-if="fieldErrors.alternate_phone" id="customer-alternate-phone-error" role="alert" class="field-error">{{ $tr(fieldErrors.alternate_phone || '') }}</p>
                <p v-else id="customer-alternate-phone-hint" class="field-hint">{{ $tr("Another number the rider can call if your mobile is busy or switched off.") }}</p>
              </div>
              <div>
                <label for="customer-email" class="checkout-label">{{ $tr("Email (optional)") }}</label>
                <input dir="ltr" id="customer-email" v-model="customer.customer_email" class="checkout-input" :class="{ 'checkout-input-error': fieldErrors.customer_email }" type="email" inputmode="email" autocomplete="email" maxlength="255" :aria-invalid="Boolean(fieldErrors.customer_email)" :aria-describedby="fieldErrors.customer_email ? 'customer-email-error' : undefined" @blur="validateField('customer_email')" @input="clearFieldError('customer_email')">
                <p v-if="fieldErrors.customer_email" id="customer-email-error" role="alert" class="field-error">{{ $tr(fieldErrors.customer_email || '') }}</p>
              </div>
            </div>
            <div>
              <label for="customer-address" class="checkout-label">{{ $tr("Street address *") }}</label>
              <textarea id="customer-address" v-model="customer.shipping_address" class="checkout-input" :class="{ 'checkout-input-error': fieldErrors.shipping_address }" autocomplete="street-address" rows="2" maxlength="500" aria-required="true" :aria-invalid="Boolean(fieldErrors.shipping_address)" :aria-describedby="fieldErrors.shipping_address ? 'customer-address-error' : undefined" @blur="validateField('shipping_address')" @input="clearFieldError('shipping_address')" />
              <p v-if="fieldErrors.shipping_address" id="customer-address-error" role="alert" class="field-error">{{ $tr(fieldErrors.shipping_address || '') }}</p>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label for="customer-landmark" class="checkout-label">{{ $tr("Area / nearby landmark (optional)") }}</label>
                <input id="customer-landmark" v-model="customer.shipping_area_landmark" class="checkout-input" :class="{ 'checkout-input-error': fieldErrors.shipping_area_landmark }" autocomplete="address-line2" maxlength="255" :aria-invalid="Boolean(fieldErrors.shipping_area_landmark)" :aria-describedby="fieldErrors.shipping_area_landmark ? 'customer-landmark-error' : 'customer-landmark-hint'" @blur="validateField('shipping_area_landmark')" @input="clearFieldError('shipping_area_landmark')">
                <p v-if="fieldErrors.shipping_area_landmark" id="customer-landmark-error" role="alert" class="field-error">{{ $tr(fieldErrors.shipping_area_landmark || '') }}</p>
                <p v-else id="customer-landmark-hint" class="field-hint">{{ $tr("For example: near the main bazaar, opposite the school — it helps the rider find you.") }}</p>
              </div>
              <div>
                <label for="customer-city" class="checkout-label">{{ $tr("City *") }}</label>
                <select v-if="verifiedCities.length" id="customer-city" v-model="customer.city" class="checkout-input" :class="{ 'checkout-input-error': fieldErrors.city }" autocomplete="address-level2" aria-required="true" :aria-invalid="Boolean(fieldErrors.city)" :aria-describedby="fieldErrors.city ? 'customer-city-error' : 'delivery-city-note'" @blur="validateField('city')" @change="clearFieldError('city')">
                  <option disabled value="">{{ $tr("Choose a delivery city") }}</option>
                  <option v-for="city in verifiedCities" :key="city.id" :value="city.id">{{ city.label }}</option>
                </select>
                <input v-else id="customer-city" v-model="customer.city" class="checkout-input" :class="{ 'checkout-input-error': fieldErrors.city }" autocomplete="address-level2" maxlength="100" aria-required="true" :aria-invalid="Boolean(fieldErrors.city)" :aria-describedby="fieldErrors.city ? 'customer-city-error' : 'delivery-city-note'" :disabled="deliveryStatus === 'pending'" @blur="validateField('city')" @input="clearFieldError('city')">
                <p v-if="fieldErrors.city" id="customer-city-error" role="alert" class="field-error">{{ $tr(fieldErrors.city || '') }}</p>
                <p v-else id="delivery-city-note" class="field-hint">
                  {{ deliveryStatus === 'pending' ? $tr("Checking delivery coverage…")
                    : verifiedCities.length ? $tr("Choose a supported city. The store confirms the delivery estimate before dispatch.")
                    : $tr("The store confirms address coverage and the delivery estimate before dispatch.") }}
                </p>
              </div>
            </div>
            <div>
              <label for="customer-notes" class="checkout-label">{{ $tr("Delivery notes (optional)") }}</label>
              <textarea id="customer-notes" v-model="customer.notes" class="checkout-input" :class="{ 'checkout-input-error': fieldErrors.notes }" rows="2" maxlength="1000" :aria-invalid="Boolean(fieldErrors.notes)" :aria-describedby="fieldErrors.notes ? 'customer-notes-error' : undefined" @input="clearFieldError('notes')" />
              <p v-if="fieldErrors.notes" id="customer-notes-error" role="alert" class="field-error">{{ $tr(fieldErrors.notes || '') }}</p>
            </div>
          </fieldset>

          <fieldset class="space-y-3" :disabled="submitting || retryWithSameDetails">
            <legend id="payment-method-heading" tabindex="-1" class="font-serif text-lg font-bold mb-3">{{ $tr("2. Payment method") }}</legend>
            <label v-for="option in quote?.payment_options || []" :key="option.id" class="flex min-h-11 items-center gap-3 border border-brand-border p-4 cursor-pointer text-base">
              <input v-model="customer.payment_method" name="payment_method" type="radio" :value="option.id" class="accent-brand-charcoal" @change="clearFieldError('payment_method')">
              <span>{{ $tr(option.label) }}</span>
            </label>
            <p v-if="fieldErrors.payment_method" role="alert" class="field-error">{{ $tr(fieldErrors.payment_method || '') }}</p>
            <p v-if="quote && !quote.payment_options.length" role="alert" class="border border-brand-border bg-brand-cream p-4">{{ $tr(quote.checkout_block_reason || "No payment method is available for this bag.") }}</p>
            <div v-else-if="quote && quoteSplit.kind === 'advance'" class="text-sm bg-brand-cream border border-brand-border p-4 space-y-3">
              <p>{{ $tr("Custom fit orders take a 30% advance by JazzCash, Easypaisa or bank transfer. After placing the order, pay the advance and submit your payment screenshot and transaction ID; stitching starts only after we verify it. The remaining 70% is cash on delivery.") }}</p>
              <dl class="grid grid-cols-2 gap-2">
                <dt>{{ $tr("Advance to pay now ({percent}%)", { percent: quoteSplit.advancePercent }) }}</dt>
                <dd class="font-bold text-end">{{ formatPrice(quoteSplit.advance) }}</dd>
                <dt>{{ $tr("Balance cash on delivery ({percent}%)", { percent: 100 - quoteSplit.advancePercent }) }}</dt>
                <dd class="font-bold text-end">{{ formatPrice(quoteSplit.balance) }}</dd>
              </dl>
              <PaymentInstructionsList
                v-if="quoteAdvance.instructions || quoteAdvance.legacyInstructions"
                :instructions="quoteAdvance.instructions"
                :legacy-instructions="quoteAdvance.legacyInstructions"
              />
              <p>{{ $tr("If you cancel before cutting begins, your advance is refunded in full. If you cancel after cutting has begun, the advance is not refundable.") }}</p>
            </div>
            <p v-else-if="quote" class="text-sm bg-brand-cream border border-brand-border p-4">
              {{ $tr("Ready-to-wear orders are full cash on delivery — no advance needed. Pay {total} in cash when your order is delivered.", { total: formatPrice(quoteSplit.total) }) }}
            </p>
          </fieldset>

          <section v-if="requiresOtp" aria-labelledby="otp-heading" class="border border-brand-border bg-brand-cream p-4 space-y-3">
            <h2 id="otp-heading" class="font-semibold">{{ $tr("Verify your mobile number") }}</h2>
            <p v-if="!phoneVerified">{{ $tr("We’ll send a four-digit code by SMS.") }}</p>
            <button v-if="!phoneVerified" type="button" class="outline-action" :disabled="otpSending || cooldown > 0 || !customer.customer_phone.trim()" @click="sendOtp">
              {{ otpSending ? $tr("Sending…") : cooldown > 0 ? $tr("Resend in {arg0}s", { arg0: cooldown }) : otpSent ? $tr("Resend code") : $tr("Send SMS code") }}
            </button>
            <div v-if="otpSent && !phoneVerified" class="space-y-2">
              <label for="otp-code">{{ $tr("Verification code") }}</label>
              <input dir="ltr" id="otp-code" ref="otpInput" v-model="otpCode" type="text" inputmode="numeric" pattern="[0-9٠-٩۰-۹]{4}" autocomplete="one-time-code" maxlength="4" class="checkout-input" @keydown.enter.prevent="verifyOtp">
              <button type="button" :disabled="otpSending || otpVerifying || otpCode.length !== 4" class="outline-action" @click="verifyOtp">{{ otpVerifying ? $tr("Verifying…") : $tr("Verify code") }}</button>
            </div>
            <p v-if="otpMessage" role="status">{{ $tr(otpMessage) }}</p>
            <p v-if="otpError" role="alert" class="text-red-800">{{ $tr(otpError) }}</p>
          </section>
        </div>

        <section class="min-w-0 lg:col-span-5 space-y-4 border border-brand-border bg-brand-cream/40 p-4 sm:p-7 self-start" aria-labelledby="order-summary">
          <h2 id="order-summary" tabindex="-1" class="scroll-mt-28 font-serif text-xl font-bold">{{ $tr("Order summary (") }}{{ itemCount }})</h2>
          <ul class="divide-y divide-brand-border">
            <li v-for="item in cart.items" :key="item.id" class="flex flex-wrap justify-between gap-3 py-2">
              <div class="min-w-0 break-words">
                {{ item.name }}<span v-if="item.size"> · {{ item.size }}</span> × {{ item.quantity }}
              </div>
              <span v-if="quotedLines.has(item.id)" class="shrink-0">{{ formatPrice(quotedLines.get(item.id)!) }}</span>
              <button v-if="quoteError || (tailoringBlocked && (item.type === 'stitching' || item.customFitting))" type="button" :aria-label="$tr('Remove {arg0}', { arg0: item.name })" class="underline text-red-800 shrink-0" :disabled="submitting || retryWithSameDetails" @click="cart.removeItem(item.id)">{{ $tr("Remove") }}</button>
            </li>
          </ul>

          <div class="space-y-2 border-t border-brand-border pt-3">
            <div v-if="appliedCoupon" class="flex flex-wrap items-center justify-between gap-2">
              <span>{{ $tr("Promo code:") }} <strong>{{ appliedCoupon }}</strong></span>
              <button type="button" class="outline-action" :disabled="quoteLoading || submitting || retryWithSameDetails" @click="removeCoupon">{{ $tr("Remove promo code") }}</button>
            </div>
            <template v-else>
              <label for="promo-code" class="checkout-label">{{ $tr("Promo code (optional)") }}</label>
              <div class="flex gap-2">
                <input dir="ltr" id="promo-code" v-model="couponInput" class="checkout-input !mt-0 min-w-0" maxlength="50" @keydown.enter.prevent="applyCoupon">
                <button type="button" class="outline-action" :disabled="quoteLoading || submitting || retryWithSameDetails || !couponInput.trim()" @click="applyCoupon">{{ $tr("Apply") }}</button>
              </div>
            </template>
            <p v-if="couponError" role="alert" class="text-sm font-medium text-red-800">{{ $tr(couponError) }}</p>
          </div>

          <p v-if="quoteLoading" role="status">{{ $tr("Checking prices and availability…") }}</p>
          <div v-if="quoteError" role="alert" class="text-sm text-red-800 space-y-2">
            <p>{{ $tr(quoteError) }}</p>
            <button type="button" class="outline-action" @click="updateQuote()">{{ $tr("Retry price check") }}</button>
          </div>
          <dl v-if="quote" class="space-y-2.5 border-t border-brand-border pt-3 text-base">
            <div class="flex justify-between"><dt>{{ $tr("Subtotal") }}</dt><dd>{{ formatPrice(quote.subtotal) }}</dd></div>
            <div class="flex justify-between"><dt>{{ $tr("Shipping") }}</dt><dd>{{ formatPrice(quote.shipping_fee) }}</dd></div>
            <div v-if="Number(quote.discount_amount) > 0" class="flex justify-between"><dt>{{ $tr("Discount") }}</dt><dd>−{{ formatPrice(quote.discount_amount) }}</dd></div>
            <div class="flex justify-between font-bold text-xl"><dt>{{ $tr("Total") }}</dt><dd>{{ formatPrice(quote.total_amount) }}</dd></div>
            <template v-if="quoteSplit.kind === 'advance'">
              <div class="flex flex-wrap justify-between gap-x-4 gap-y-1"><dt>{{ $tr("Advance to pay now ({percent}%)", { percent: quoteSplit.advancePercent }) }}</dt><dd class="font-semibold">{{ formatPrice(quoteSplit.advance) }}</dd></div>
              <div class="flex flex-wrap justify-between gap-x-4 gap-y-1"><dt>{{ $tr("Balance cash on delivery ({percent}%)", { percent: 100 - quoteSplit.advancePercent }) }}</dt><dd class="font-semibold">{{ formatPrice(quoteSplit.balance) }}</dd></div>
            </template>
            <div v-else class="flex flex-wrap justify-between gap-x-4 gap-y-1"><dt>{{ $tr("Cash on delivery") }}</dt><dd class="font-semibold">{{ formatPrice(quoteSplit.total) }}</dd></div>
          </dl>
          <div v-if="retryWithSameDetails && recoveryMarker" class="space-y-2">
            <button type="button" class="outline-action" :disabled="submitting || recoveryBusy" @click="checkPreviousAttempt()">{{ $tr("Check your previous checkout") }}</button>
            <button v-if="canDiscardAttempt" type="button" class="outline-action" :disabled="submitting || recoveryBusy" @click="checkPreviousAttempt(true)">{{ $tr("Close attempt and return to checkout") }}</button>
            <p v-if="recoveryMessage" role="status">{{ $tr(recoveryMessage) }}</p>
          </div>
          <CheckoutCaptcha
            v-if="captcha.enabled"
            ref="captchaWidget"
            @update:token="token => { captchaToken = token }"
          />
          <p v-if="captcha.enabled && !captchaToken" class="text-xs text-brand-muted">
            {{ $tr("Complete the quick verification above to place your order.") }}
          </p>
          <div v-if="submitError" role="alert" class="text-red-800 text-sm space-y-2">
            <p>{{ $tr(submitError) }}</p>
            <a
              v-if="submitErrorWhatsapp && whatsapp()"
              :href="whatsapp() ?? undefined"
              target="_blank"
              rel="noopener noreferrer"
              data-analytics-location="checkout_help"
              class="inline-block outline-action"
            >{{ $tr("Message us on WhatsApp") }}</a>
          </div>
          <div class="border-t border-brand-border pt-4">
            <label for="terms-accepted" class="flex min-h-11 cursor-pointer items-start gap-3 text-sm leading-relaxed">
              <input
                id="terms-accepted" v-model="termsAccepted" type="checkbox"
                class="mt-0.5 accent-brand-charcoal"
                :aria-invalid="Boolean(fieldErrors.terms)"
                :aria-describedby="fieldErrors.terms ? 'terms-accepted-error' : undefined"
                @change="clearFieldError('terms')"
              >
              <span>
                {{ $tr("I agree to the") }}
                <NuxtLink to="/policies/shipping" target="_blank" rel="noopener" class="font-semibold underline underline-offset-4">{{ $tr("delivery policy") }}</NuxtLink>
                {{ $tr("and the") }}
                <NuxtLink to="/policies/returns" target="_blank" rel="noopener" class="font-semibold underline underline-offset-4">{{ $tr("returns & exchanges policy") }}</NuxtLink>.
              </span>
            </label>
            <p v-if="fieldErrors.terms" id="terms-accepted-error" role="alert" class="field-error">{{ $tr(fieldErrors.terms || '') }}</p>
          </div>
          <button type="submit" :disabled="submitDisabled" class="w-full primary-action">
            {{ submitting ? $tr("Submitting order…") : retryWithSameDetails ? $tr("Retry order safely") : $tr("Place order") }}
          </button>
        </section>

        <!-- Mobile sticky total + Place Order: always in thumb reach,
             desktop keeps the summary column button only. -->
        <div class="fixed inset-x-0 bottom-0 z-30 border-t border-brand-border bg-white/95 shadow-[0_-4px_24px_rgba(0,0,0,0.08)] backdrop-blur lg:hidden" style="padding-bottom: env(safe-area-inset-bottom, 0px)">
          <div class="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3">
            <div class="min-w-0 flex-1" aria-live="polite" aria-atomic="true">
              <p class="text-[13px] leading-tight text-brand-muted">{{ $tr("Order total") }}</p>
              <p v-if="quote && !quoteLoading" class="truncate text-lg font-bold leading-tight">{{ formatPrice(quote.total_amount) }}</p>
              <p v-else class="truncate text-sm font-semibold leading-tight">{{ quoteError ? $tr("Order total unavailable") : $tr("Checking your order total…") }}</p>
              <p v-if="quote && quoteSplit.kind === 'advance'" class="truncate text-[13px] leading-tight text-brand-muted">{{ $tr("Advance to pay now ({percent}%)", { percent: quoteSplit.advancePercent }) }}: {{ formatPrice(quoteSplit.advance) }}</p>
              <p v-else-if="quote" class="truncate text-[13px] leading-tight text-brand-muted">{{ $tr("Cash on delivery") }}</p>
            </div>
            <button type="submit" :disabled="submitDisabled" class="primary-action min-h-12 shrink-0 px-6">
              {{ submitting ? $tr("Submitting order…") : retryWithSameDetails ? $tr("Retry order safely") : $tr("Place order") }}
            </button>
          </div>
        </div>
      </form>
    </div>
  </div>
</template>

<style scoped>
/* Off-screen honeypot: present in the DOM for bots, invisible to humans. */
.honeypot { position: absolute; left: -9999px; top: auto; width: 1px; height: 1px; overflow: hidden; }
.checkout-label { @apply block text-sm font-semibold; }
.checkout-input { @apply block mt-1.5 w-full min-h-11 bg-white border border-brand-border px-3.5 py-3 text-base; }
.checkout-input-error { @apply border-red-700; }
.field-error { @apply mt-1.5 text-sm font-medium text-red-800; }
.field-hint { @apply mt-1.5 text-sm text-brand-muted; }
.primary-action { @apply inline-flex min-h-12 items-center justify-center py-3.5 px-5 bg-brand-charcoal text-white text-base font-semibold disabled:opacity-50; }
.outline-action { @apply inline-flex min-h-11 items-center justify-center py-2.5 px-4 bg-white border border-brand-charcoal text-sm font-medium text-brand-charcoal disabled:opacity-50; }
:where(input, textarea, button, a):focus-visible { outline: 2px solid #202020; outline-offset: 3px; }
</style>
