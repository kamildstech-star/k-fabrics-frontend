import type { CartItem, CustomFittingMeasurements } from '../stores/cart'
import type { AdvanceStatus, PaymentInstructions, PaymentSubmission } from './advance-payment'
import { botCheckFields } from './bot-check.ts'
import type { OrderReceipt } from './order-receipt'

type Money = number | string

export interface PaymentOption {
  id: string
  label: string
  requires_otp: boolean
}

export interface CheckoutQuote {
  subtotal: Money
  shipping_fee: Money
  discount_amount: Money
  total_amount: Money
  advance_due: Money
  balance_due: Money
  advance_status?: AdvanceStatus | null
  payment_instructions?: PaymentInstructions | string | null
  payment_submission?: PaymentSubmission | null
  requires_deposit: boolean
  has_tailoring: boolean
  checkout_block_reason: string | null
  payment_options: PaymentOption[]
  items: Array<{ product_id: number; variant_id: number; quantity: number; unit_price: Money; total_price: Money }>
  standalone_stitchings: Array<{ stitching_service_id: number; stitching_fee: Money }>
}

export interface PlacedOrder {
  order_number: string
  receipt?: OrderReceipt | null
  tracking_token?: string | null
  payment_method: string
  payment_status: string
  order_status: string
  cod_confirmation_expires_at?: string | null
  total_amount: Money
  advance_due?: Money | null
  balance_due?: Money | null
  advance_status?: AdvanceStatus | null
  payment_instructions?: PaymentInstructions | string | null
  payment_submission?: PaymentSubmission | null
  next_payment_amount?: Money | null
  next_payment_type?: 'advance' | 'balance' | null
}

export interface OrderTracking {
  order_number: string
  order_status: string
  payment_status: string
  cod_confirmation_expires_at?: string | null
  cancellation_reason_code?: string | null
  courier_name?: string | null
  tracking_number?: string | null
  created_at: string
  stitching_requests: Array<{ request_type: string; status: string }>
  total_amount?: Money | null
  advance_due?: Money | null
  balance_due?: Money | null
  advance_status?: AdvanceStatus | null
  payment_instructions?: PaymentInstructions | string | null
  payment_submission?: PaymentSubmission | null
  bank_balance?: { advance_remaining: number; balance_remaining: number } | null
}

export interface CheckoutCustomer {
  customer_name: string
  customer_phone: string
  customer_email: string
  shipping_address: string
  /** Optional area / nearby landmark; helps the courier find the address. */
  shipping_area_landmark?: string
  city: string
  /** Optional second number the courier can call if the main one is busy. */
  alternate_phone?: string
  notes: string
  payment_method: string
}

/** Fields that get an inline error under the input on the checkout form. */
export const checkoutFieldNames = [
  'customer_name', 'customer_phone', 'alternate_phone', 'customer_email',
  'shipping_address', 'shipping_area_landmark', 'city', 'notes', 'payment_method',
] as const
export type CheckoutFieldName = typeof checkoutFieldNames[number]
export type CheckoutFieldErrors = Partial<Record<CheckoutFieldName | 'terms', string>>

const phoneDigits = (value: string) => value.replace(/[\s()-]/g, '')

/** Pakistani mobile in local (03xx…) or international (+92 3xx…) form.
 *  Landlines are accepted too: couriers mainly need a reachable number. */
export function isValidCheckoutPhone(value: string): boolean {
  const compact = phoneDigits(value.trim())
  return /^\+?\d{10,15}$/.test(compact)
}

/**
 * Client-side checkout validation, run before anything is sent so every
 * problem appears under its own field (Urdu + English via $tr) instead of
 * one collapsed message after a round-trip. The backend still validates;
 * its 422 field errors are mapped by checkoutFieldErrorsFromApi below.
 */
export function validateCheckoutCustomer(
  customer: CheckoutCustomer,
  options: { termsAccepted: boolean },
): CheckoutFieldErrors {
  const errors: CheckoutFieldErrors = {}
  if (!customer.customer_name.trim()) errors.customer_name = 'Please enter your full name.'
  if (!customer.customer_phone.trim()) {
    errors.customer_phone = 'Please enter your mobile phone number.'
  } else if (!isValidCheckoutPhone(customer.customer_phone)) {
    errors.customer_phone = 'Enter a valid mobile number, for example 03XX XXXXXXX.'
  }
  const alternate = (customer.alternate_phone ?? '').trim()
  if (alternate && !isValidCheckoutPhone(alternate)) {
    errors.alternate_phone = 'Enter a valid alternate phone number, or leave it empty.'
  } else if (alternate && phoneDigits(alternate) === phoneDigits(customer.customer_phone.trim())) {
    errors.alternate_phone = 'The alternate number is the same as your mobile number.'
  }
  const email = customer.customer_email.trim()
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.customer_email = 'Enter a valid email address, or leave it empty.'
  }
  if (!customer.shipping_address.trim()) {
    errors.shipping_address = 'Please enter your street address.'
  }
  if (!customer.city.trim()) errors.city = 'Please choose your delivery city.'
  if (!customer.payment_method.trim()) errors.payment_method = 'Please choose a payment method.'
  if (!options.termsAccepted) {
    errors.terms = 'Please tick this box to confirm you agree to the delivery and returns policies.'
  }
  return errors
}

/**
 * Map a backend 422 `errors` object onto checkout fields so each message
 * renders under its input. Unknown keys are returned separately so the
 * page can still show them in the summary alert instead of dropping them.
 */
export function checkoutFieldErrorsFromApi(
  apiErrors: Record<string, string[] | string> | null | undefined,
): { fieldErrors: CheckoutFieldErrors, otherMessages: string[] } {
  const fieldErrors: CheckoutFieldErrors = {}
  const otherMessages: string[] = []
  for (const [key, value] of Object.entries(apiErrors ?? {})) {
    const message = Array.isArray(value) ? value[0] : value
    if (!message) continue
    if ((checkoutFieldNames as readonly string[]).includes(key)) {
      fieldErrors[key as CheckoutFieldName] = message
    } else {
      otherMessages.push(message)
    }
  }
  return { fieldErrors, otherMessages }
}

export const formatPrice = (amount: Money) => 'Rs. ' + Number(amount).toLocaleString('en-PK', {
  maximumFractionDigits: 2,
})

const measurementFields = [
  'shirt_length', 'shoulder', 'chest', 'waist', 'hips', 'sleeve_length', 'armhole', 'daman',
  'neck_front', 'neck_back', 'trouser_length', 'trouser_waist', 'pancha',
] as const

export function convertMeasurements(measurements: CustomFittingMeasurements, unit: CustomFittingMeasurements['unit']) {
  if (measurements.unit === unit) return
  const factor = unit === 'cm' ? 2.54 : 1 / 2.54
  for (const field of measurementFields) {
    const value = measurements[field]
    if (value == null || String(value).trim() === '' || !Number.isFinite(Number(value))) continue
    measurements[field] = Math.round(Number(value) * factor * 100) / 100
  }
  measurements.unit = unit
}

export function hasNumericMeasurements(measurements: CustomFittingMeasurements) {
  return measurementFields.some(field => typeof measurements[field] === 'number' && measurements[field]! > 0)
}

const shirtMeasurements = {
  shirt_length: 'shirt length',
  shoulder: 'shoulder width',
  chest: 'chest/bust',
  waist: 'shirt waist',
  hips: 'hips',
  sleeve_length: 'sleeve length',
} as const

const trouserMeasurements = {
  trouser_length: 'trouser length',
  trouser_waist: 'trouser waist',
} as const

export function requiredMeasurementLabels(measurements?: CustomFittingMeasurements | null, includeTrousers = true): string[] {
  const required = includeTrousers ? { ...shirtMeasurements, ...trouserMeasurements } : shirtMeasurements
  return Object.entries(required)
    .filter(([field]) => {
      const value = measurements?.[field as keyof typeof shirtMeasurements | keyof typeof trouserMeasurements]
      return typeof value !== 'number' || !Number.isFinite(value) || value <= 0
    })
    .map(([, label]) => label)
}

export function measurementPayload(measurements?: CustomFittingMeasurements | null, includeStyle = false) {
  if (!measurements) return null
  const result: CustomFittingMeasurements = { unit: measurements.unit }
  for (const field of measurementFields) {
    const value = measurements[field]
    if (value == null || String(value).trim() === '') continue
    const number = Number(value)
    if (!Number.isFinite(number) || number < 0.01 || number > 300 || Number(number.toFixed(2)) !== number) {
      throw new Error('Measurement values must be between 0.01 and 300, with up to two decimal places. Please update your tailoring details.')
    }
    result[field] = number
  }
  if (includeStyle) {
    for (const field of ['neck_style', 'sleeve_style', 'trouser_style', 'special_instructions'] as const) {
      if (measurements[field]?.trim()) result[field] = measurements[field]?.trim()
    }
  }
  return result
}

export function checkoutCart(items: CartItem[], coupon?: string) {
  const unsupported = items.find(item =>
    item.type === 'product'
      ? !item.productId || !item.variantId || item.isAddon || item.addonId || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 20
      : !item.serviceId || item.quantity !== 1 || !item.measurementMethod,
  )
  if (unsupported) {
    throw new Error(`Please remove “${unsupported.name}” from your bag or add it again as a supported product or tailoring booking.`)
  }

  const products = items.filter(item => item.type === 'product')
  const bookings = items.filter(item => item.type === 'stitching')
  if (products.length > 25 || bookings.length > 5) throw new Error('A single order can have up to 25 product lines and 5 stitching bookings. Remove an item or split your order.')
  return {
    products,
    bookings,
    body: {
      items: products.map(item => ({
        product_id: item.productId!,
        variant_id: item.variantId!,
        quantity: item.quantity,
        custom_fitting: measurementPayload(item.customFitting, true),
      })),
      standalone_stitchings: bookings.map(item => ({
        stitching_service_id: item.serviceId!,
        fabric_delivery_method: 'courier_by_customer',
        measurement_method: item.measurementMethod!,
        neck_style: item.neckStyle || null,
        sleeve_style: item.sleeveStyle || null,
        trouser_style: item.trouserStyle || null,
        special_instructions: item.specialInstructions || null,
        measurements: item.measurementMethod === 'manual' ? measurementPayload(item.measurements) : null,
      })),
      ...(coupon ? { coupon_code: coupon } : {}),
    },
  }
}

const imageExtensions: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
}

function designImage(data: string) {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(data)
  if (!match) throw new Error('Please reattach your design reference as a JPEG, PNG or WebP image.')
  const bytes = Uint8Array.from(atob(match[2]!), char => char.charCodeAt(0))
  if (bytes.length > 5 * 1024 * 1024) throw new Error('Design reference images cannot be larger than 5 MB.')
  const mime = match[1]!
  return { blob: new Blob([bytes], { type: mime }), extension: imageExtensions[mime] }
}

export function orderForm(input: {
  customer: CheckoutCustomer
  items: CartItem[]
  quote: CheckoutQuote
  coupon?: string
  verificationToken?: string
  /** Current storefront language; the backend stores it on the order and
   *  sends email/WhatsApp notifications in that language (en|ur). */
  locale?: 'en' | 'ur'
  /** Guest-checkout bot check; see utils/bot-check.ts. */
  botCheck?: { honeypot?: string; formStartedAt?: number; captchaToken?: string }
}) {
  const { body, bookings } = checkoutCart(input.items, input.coupon)
  const form = new FormData()
  for (const [key, value] of Object.entries(input.customer)) {
    if (typeof value !== 'string') continue
    const trimmed = value.trim()
    if (trimmed) form.append(key, trimmed)
  }
  form.append('expected_total_amount', Number(input.quote.total_amount).toFixed(2))
  // Notification language for the order; anything but Urdu is English,
  // matching the storefront's own default.
  form.append('locale', input.locale === 'ur' ? 'ur' : 'en')
  if (input.verificationToken) form.append('verification_token', input.verificationToken)
  // Bot-check fields are always present (empty when CAPTCHA is off / the
  // honeypot is untouched, which is the normal human case) so the backend
  // contract is identical with or without CAPTCHA configured.
  const botCheck = botCheckFields(input.botCheck ?? {})
  form.append('website', botCheck.website)
  form.append('form_started_at', botCheck.form_started_at)
  form.append('captcha_token', botCheck.captcha_token)
  if (body.items.length) form.append('items', JSON.stringify(body.items))
  if (input.coupon) form.append('coupon_code', input.coupon)
  if (body.standalone_stitchings.length) {
    form.append('standalone_stitchings', JSON.stringify(body.standalone_stitchings))
    bookings.forEach((booking, index) => {
      if (!booking.designReferenceImage) return
      const { blob, extension } = designImage(booking.designReferenceImage)
      form.append(`design_reference_images[${index}]`, blob, `reference-${index + 1}.${extension}`)
    })
  }
  return form
}

export function requestKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), byte => byte.toString(16).padStart(2, '0')).join('')
}
