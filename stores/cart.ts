import { defineStore } from 'pinia'
import { useAnalytics } from '~/composables/useAnalytics'
import { analyticsItem } from '~/utils/analytics'
import { standardCartItems } from '~/utils/cart-privacy'
import { shippingFeeForItemCount } from '~/utils/shipping'

/** add_to_cart with catalog data only — measurements never leave the bag. */
function trackAddToCart(item: Parameters<typeof analyticsItem>[0]) {
  try {
    const analytics = analyticsItem(item)
    if (!analytics) return
    useAnalytics().track('add_to_cart', {
      currency: 'PKR',
      value: (analytics.price ?? 0) * (analytics.quantity ?? 1),
      items: [analytics],
    })
  } catch { /* Analytics must never break shopping. */ }
}

export interface CustomFittingMeasurements {
  unit: 'inches' | 'cm'
  shirt_length?: number | null
  shoulder?: number | null
  chest?: number | null
  waist?: number | null
  hips?: number | null
  sleeve_length?: number | null
  armhole?: number | null
  daman?: number | null
  neck_front?: number | null
  neck_back?: number | null
  trouser_length?: number | null
  trouser_waist?: number | null
  pancha?: number | null
  neck_style?: string
  sleeve_style?: string
  trouser_style?: string
  special_instructions?: string
}

export type TailoringMeasurementMethod = 'manual' | 'sample'

export interface CartItem {
  id: string
  type: 'product' | 'stitching'
  productId?: number
  variantId?: number
  serviceId?: number
  addonId?: number
  isAddon?: boolean
  parentProductId?: number
  selectedSize?: string
  name: string
  slug?: string
  size?: string
  color?: string
  price: number
  image?: string
  quantity: number
  estimatedDays?: number
  customFitting?: CustomFittingMeasurements | null
  measurementMethod?: TailoringMeasurementMethod
  designReferenceImage?: string | null
  neckStyle?: string
  sleeveStyle?: string
  trouserStyle?: string
  specialInstructions?: string
  measurements?: CustomFittingMeasurements | null
}

export const useCartStore = defineStore('cart', {
  state: () => ({
    items: [] as CartItem[],
    isOpen: false,
    initialized: false,
  }),

  getters: {
    totalItems: (state): number => {
      return state.items.reduce((total, item) => total + item.quantity, 0)
    },

    subtotal: (state): number => {
      return state.items.reduce((total, item) => total + (item.price * item.quantity), 0)
    },

    hasTailoring: (state): boolean => {
      return state.items.some(item => 
        item.type === 'stitching' || (item.type === 'product' && Boolean(item.customFitting))
      )
    },

    // Locked launch decision: flat Rs. 300 on every order, no free-shipping threshold.
    shippingFee: (state): number => shippingFeeForItemCount(state.items.length),

    totalAmount(): number {
      return this.subtotal + this.shippingFee
    },
  },

  actions: {
    initCart() {
      if (!import.meta.client || this.initialized) return
      this.initialized = true
      try {
        const saved = localStorage.getItem('k_fabrics_cart')
        if (saved) this.items = standardCartItems(JSON.parse(saved))
      } catch {
        // Ignore invalid browser storage.
      } finally {
        this.persist()
        try { localStorage.removeItem('k_fabrics_cart_session') } catch { /* Storage unavailable. */ }
      }
    },

    persist() {
      if (!import.meta.client) return
      try {
        localStorage.setItem('k_fabrics_cart', JSON.stringify(standardCartItems(this.items)))
      } catch {
        // The bag still works in memory if persistent storage is unavailable.
      }
    },

    toggleCart(open?: boolean) {
      this.isOpen = open !== undefined ? open : !this.isOpen
    },

    openCart() {
      this.isOpen = true
    },

    closeCart() {
      this.isOpen = false
    },

    addProduct(product: {
      productId: number
      variantId: number
      name: string
      slug: string
      size: string
      color?: string
      price: number
      image?: string
      quantity?: number
      customFitting?: CustomFittingMeasurements | null
    }) {
      const isCustom = Boolean(product.customFitting)
      const qty = Math.min(20, Math.max(1, product.quantity || 1))

      if (!isCustom) {
        // Standard item - check if identical line item already exists
        const existing = this.items.find(
          item => item.type === 'product' && item.variantId === product.variantId && !item.customFitting
        )
        if (existing) {
          existing.quantity = Math.min(20, existing.quantity + qty)
          this.persist()
          this.openCart()
          trackAddToCart({ slug: product.slug, productId: product.productId, variantId: product.variantId, price: product.price, quantity: qty })
          return
        }
      }

      // Add as new line item
      const lineId = `product-${product.productId}-${product.variantId}-${Date.now()}-${this.items.length}`
      this.items.push({
        id: lineId,
        type: 'product',
        productId: product.productId,
        variantId: product.variantId,
        name: product.name,
        slug: product.slug,
        size: product.size,
        color: product.color,
        price: product.price,
        image: product.image,
        quantity: qty,
        customFitting: product.customFitting || null,
      })

      this.persist()
      this.openCart()
      trackAddToCart({ slug: product.slug, productId: product.productId, variantId: product.variantId, price: product.price, quantity: qty })
    },

    addStitchingService(booking: {
      serviceId: number
      serviceName: string
      price: number
      estimatedDays: number
      measurementMethod: TailoringMeasurementMethod
      designReferenceImage?: string | null
      neckStyle?: string
      sleeveStyle?: string
      trouserStyle?: string
      specialInstructions?: string
      measurements?: CustomFittingMeasurements | null
    }) {
      const lineId = `stitching-${booking.serviceId}-${Date.now()}-${this.items.length}`
      this.items.push({
        id: lineId,
        type: 'stitching',
        serviceId: booking.serviceId,
        name: booking.serviceName,
        price: booking.price,
        quantity: 1,
        estimatedDays: booking.estimatedDays,
        measurementMethod: booking.measurementMethod,
        designReferenceImage: booking.designReferenceImage,
        neckStyle: booking.neckStyle,
        sleeveStyle: booking.sleeveStyle,
        trouserStyle: booking.trouserStyle,
        specialInstructions: booking.specialInstructions,
        measurements: booking.measurements,
      })

      this.persist()
      this.openCart()
      trackAddToCart({ serviceId: booking.serviceId, price: booking.price, quantity: 1 })
    },

    updateQuantity(id: string, delta: number) {
      const item = this.items.find(i => i.id === id)
      if (!item || item.type !== 'product' || item.customFitting) return

      const newQty = item.quantity + delta
      if (newQty <= 0) {
        this.removeItem(id)
      } else {
        item.quantity = Math.min(20, newQty)
        this.persist()
      }
    },

    removeItem(id: string) {
      this.items = this.items.filter(i => i.id !== id)
      this.persist()
    },

    clearCart() {
      this.items = []
      this.persist()
    },
  },
})
