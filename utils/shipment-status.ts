export type CourierReturnState = 'in_transit' | 'received' | 'inspected'

export function courierReturnLabel(state?: CourierReturnState | null): string | undefined {
  switch (state) {
    case 'in_transit': return 'Undelivered: returning to the store'
    case 'received': return 'Undelivered: received back by the store'
    case 'inspected': return 'Undelivered: return inspection complete'
    default: return undefined
  }
}

export const noCodDue = 'No cash on delivery due'
export const codReconciling = 'Courier settlement pending'
