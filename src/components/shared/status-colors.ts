import type { Table } from '@shared/types/firestore'

/**
 * Table status colors and labels. Kept in a plain module (not next to the
 * StatusBadge component) so both the badge and the floor-plan TableShape can
 * import them without breaking React Fast Refresh.
 * docs/UI_DESIGN.md requires these never be hand-coded per feature.
 */

export const TABLE_STATUS_LABELS: Record<Table['status'], string> = {
  free: 'Szabad',
  occupied: 'Foglalt',
  reserved: 'Előfoglalt',
}

export const TABLE_STATUS_COLORS: Record<Table['status'], string> = {
  free: 'border-green-500 bg-green-50 text-green-900 dark:bg-green-950/40 dark:text-green-200',
  occupied: 'border-red-400 bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-200',
  reserved: 'border-amber-400 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200',
}
