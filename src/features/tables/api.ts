import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore'
import { tableConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'
import type { Reservation, TableShape, TableStatus } from '@shared/types/firestore'

/**
 * The fields the admin edits in the table dialog. Geometry is deliberately
 * absent: it is owned by the floor plan (updateTableLayout) and set once at
 * creation. A full-document write would carry the x/y read when the dialog
 * opened, silently undoing a drag — or a `status: 'occupied'` set by a waiter
 * seating the table in the meantime. Same reasoning as IngredientDraft.
 */
export interface TableDraft {
  number: number
  capacity: number
  shape: TableShape
  status: TableStatus
  reservation: Reservation | null
}

export interface TableGeometry {
  x: number
  y: number
  width: number
  height: number
}

export function createTable(id: string, draft: TableDraft, geometry: TableGeometry) {
  const ref = doc(db, 'tables', id).withConverter(tableConverter)
  return setDoc(ref, { id, ...draft, ...geometry })
}

/** Patches only the edited fields — never the floor-plan geometry. */
export function updateTable(id: string, draft: TableDraft) {
  return updateDoc(doc(db, 'tables', id), { ...draft })
}

export function updateTableLayout(id: string, layout: TableGeometry) {
  return updateDoc(doc(db, 'tables', id), { ...layout })
}

export function reserveTable(id: string, reservation: Reservation) {
  return updateDoc(doc(db, 'tables', id), {
    status: 'reserved',
    reservation,
  })
}

/**
 * Throws when the table's open order still has an unpaid bill.
 *
 * Advisory, not authoritative: the client SDK cannot run this query inside
 * the transaction below, so a bill created in the same instant could slip
 * past. The authoritative path is settleBill, which frees the table itself
 * once the last bill is settled — this only stops the manual override from
 * discarding a bill nobody has paid.
 */
async function assertNoUnpaidBills(orderId: string): Promise<void> {
  const bills = await getDocs(
    query(collection(db, 'bills'), where('orderId', '==', orderId)),
  )
  if (bills.docs.some((d) => d.get('paid') !== true)) {
    throw new Error('UNPAID_BILLS')
  }
}

/** Frees a table: clears any reservation and sets status to free.
 *  Pass the open order's id to close it atomically in the same transaction,
 *  preventing an orphaned order. Without an order id a plain updateDoc is used. */
export async function freeTable(id: string, openOrderId?: string | null) {
  if (!openOrderId) {
    return updateDoc(doc(db, 'tables', id), { status: 'free', reservation: null })
  }
  await assertNoUnpaidBills(openOrderId)
  return runTransaction(db, async (tx) => {
    tx.update(doc(db, 'orders', openOrderId), { status: 'closed', updatedAt: serverTimestamp() })
    tx.update(doc(db, 'tables', id), { status: 'free', reservation: null })
  })
}

/** Saves the edited fields with status free and atomically closes the given open order.
 *  Use this from TableDialog when the admin picks "Szabad" while an open order exists,
 *  so the field edits and the order close land in a single atomic write. */
export async function updateTableFreeingOrder(
  id: string,
  draft: TableDraft,
  openOrderId: string,
) {
  await assertNoUnpaidBills(openOrderId)
  return runTransaction(db, async (tx) => {
    tx.update(doc(db, 'orders', openOrderId), { status: 'closed', updatedAt: serverTimestamp() })
    tx.update(doc(db, 'tables', id), { ...draft })
  })
}

export function clearReservation(id: string) {
  return freeTable(id)
}

/** Only call when table.status !== 'occupied' */
export function deleteTable(id: string) {
  return deleteDoc(doc(db, 'tables', id))
}
