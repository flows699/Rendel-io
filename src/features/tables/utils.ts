import type { Table } from '@shared/types/firestore'

/** Next free table number: one above the current highest, or 1 when there are none. */
export function nextTableNumber(tables: Table[]): number {
  return tables.length ? Math.max(...tables.map((t) => t.number)) + 1 : 1
}

/** True if `number` is already used by a different table.
 *  Pass `selfId` when editing so the table's own current number is not treated as a conflict. */
export function isTableNumberTaken(tables: Table[], number: number, selfId?: string): boolean {
  return tables.some((t) => t.number === number && t.id !== selfId)
}
