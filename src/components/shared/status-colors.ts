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
  free: 'border-success/70 bg-success/10 text-success',
  occupied: 'border-destructive/60 bg-destructive/10 text-destructive',
  reserved: 'border-warning/70 bg-warning/15 text-warning-foreground',
}
