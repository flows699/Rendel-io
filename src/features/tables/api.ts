import {
  deleteDoc,
  doc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore'
import { tableConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'
import type { Reservation, Table } from '@shared/types/firestore'

export function saveTable(table: Table) {
  const ref = doc(db, 'tables', table.id).withConverter(tableConverter)
  return setDoc(ref, table)
}

export function updateTableLayout(
  id: string,
  layout: { x: number; y: number; width: number; height: number },
) {
  return updateDoc(doc(db, 'tables', id), layout)
}

export function reserveTable(id: string, reservation: Reservation) {
  return updateDoc(doc(db, 'tables', id), {
    status: 'reserved',
    reservation,
  })
}

/** Frees a table: clears any reservation and sets status to free.
 *  Pass the open order's id to close it atomically in the same transaction,
 *  preventing an orphaned order. Without an order id a plain updateDoc is used. */
export function freeTable(id: string, openOrderId?: string | null) {
  if (!openOrderId) {
    return updateDoc(doc(db, 'tables', id), { status: 'free', reservation: null })
  }
  return runTransaction(db, async (tx) => {
    tx.update(doc(db, 'orders', openOrderId), { status: 'closed', updatedAt: serverTimestamp() })
    tx.update(doc(db, 'tables', id), { status: 'free', reservation: null })
  })
}

/** Saves all table fields with status free and atomically closes the given open order.
 *  Use this from TableDialog when the admin picks "Szabad" while an open order exists,
 *  so the field edits and the order close land in a single atomic write. */
export function saveTableFreeingOrder(table: Table, openOrderId: string) {
  return runTransaction(db, async (tx) => {
    tx.update(doc(db, 'orders', openOrderId), { status: 'closed', updatedAt: serverTimestamp() })
    tx.set(doc(db, 'tables', table.id).withConverter(tableConverter), table)
  })
}

export function clearReservation(id: string) {
  return freeTable(id)
}

/** Only call when table.status !== 'occupied' */
export function deleteTable(id: string) {
  return deleteDoc(doc(db, 'tables', id))
}
