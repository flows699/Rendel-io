import type { BarItem } from './hooks/useBarItems'

export interface TableGroup {
  tableNumber: number
  items: BarItem[]
}

/**
 * Groups a Kanban column's items by table, as docs/UI_DESIGN.md requires
 * ("Cards grouped by table within each column"). Groups are ordered by table
 * number; the incoming order within a group is preserved, so the createdAt
 * ordering of the underlying query carries through.
 */
export function groupByTable(items: BarItem[]): TableGroup[] {
  const groups = new Map<number, BarItem[]>()
  for (const item of items) {
    const list = groups.get(item.tableNumber)
    if (list) list.push(item)
    else groups.set(item.tableNumber, [item])
  }
  return Array.from(groups, ([tableNumber, groupItems]) => ({ tableNumber, items: groupItems }))
    .sort((a, b) => a.tableNumber - b.tableNumber)
}
