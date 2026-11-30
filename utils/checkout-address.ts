import type { CheckoutCustomer } from './checkout'

export interface SavedCheckoutAddress {
  id: number
  label: string
  recipient_name: string
  phone: string
  address: string
  city: string
  is_default: boolean
}

export interface CheckoutCity {
  id: string
  label: string
}

type Recipient = Pick<CheckoutCustomer, 'customer_name' | 'customer_phone' | 'shipping_address' | 'city'>

const normalizeCity = (city: string) => city.trim().replace(/\s+/g, ' ').toLowerCase()

export function resolveCheckoutCity(city: string, verifiedCities: readonly CheckoutCity[]): string | null {
  if (!verifiedCities.length) return city
  const normalized = normalizeCity(city)
  const match = verifiedCities.find(item => item.id === city)
    ?? verifiedCities.find(item => normalizeCity(item.label) === normalized)
  return match?.id ?? null
}

export function checkoutRecipient(
  address: SavedCheckoutAddress, verifiedCities: readonly CheckoutCity[],
): Recipient | null {
  const city = resolveCheckoutCity(address.city, verifiedCities)
  if (city === null) return null
  return {
    customer_name: address.recipient_name,
    customer_phone: address.phone,
    shipping_address: address.address,
    city,
  }
}

export function matchesCheckoutRecipient(customer: Recipient, recipient: Recipient): boolean {
  return customer.customer_name === recipient.customer_name
    && customer.customer_phone === recipient.customer_phone
    && customer.shipping_address === recipient.shipping_address
    && customer.city === recipient.city
}
