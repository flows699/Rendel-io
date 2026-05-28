import type { Bill, OrderItem } from '@shared/types/firestore'

export function calcItemTotal(priceHufSnapshot: number, quantity: number): number {
  return priceHufSnapshot * quantity
}

export function calcItemsTotal(items: Pick<OrderItem, 'priceHufSnapshot' | 'quantity'>[]): number {
  return items.reduce((sum, i) => sum + calcItemTotal(i.priceHufSnapshot, i.quantity), 0)
}

export function filterUnassignedItems(items: OrderItem[]): OrderItem[] {
  return items.filter((i) => !i.billId)
}

export function isAllBillsPaid(bills: Bill[], unassignedItems: OrderItem[]): boolean {
  return bills.length > 0 && unassignedItems.length === 0 && bills.every((b) => b.paid)
}
