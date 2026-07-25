import {
  collection,
  doc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore'
import { billConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'
import type { OrderItem } from '@shared/types/firestore'

export async function createBill(
  tableId: string,
  orderId: string,
  selectedItems: OrderItem[],
): Promise<string> {
  const totalHuf = selectedItems.reduce(
    (sum, item) => sum + item.priceHufSnapshot * item.quantity,
    0,
  )
  const itemIds = selectedItems.map((i) => i.id)
  const billRef = doc(collection(db, 'bills'))

  await runTransaction(db, async (tx) => {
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
    for (const itemId of itemIds) {
      tx.update(doc(db, 'orders', orderId, 'items', itemId), { billId: billRef.id })
    }
  })

  return billRef.id
}

export async function markBillPaid(
  billId: string,
  tableId: string,
  orderId: string,
  tipHuf = 0,
): Promise<void> {
  await updateDoc(doc(db, 'bills', billId), {
    paid: true,
    paidAt: serverTimestamp(),
    tipHuf,
  })

  const snap = await getDocs(
    query(
      collection(db, 'bills').withConverter(billConverter),
      where('orderId', '==', orderId),
    ),
  )
  // Re-read after our write to get the latest state; treat the just-paid bill as paid
  const allPaid = snap.docs.every((d) => {
    const bill = d.data()
    return bill.id === billId ? true : bill.paid
  })

  if (allPaid) {
    // Atomic: both writes must succeed together so a table can never be
    // stranded as 'occupied' with no matching open order.
    await runTransaction(db, async (tx) => {
      tx.update(doc(db, 'orders', orderId), {
        status: 'closed',
        updatedAt: serverTimestamp(),
      })
      tx.update(doc(db, 'tables', tableId), { status: 'free' })
    })
  }
}
