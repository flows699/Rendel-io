import {
  deleteDoc,
  doc,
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

export function clearReservation(id: string) {
  return updateDoc(doc(db, 'tables', id), {
    status: 'free',
    reservation: null,
  })
}

/** Only call when table.status !== 'occupied' */
export function deleteTable(id: string) {
  return deleteDoc(doc(db, 'tables', id))
}
