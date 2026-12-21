export interface DeliveryCoverage {
  coverage_mode: 'manual' | 'verified_list'
  cities: Array<{ id: string; label: string }>
  standard_fee: number
  free_shipping_at: number | null
}

export function useDeliveryCoverage() {
  const { public: { apiBase } } = useRuntimeConfig()
  const { data, status, refresh } = useLazyFetch<{ data: DeliveryCoverage }>(`${apiBase}/checkout/delivery`, {
    key: 'checkout-delivery-coverage', timeout: 5000, retry: false,
  })
  const delivery = computed(() => data.value?.data)
  return { delivery, deliveryStatus: status, refreshDelivery: refresh }
}
