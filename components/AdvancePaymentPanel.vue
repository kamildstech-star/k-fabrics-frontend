<script setup lang="ts">
import {
  ADVANCE_METHODS,
  ADVANCE_STEPS,
  advancePaymentErrorKey,
  advancePaymentFormData,
  advanceStatusView,
  methodLabel,
  normalizeAdvancePayment,
  paymentSplit,
  validateAdvancePaymentForm,
} from '~/utils/advance-payment'
import type { AdvancePaymentFormErrors, AdvancePaymentInfo } from '~/utils/advance-payment'
import { formatPrice } from '~/utils/checkout'
import { useAuthStore } from '~/stores/auth'

const props = defineProps<{
  orderNumber: string
  trackingToken?: string | null
  /** Raw quote/order/tracking payload carrying the advance-payment fields. */
  source: unknown
  total?: number | string | null
}>()

const emit = defineEmits<{ submitted: [data: unknown] }>()

const auth = useAuthStore()
const { whatsapp } = useStoreContact()
const uid = useId()

const info = ref<AdvancePaymentInfo>(normalizeAdvancePayment(props.source))
watch(() => props.source, source => { info.value = normalizeAdvancePayment(source) })

const view = computed(() => advanceStatusView(info.value))
const split = computed(() => paymentSplit({
  total: props.total ?? ((info.value.advanceDue ?? 0) + (info.value.balanceDue ?? 0)),
  advanceDue: info.value.advanceDue,
  balanceDue: info.value.balanceDue,
  requiresDeposit: true,
  advancePercent: info.value.instructions?.advance_percent,
}))
const rejected = computed(() => info.value.submission?.status === 'rejected')
const showInstructions = computed(() => view.value.canSubmit)
const methodOptions = computed(() => info.value.instructions?.configured
  ? info.value.instructions.methods.map(method => method.method)
  : ADVANCE_METHODS)

const form = reactive({ method: '', amount: '', senderNumber: '', transactionId: '' })
const screenshot = ref<File | null>(null)
const previewUrl = ref('')
const errors = ref<AdvancePaymentFormErrors>({})
const submitError = ref('')
const submitting = ref(false)
const justSubmitted = ref(false)

function prefill() {
  if (!form.method || !methodOptions.value.includes(form.method as typeof methodOptions.value[number])) {
    form.method = info.value.instructions?.configured ? methodOptions.value[0] ?? '' : ''
  }
  if (info.value.advanceDue != null && info.value.advanceDue > 0) {
    form.amount = String(info.value.advanceDue)
  }
}
watch(info, prefill, { immediate: true })

const amountDiffers = computed(() => {
  const amount = Number(form.amount)
  return info.value.advanceDue != null && Number.isFinite(amount) && amount > 0
    && Math.abs(amount - info.value.advanceDue) > 0.01
})

function setScreenshot(file: File | null) {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  screenshot.value = file
  previewUrl.value = file ? URL.createObjectURL(file) : ''
  errors.value = { ...errors.value, screenshot: validateAdvancePaymentForm({ ...form, screenshot: file }).screenshot }
}

const onScreenshotChange = (event: Event) => {
  const input = event.target as HTMLInputElement
  setScreenshot(input.files?.[0] ?? null)
}

const submittedDate = computed(() => {
  const value = info.value.submission?.submitted_at
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? ''
    : new Intl.DateTimeFormat('en-PK', { dateStyle: 'medium', timeZone: 'Asia/Karachi' }).format(date)
})

async function submit() {
  if (submitting.value) return
  errors.value = validateAdvancePaymentForm({ ...form, screenshot: screenshot.value })
  submitError.value = ''
  if (Object.values(errors.value).some(Boolean) || !screenshot.value) return
  submitting.value = true
  try {
    const response = await auth.apiFetch<{ data?: unknown }>(
      `/orders/${encodeURIComponent(props.orderNumber)}/advance-payment`,
      {
        method: 'POST',
        body: advancePaymentFormData({ ...form, screenshot: screenshot.value, trackingToken: props.trackingToken }),
        retry: false,
      },
    )
    const data = (response?.data ?? response) as Record<string, unknown> | null
    if (data && ('advance_status' in data || 'payment_submission' in data || 'advance_due' in data)) {
      info.value = normalizeAdvancePayment({ ...(props.source as object), ...data })
    } else {
      // Backend accepted the submission without echoing state: reflect it locally.
      info.value = {
        ...info.value,
        advanceStatus: 'payment_submitted',
        submission: {
          status: 'submitted',
          method: form.method,
          amount: Number(form.amount),
          transaction_id: form.transactionId.trim(),
          rejection_reason: null,
          submitted_at: new Date().toISOString(),
        },
      }
    }
    justSubmitted.value = true
    setScreenshot(null)
    emit('submitted', data)
  } catch (error) {
    submitError.value = advancePaymentErrorKey(error)
  } finally {
    submitting.value = false
  }
}

onBeforeUnmount(() => {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
})
</script>

<template>
  <section class="border border-brand-border bg-white p-4 sm:p-5 space-y-4" :aria-labelledby="`${uid}-title`">
    <div class="space-y-1">
      <h3 :id="`${uid}-title`" class="font-serif text-lg font-bold">{{ $tr("Custom fit advance payment") }}</h3>
      <p class="font-semibold">{{ $tr(view.title) }}</p>
      <p class="text-sm">{{ $tr(view.body) }}</p>
      <p v-if="justSubmitted" role="status" class="text-sm font-medium">{{ $tr("Your payment details have been submitted for verification.") }}</p>
    </div>

    <dl class="grid grid-cols-2 gap-2 border border-brand-border bg-brand-cream/40 p-3 text-sm">
      <dt>{{ $tr("Advance to pay now ({percent}%)", { percent: split.advancePercent }) }}</dt>
      <dd class="font-bold text-end">{{ formatPrice(split.advance) }}</dd>
      <dt>{{ $tr("Balance cash on delivery ({percent}%)", { percent: 100 - split.advancePercent }) }}</dt>
      <dd class="font-bold text-end">{{ formatPrice(split.balance) }}</dd>
    </dl>

    <ol class="space-y-1 text-sm" :aria-label="$tr('Advance payment progress')">
      <li
        v-for="(step, index) in ADVANCE_STEPS"
        :key="step"
        :aria-current="index === view.stepIndex ? 'step' : undefined"
        :class="{ 'font-bold': index === view.stepIndex, 'text-brand-muted': index > view.stepIndex }"
      >
        <span aria-hidden="true">{{ index < view.stepIndex ? '✓' : index === view.stepIndex ? '●' : '○' }}</span>
        {{ $tr(step) }}<span v-if="index === view.stepIndex" class="sr-only"> {{ $tr("(current)") }}</span>
      </li>
    </ol>

    <div v-if="rejected" class="border border-red-300 bg-red-50 p-3 text-sm space-y-1" role="alert">
      <p class="font-semibold">{{ $tr("Your last payment submission was not verified.") }}</p>
      <p v-if="info.submission?.rejection_reason">
        {{ $tr("Reason:") }} <bdi dir="auto">{{ info.submission.rejection_reason }}</bdi>
      </p>
      <p>{{ $tr("Please pay again if needed and submit the correct screenshot, transaction ID and sender number below.") }}</p>
    </div>

    <dl v-if="info.submission && !rejected" class="grid grid-cols-2 gap-2 text-sm border-t border-brand-border pt-3">
      <dt class="text-brand-muted">{{ $tr("Paid via") }}</dt>
      <dd>{{ $tr(methodLabel(info.submission.method)) }}</dd>
      <template v-if="info.submission.amount != null">
        <dt class="text-brand-muted">{{ $tr("Amount submitted") }}</dt>
        <dd>{{ formatPrice(info.submission.amount) }}</dd>
      </template>
      <template v-if="info.submission.transaction_id">
        <dt class="text-brand-muted">{{ $tr("Transaction ID") }}</dt>
        <dd class="break-all"><bdi dir="ltr">{{ info.submission.transaction_id }}</bdi></dd>
      </template>
      <template v-if="submittedDate">
        <dt class="text-brand-muted">{{ $tr("Submitted on") }}</dt>
        <dd>{{ submittedDate }}</dd>
      </template>
    </dl>

    <template v-if="showInstructions">
      <PaymentInstructionsList
        :instructions="info.instructions"
        :legacy-instructions="info.legacyInstructions"
        :whatsapp-message="$tr('Assalam-o-Alaikum, I need the advance payment details for order {order}.', { order: props.orderNumber })"
      />
      <p class="text-sm">{{ $tr("Use your order number as the payment reference if your bank allows it.") }}</p>

      <form class="space-y-4 border-t border-brand-border pt-4" novalidate @submit.prevent="submit">
        <h4 class="font-semibold">{{ rejected ? $tr("Submit payment again") : $tr("Submit your payment") }}</h4>

        <fieldset class="space-y-2">
          <legend class="font-medium">{{ $tr("How did you pay? *") }}</legend>
          <label v-for="method in methodOptions" :key="method" class="flex items-center gap-2 border border-brand-border p-3 cursor-pointer">
            <input v-model="form.method" type="radio" :name="`${uid}-method`" :value="method" class="accent-brand-charcoal">
            <span>{{ $tr(methodLabel(method)) }}</span>
          </label>
          <p v-if="errors.method" role="alert" class="text-sm text-red-800">{{ $tr(errors.method) }}</p>
        </fieldset>

        <div>
          <label :for="`${uid}-amount`" class="block font-medium">{{ $tr("Amount paid (Rs.) *") }}</label>
          <input
            :id="`${uid}-amount`" v-model="form.amount" dir="ltr" type="number" inputmode="decimal"
            min="1" step="0.01" class="panel-input" :aria-invalid="Boolean(errors.amount)"
          >
          <p v-if="errors.amount" role="alert" class="text-sm text-red-800 mt-1">{{ $tr(errors.amount) }}</p>
          <p v-else-if="amountDiffers" class="text-sm mt-1">{{ $tr("This differs from the advance due. We verify the exact amount received, so double-check before submitting.") }}</p>
        </div>

        <div>
          <label :for="`${uid}-sender`" class="block font-medium">{{ $tr("Sender mobile / account number *") }}</label>
          <input
            :id="`${uid}-sender`" v-model="form.senderNumber" dir="ltr" type="tel" autocomplete="tel"
            maxlength="30" class="panel-input" :aria-invalid="Boolean(errors.senderNumber)"
            :placeholder="$tr('e.g. 03XX XXXXXXX')"
          >
          <p v-if="errors.senderNumber" role="alert" class="text-sm text-red-800 mt-1">{{ $tr(errors.senderNumber) }}</p>
        </div>

        <div>
          <label :for="`${uid}-txn`" class="block font-medium">{{ $tr("Transaction ID *") }}</label>
          <input
            :id="`${uid}-txn`" v-model="form.transactionId" dir="ltr" type="text" maxlength="64"
            spellcheck="false" autocomplete="off" class="panel-input" :aria-invalid="Boolean(errors.transactionId)"
          >
          <p v-if="errors.transactionId" role="alert" class="text-sm text-red-800 mt-1">{{ $tr(errors.transactionId) }}</p>
        </div>

        <div>
          <label :for="`${uid}-screenshot`" class="block font-medium">{{ $tr("Payment screenshot *") }}</label>
          <input
            :id="`${uid}-screenshot`" type="file" accept="image/jpeg,image/png,image/webp"
            class="panel-input" :aria-invalid="Boolean(errors.screenshot)" @change="onScreenshotChange"
          >
          <p class="text-xs text-brand-muted mt-1">{{ $tr("JPEG, PNG or WebP image, smaller than 5 MB.") }}</p>
          <p v-if="errors.screenshot" role="alert" class="text-sm text-red-800 mt-1">{{ $tr(errors.screenshot) }}</p>
          <figure v-if="previewUrl" class="mt-2 space-y-2">
            <img :src="previewUrl" :alt="$tr('Preview of your payment screenshot')" class="max-h-64 w-auto border border-brand-border">
            <figcaption class="text-xs break-all"><bdi dir="ltr">{{ screenshot?.name }}</bdi></figcaption>
          </figure>
        </div>

        <p v-if="submitError" role="alert" class="text-sm text-red-800">{{ $tr(submitError) }}</p>
        <button type="submit" :disabled="submitting" class="primary-action w-full sm:w-auto">
          {{ submitting ? $tr("Submitting…") : $tr("Submit payment for verification") }}
        </button>
        <p class="text-xs text-brand-muted">{{ $tr("We verify the payment against our account records — the screenshot alone is not proof. Cutting starts only after verification.") }}</p>
      </form>
    </template>

    <div class="border-t border-brand-border pt-3 text-sm space-y-2">
      <p>{{ $tr(view.cancellation) }}</p>
      <p>
        {{ $tr("To cancel or ask about this order, message us on WhatsApp (Monday to Saturday, 10am to 8pm).") }}
        <a v-if="whatsapp($tr('Assalam-o-Alaikum, I have a question about order {order}.', { order: props.orderNumber }))" :href="whatsapp($tr('Assalam-o-Alaikum, I have a question about order {order}.', { order: props.orderNumber })) ?? undefined" target="_blank" rel="noopener" class="font-semibold underline underline-offset-4">{{ $tr("WhatsApp support") }}</a>
      </p>
    </div>
  </section>
</template>

<style scoped>
.panel-input { @apply block mt-1 w-full bg-white border border-brand-border px-3 py-2; }
.primary-action { @apply py-3 px-5 bg-brand-charcoal text-white font-semibold disabled:opacity-50; }
:where(input, button, a):focus-visible { outline: 2px solid #202020; outline-offset: 3px; }
</style>
