/**
 * Manual 30% advance flow for custom-fit orders (Batch 2).
 *
 * Backend contract (fields may be missing on older responses, so every
 * reader here is defensive and never throws on malformed input):
 * - advance_due, balance_due
 * - advance_status: advance_pending | payment_submitted | advance_verified
 *   | cutting | dispatched | delivered | null
 * - payment_instructions: { advance_percent, configured, methods: [...] }
 *   (legacy responses sent a plain string; that is still rendered as-is)
 * - payment_submission: { status, method, amount, transaction_id,
 *   rejection_reason, submitted_at } | null
 */

export type AdvanceStatus =
  | 'advance_pending'
  | 'payment_submitted'
  | 'advance_verified'
  | 'cutting'
  | 'dispatched'
  | 'delivered'

export type AdvanceMethod = 'jazzcash' | 'easypaisa' | 'bank'

export interface PaymentInstructionMethod {
  method: AdvanceMethod
  label: string
  account_title: string
  account_number: string
  bank_name?: string | null
}

export interface PaymentInstructions {
  advance_percent: number
  configured: boolean
  methods: PaymentInstructionMethod[]
}

export interface PaymentSubmission {
  status: 'submitted' | 'verified' | 'rejected'
  method: string
  amount: number | null
  transaction_id: string
  rejection_reason: string | null
  submitted_at: string | null
}

export interface AdvancePaymentInfo {
  advanceDue: number | null
  balanceDue: number | null
  advanceStatus: AdvanceStatus | null
  instructions: PaymentInstructions | null
  /** Legacy plain-text instructions from older backend responses. */
  legacyInstructions: string | null
  submission: PaymentSubmission | null
}

export const ADVANCE_PERCENT = 30
export const SCREENSHOT_MAX_BYTES = 5 * 1024 * 1024
export const SCREENSHOT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
export const ADVANCE_METHODS: AdvanceMethod[] = ['jazzcash', 'easypaisa', 'bank']

export const methodLabel = (method: string): string => ({
  jazzcash: 'JazzCash',
  easypaisa: 'Easypaisa',
  bank: 'Bank transfer',
}[method] ?? method)

const ADVANCE_STATUSES: AdvanceStatus[] = [
  'advance_pending', 'payment_submitted', 'advance_verified', 'cutting', 'dispatched', 'delivered',
]

function money(value: unknown): number | null {
  if (value == null || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? number : null
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeInstructions(raw: unknown): { instructions: PaymentInstructions | null; legacy: string | null } {
  if (typeof raw === 'string') {
    return { instructions: null, legacy: raw.trim() || null }
  }
  if (!raw || typeof raw !== 'object') return { instructions: null, legacy: null }
  const source = raw as Record<string, unknown>
  const methods = (Array.isArray(source.methods) ? source.methods : [])
    .flatMap((entry): PaymentInstructionMethod[] => {
      if (!entry || typeof entry !== 'object') return []
      const item = entry as Record<string, unknown>
      const method = text(item.method).toLowerCase()
      if (!ADVANCE_METHODS.includes(method as AdvanceMethod)) return []
      const accountNumber = text(item.account_number)
      // Never render a method without a real account number from the backend.
      if (!accountNumber) return []
      return [{
        method: method as AdvanceMethod,
        label: text(item.label) || methodLabel(method),
        account_title: text(item.account_title),
        account_number: accountNumber,
        bank_name: text(item.bank_name) || null,
      }]
    })
  const percent = Number(source.advance_percent)
  return {
    legacy: null,
    instructions: {
      advance_percent: Number.isFinite(percent) && percent > 0 && percent < 100 ? percent : ADVANCE_PERCENT,
      // configured only counts when usable methods actually arrived.
      configured: source.configured === true && methods.length > 0,
      methods,
    },
  }
}

function normalizeSubmission(raw: unknown): PaymentSubmission | null {
  if (!raw || typeof raw !== 'object') return null
  const source = raw as Record<string, unknown>
  const status = text(source.status).toLowerCase()
  if (!['submitted', 'verified', 'rejected'].includes(status)) return null
  return {
    status: status as PaymentSubmission['status'],
    method: text(source.method).toLowerCase(),
    amount: money(source.amount),
    transaction_id: text(source.transaction_id),
    rejection_reason: text(source.rejection_reason) || null,
    submitted_at: text(source.submitted_at) || null,
  }
}

/** Normalize any quote/order/tracking payload into safe advance-payment info. */
export function normalizeAdvancePayment(raw: unknown): AdvancePaymentInfo {
  const source = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const status = text(source.advance_status).toLowerCase()
  const { instructions, legacy } = normalizeInstructions(source.payment_instructions)
  return {
    advanceDue: money(source.advance_due),
    balanceDue: money(source.balance_due),
    advanceStatus: ADVANCE_STATUSES.includes(status as AdvanceStatus) ? status as AdvanceStatus : null,
    instructions,
    legacyInstructions: legacy,
    submission: normalizeSubmission(source.payment_submission),
  }
}

export interface PaymentSplit {
  kind: 'advance' | 'cod'
  advancePercent: number
  advance: number
  balance: number
  total: number
}

/**
 * 30/70 split for display. Backend amounts win; when they are missing but a
 * deposit is required, fall back to 30% of the total so the customer still
 * sees the split instead of a blank or a crash.
 */
export function paymentSplit(input: {
  total: unknown
  advanceDue?: unknown
  balanceDue?: unknown
  requiresDeposit?: boolean
  advancePercent?: unknown
}): PaymentSplit {
  const total = money(input.total) ?? 0
  const percentRaw = Number(input.advancePercent)
  const advancePercent = Number.isFinite(percentRaw) && percentRaw > 0 && percentRaw < 100
    ? percentRaw
    : ADVANCE_PERCENT
  const advance = money(input.advanceDue)
  if ((advance == null || advance <= 0) && !input.requiresDeposit) {
    return { kind: 'cod', advancePercent, advance: 0, balance: total, total }
  }
  const advanceAmount = advance != null && advance > 0
    ? Math.min(advance, total || advance)
    : Math.round(total * advancePercent) / 100
  const balance = money(input.balanceDue)
  return {
    kind: 'advance',
    advancePercent,
    advance: advanceAmount,
    balance: balance ?? Math.max(0, total - advanceAmount),
    total,
  }
}

export interface AdvanceStatusView {
  /** English copy keys; translate with $tr at render time. */
  title: string
  body: string
  /** Whether the screenshot submission form should be offered. */
  canSubmit: boolean
  /** Cancellation/refund copy key for this state. */
  cancellation: string
  stepIndex: number
}

export const ADVANCE_STEPS = [
  'Advance pending',
  'Payment submitted',
  'Advance verified',
  'Cutting',
  'Dispatched',
  'Delivered',
] as const

const REFUNDABLE = 'If you cancel before cutting begins, your advance is refunded in full.'
const NOT_REFUNDABLE = 'Cutting has begun, so the advance is no longer refundable if you cancel.'

export function advanceStatusView(info: AdvancePaymentInfo): AdvanceStatusView {
  const rejected = info.submission?.status === 'rejected'
  const status = info.advanceStatus
    ?? (info.submission?.status === 'submitted'
      ? 'payment_submitted'
      : info.submission?.status === 'verified'
        ? 'advance_verified'
        : (info.advanceDue ?? 0) > 0
          ? 'advance_pending'
          : null)

  if (rejected && (status === 'advance_pending' || status === 'payment_submitted')) {
    return {
      title: 'Payment could not be verified',
      body: 'We could not verify your last payment submission. Please check the details below and submit again. Cutting starts only after we verify the advance.',
      canSubmit: true,
      cancellation: REFUNDABLE,
      stepIndex: 0,
    }
  }

  switch (status) {
    case 'payment_submitted':
      return {
        title: 'Payment submitted — verification pending',
        body: 'We have received your payment screenshot and transaction ID. We verify the payment against our account records; cutting starts only after verification, and custom fit then takes 7–10 working days.',
        canSubmit: false,
        cancellation: REFUNDABLE,
        stepIndex: 1,
      }
    case 'advance_verified':
      return {
        title: 'Advance verified',
        body: 'Your advance payment is verified. Cutting will begin shortly, and custom fit takes 7–10 working days from verification. The remaining balance is cash on delivery.',
        canSubmit: false,
        cancellation: REFUNDABLE,
        stepIndex: 2,
      }
    case 'cutting':
      return {
        title: 'Cutting in progress',
        body: 'Your advance is verified and cutting has begun. Custom fit takes 7–10 working days from verification, then your order is dispatched. The remaining balance is cash on delivery.',
        canSubmit: false,
        cancellation: NOT_REFUNDABLE,
        stepIndex: 3,
      }
    case 'dispatched':
      return {
        title: 'Order dispatched',
        body: 'Your order has been dispatched. Please keep the remaining balance ready in cash for delivery.',
        canSubmit: false,
        cancellation: NOT_REFUNDABLE,
        stepIndex: 4,
      }
    case 'delivered':
      return {
        title: 'Order delivered',
        body: 'Your order has been delivered. Thank you for shopping with K. Fabrics Studio.',
        canSubmit: false,
        cancellation: NOT_REFUNDABLE,
        stepIndex: 5,
      }
    default:
      return {
        title: 'Advance payment pending',
        body: 'Pay the advance using one of the payment methods below, then submit your payment screenshot and transaction ID. Cutting starts only after we verify the payment.',
        canSubmit: true,
        cancellation: REFUNDABLE,
        stepIndex: 0,
      }
  }
}

export interface AdvancePaymentFormInput {
  method: string
  amount: string | number
  senderNumber: string
  transactionId: string
  screenshot: { type: string; size: number } | null
}

export type AdvancePaymentFormErrors = Partial<Record<
  'method' | 'amount' | 'senderNumber' | 'transactionId' | 'screenshot', string
>>

/** Client-side validation; messages are English copy keys for $tr. */
export function validateAdvancePaymentForm(input: AdvancePaymentFormInput): AdvancePaymentFormErrors {
  const errors: AdvancePaymentFormErrors = {}

  if (!ADVANCE_METHODS.includes(input.method as AdvanceMethod)) {
    errors.method = 'Choose how you paid: JazzCash, Easypaisa or bank transfer.'
  }

  const amount = Number(input.amount)
  if (!Number.isFinite(amount) || amount <= 0) {
    errors.amount = 'Enter the amount you paid.'
  }

  const sender = input.senderNumber.trim()
  const senderDigits = sender.replace(/\D/g, '')
  if (!/^\+?[0-9][0-9 -]*$/.test(sender) || senderDigits.length < 10 || senderDigits.length > 24) {
    errors.senderNumber = 'Enter the mobile number or account number you paid from.'
  }

  const transactionId = input.transactionId.trim()
  if (!/^[A-Za-z0-9][A-Za-z0-9-]{3,63}$/.test(transactionId)) {
    errors.transactionId = 'Enter the transaction ID from your payment receipt.'
  }

  if (!input.screenshot) {
    errors.screenshot = 'Attach your payment screenshot.'
  } else if (!SCREENSHOT_TYPES.includes(input.screenshot.type as typeof SCREENSHOT_TYPES[number])) {
    errors.screenshot = 'Screenshot must be a JPEG, PNG or WebP image.'
  } else if (input.screenshot.size <= 0 || input.screenshot.size > SCREENSHOT_MAX_BYTES) {
    errors.screenshot = 'Screenshot must be smaller than 5 MB.'
  }

  return errors
}

export function advancePaymentFormData(input: {
  method: string
  amount: string | number
  senderNumber: string
  transactionId: string
  screenshot: Blob
  trackingToken?: string | null
}): FormData {
  const form = new FormData()
  form.append('method', input.method)
  form.append('amount', Number(input.amount).toFixed(2))
  form.append('sender_number', input.senderNumber.trim())
  form.append('transaction_id', input.transactionId.trim())
  form.append('screenshot', input.screenshot)
  // Same guest-access pattern as /orders/track and /orders/receipt.
  if (input.trackingToken) form.append('tracking_token', input.trackingToken)
  return form
}

/** Map a failed submission to a translatable message without leaking raw API text. */
export function advancePaymentErrorKey(error: unknown): string {
  const failure = error as { status?: number; statusCode?: number; data?: { errors?: Record<string, string[]> } } | undefined
  const errors = failure?.data?.errors ?? {}
  if (errors.transaction_id) {
    return 'This transaction ID could not be accepted. It may already have been used — check it and try again, or contact us on WhatsApp.'
  }
  if (errors.screenshot) return 'The screenshot could not be accepted. Attach a JPEG, PNG or WebP image smaller than 5 MB.'
  if (errors.amount) return 'The amount could not be accepted. Check the advance amount and try again.'
  if (errors.sender_number) return 'The sender number could not be accepted. Check it and try again.'
  if (errors.method) return 'Choose how you paid: JazzCash, Easypaisa or bank transfer.'
  const status = failure?.statusCode || failure?.status
  if (status === 404 || status === 403 || status === 401) {
    return 'We could not verify this order. Open it from your tracking code and try again, or contact us on WhatsApp.'
  }
  if (status === 409) {
    return 'This order no longer needs an advance payment submission. Check the order status above.'
  }
  return 'Could not submit your payment. Check your connection and try again.'
}
