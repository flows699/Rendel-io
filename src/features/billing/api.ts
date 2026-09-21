import {
  collection,
  deleteField,
  doc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from 'firebase/firestore'
import { billConverter, orderItemConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'
import type { Bill, PaymentCurrency } from '@shared/types/firestore'
import { planAllocation, type UnassignedGroup } from './utils'

export interface BillLineSelection {
  group: UnassignedGroup
  /** How many units of this group go on the new bill (clamped to group.totalQuantity). */
  quantity: number
}

/**
 * Creates a bill from a per-unit selection. A group whose selected quantity
 * doesn't line up with whole docs gets its plan's one `partial` doc split in
 * the same transaction: the original doc's quantity shrinks and a new doc
 * carries the taken quantity onto the bill. Schema-compatible with the
 * pre-split model — Bill.itemIds / OrderItem.billId are unchanged.
 */
export async function createBill(
  tableId: string,
  orderId: string,
  selections: BillLineSelection[],
): Promise<string> {
  const itemsCol = collection(db, 'orders', orderId, 'items')
  const billRef = doc(collection(db, 'bills'))

  // Pre-generate the new-doc refs so their ids are known for Bill.itemIds
  // before the transaction (Firestore transactions can't return values to
  // build subsequent doc refs mid-flight).
  const plans = selections
    .map((sel) => ({ sel, plan: planAllocation(sel.group.items, sel.quantity) }))
    .filter(({ plan }) => plan.wholeItemIds.length > 0 || plan.partial)

  const partialNewRefs = new Map<string, ReturnType<typeof doc>>()
  for (const { plan } of plans) {
    if (plan.partial) partialNewRefs.set(plan.partial.itemId, doc(itemsCol))
  }

  let totalHuf = 0
  const itemIds: string[] = []
  for (const { sel, plan } of plans) {
    for (const id of plan.wholeItemIds) itemIds.push(id)
    if (plan.partial) itemIds.push(partialNewRefs.get(plan.partial.itemId)!.id)
    const wholeQty = plan.wholeItemIds.reduce(
      (sum, id) => sum + (sel.group.items.find((i) => i.id === id)?.quantity ?? 0),
      0,
    )
    const taken = wholeQty + (plan.partial?.take ?? 0)
    totalHuf += sel.group.priceHufSnapshot * taken
  }

  await runTransaction(db, async (tx) => {
    // All reads before writes (Firestore transaction rule).
    const affectedIds = new Set<string>()
    for (const { plan } of plans) {
      for (const id of plan.wholeItemIds) affectedIds.add(id)
      if (plan.partial) affectedIds.add(plan.partial.itemId)
    }
    const snaps = new Map(
      await Promise.all(
        Array.from(affectedIds).map(
          async (id) =>
            [id, await tx.get(doc(itemsCol, id).withConverter(orderItemConverter))] as const,
        ),
      ),
    )

    for (const { plan } of plans) {
      for (const id of plan.wholeItemIds) {
        const current = snaps.get(id)?.data()
        if (!current || current.billId) {
          throw new Error(`Item ${id} already assigned to a bill`)
        }
      }
      if (plan.partial) {
        const current = snaps.get(plan.partial.itemId)?.data()
        if (!current || current.billId || current.quantity < plan.partial.take) {
          throw new Error(`Item ${plan.partial.itemId} can't be split as planned`)
        }
      }
    }

    tx.set(billRef.withConverter(billConverter), {
      id: billRef.id,
      tableId,
      orderId,
      itemIds,
      totalHuf,
      tipHuf: 0,
      paid: false,
      paidAt: null,
      createdAt: serverTimestamp() as never,
    })

    for (const { plan } of plans) {
      for (const id of plan.wholeItemIds) {
        tx.update(doc(itemsCol, id), { billId: billRef.id })
      }
      if (plan.partial) {
        const original = snaps.get(plan.partial.itemId)!.data()!
        const newRef = partialNewRefs.get(plan.partial.itemId)!
        tx.update(doc(itemsCol, plan.partial.itemId), { quantity: plan.partial.remain })
        // Firestore rejects `undefined` field values (no ignoreUndefinedProperties
        // configured) — only include completedBy when the original actually has it.
        tx.set(newRef.withConverter(orderItemConverter), {
          id: newRef.id,
          productId: original.productId,
          productNameSnapshot: original.productNameSnapshot,
          priceHufSnapshot: original.priceHufSnapshot,
          quantity: plan.partial.take,
          status: 'served',
          createdAt: original.createdAt,
          completedAt: original.completedAt ?? null,
          billId: billRef.id,
          ...(original.completedBy ? { completedBy: original.completedBy } : {}),
        })
      }
    }
  })

  return billRef.id
}

/** Unassigns a still-unpaid bill's items and deletes it (fixing a bad split). */
export async function releaseBill(billId: string, orderId: string): Promise<void> {
  await runTransaction(db, async (tx) => {
    const billRef = doc(db, 'bills', billId).withConverter(billConverter)
    const billSnap = await tx.get(billRef)
    const bill = billSnap.data() as Bill | undefined
    if (!bill) throw new Error('Bill not found')
    if (bill.paid) throw new Error('Cannot release a paid bill')

    for (const itemId of bill.itemIds) {
      tx.update(doc(db, 'orders', orderId, 'items', itemId), { billId: deleteField() })
    }
    tx.delete(billRef)
  })
}

export interface BillPayment {
  currency: PaymentCurrency
  /** Amount handed over in the minor unit of `currency` (Ft, or euro cent). */
  paidAmountMinor: number
  /** Rate used for the conversion, null for a HUF payment. */
  eurRateHuf: number | null
}

export async function markBillPaid(
  billId: string,
  tableId: string,
  orderId: string,
  tipHuf: number,
  payment: BillPayment,
): Promise<void> {
  // The sibling bill ids are collected outside the transaction because the
  // client SDK cannot run a query inside one. Their *state* is read inside it,
  // so two waiters paying the last two bills at the same time force a retry
  // instead of both observing "not all paid" and stranding the table as occupied.
  const snap = await getDocs(
    query(
      collection(db, 'bills').withConverter(billConverter),
      where('orderId', '==', orderId),
    ),
  )
  const otherBillIds = snap.docs.map((d) => d.id).filter((id) => id !== billId)

  await runTransaction(db, async (tx) => {
    // All reads before writes (Firestore transaction rule).
    const otherSnaps = await Promise.all(
      otherBillIds.map((id) => tx.get(doc(db, 'bills', id).withConverter(billConverter))),
    )
    // The bill being settled right now counts as paid.
    const allPaid = otherSnaps.every((s) => s.data()?.paid === true)

    // The payment record is written in the same update as `paid`, so a settled
    // bill can never exist without the currency and rate it was settled at.
    tx.update(doc(db, 'bills', billId), {
      paid: true,
      paidAt: serverTimestamp(),
      tipHuf,
      paymentCurrency: payment.currency,
      paidAmountMinor: payment.paidAmountMinor,
      eurRateHuf: payment.eurRateHuf,
    })

    if (allPaid) {
      tx.update(doc(db, 'orders', orderId), {
        status: 'closed',
        updatedAt: serverTimestamp(),
      })
      tx.update(doc(db, 'tables', tableId), { status: 'free' })
    }
  })
}
