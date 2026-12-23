<script setup lang="ts">
import { methodLabel } from '~/utils/advance-payment'
import type { PaymentInstructions } from '~/utils/advance-payment'

const props = defineProps<{
  instructions: PaymentInstructions | null
  legacyInstructions?: string | null
  /** Prefilled WhatsApp message for the not-configured fallback. */
  whatsappMessage?: string
}>()

const { whatsapp, whatsappNumber } = useStoreContact()

const displayNumber = computed(() => {
  const digits = whatsappNumber.value
  return digits.length === 12 && digits.startsWith('92')
    ? `+92 ${digits.slice(2, 5)} ${digits.slice(5)}`
    : `+${digits}`
})

const copiedKey = ref('')
let copyTimer: ReturnType<typeof setTimeout> | undefined
const copyValue = async (key: string, value: string) => {
  try {
    await navigator.clipboard.writeText(value)
    copiedKey.value = key
  } catch {
    copiedKey.value = ''
  }
  clearTimeout(copyTimer)
  copyTimer = setTimeout(() => { copiedKey.value = '' }, 3000)
}
onBeforeUnmount(() => clearTimeout(copyTimer))
</script>

<template>
  <div class="space-y-3">
    <template v-if="props.instructions?.configured">
      <p class="text-sm">{{ $tr("Pay the advance to any one of these accounts, then submit your payment screenshot and transaction ID.") }}</p>
      <ul class="space-y-3">
        <li v-for="method in props.instructions.methods" :key="method.method" class="border border-brand-border bg-white p-4 space-y-2">
          <h4 class="font-semibold">{{ $tr(methodLabel(method.method)) }}<span v-if="method.bank_name"> · <bdi dir="auto">{{ method.bank_name }}</bdi></span></h4>
          <dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <template v-if="method.account_title">
              <dt class="text-brand-muted">{{ $tr("Account title") }}</dt>
              <dd class="flex flex-wrap items-center gap-2">
                <bdi dir="auto" class="font-medium">{{ method.account_title }}</bdi>
                <button type="button" class="copy-button" @click="copyValue(`${method.method}-title`, method.account_title)">
                  {{ copiedKey === `${method.method}-title` ? $tr("Copied") : $tr("Copy") }}
                </button>
              </dd>
            </template>
            <dt class="text-brand-muted">{{ $tr("Account number") }}</dt>
            <dd class="flex flex-wrap items-center gap-2">
              <bdi dir="ltr" class="font-semibold break-all">{{ method.account_number }}</bdi>
              <button type="button" class="copy-button" @click="copyValue(`${method.method}-number`, method.account_number)">
                {{ copiedKey === `${method.method}-number` ? $tr("Copied") : $tr("Copy") }}
              </button>
            </dd>
          </dl>
        </li>
      </ul>
      <p aria-live="polite" class="sr-only">{{ copiedKey ? $tr("Copied") : '' }}</p>
    </template>

    <p v-else-if="props.legacyInstructions" dir="auto" class="whitespace-pre-wrap break-words border border-brand-border bg-white p-4 text-sm">{{ props.legacyInstructions }}</p>

    <div v-else class="border border-brand-border bg-brand-cream p-4 space-y-2 text-sm">
      <p>{{ $tr("Payment details are being set up and will be available here shortly. To pay your advance now, message us on WhatsApp at {number} (Monday to Saturday, 10am to 8pm) and we will share the account details.", { number: displayNumber }) }}</p>
      <a v-if="whatsapp(props.whatsappMessage)" :href="whatsapp(props.whatsappMessage) ?? undefined" target="_blank" rel="noopener" class="inline-block outline-action">
        {{ $tr("Message us on WhatsApp") }}
      </a>
    </div>
  </div>
</template>

<style scoped>
.copy-button { @apply px-2 py-0.5 text-xs border border-brand-border bg-brand-cream/60 underline-offset-2 hover:underline; }
.outline-action { @apply py-2 px-3 bg-white border border-brand-charcoal text-brand-charcoal; }
:where(button, a):focus-visible { outline: 2px solid #202020; outline-offset: 3px; }
</style>
