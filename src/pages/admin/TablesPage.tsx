import { useState } from 'react'
import { PageHeader } from '@/components/shared/PageHeader'
import { TABLE_STATUS_COLORS, TABLE_STATUS_LABELS } from '@/components/shared/status-colors'
import { TableActionMenu } from '@/components/shared/TableActionMenu'
import { Button } from '@/components/ui/button'
import {
  FloorPlan,
  TableDialog,
  useReadyItemsByTable,
} from '@/features/tables'
import { cn } from '@/lib/utils'
import type { Table } from '@shared/types/firestore'

const LEGEND_STATUSES = ['free', 'occupied', 'reserved'] as const

export function TablesPage() {
  const readyCounts = useReadyItemsByTable()
  const [editMode, setEditMode] = useState(false)

  // null = new table dialog (edit mode only); Table = edit existing (edit mode only); undefined = closed
  const [editTable, setEditTable] = useState<Table | null | undefined>(undefined)
  // View mode: table action menu
  const [actionTable, setActionTable] = useState<Table | undefined>(undefined)

  function handleSelectTable(table: Table) {
    if (editMode) {
      // In edit mode clicking opens the layout/schema editor directly
      setEditTable(table)
    } else {
      setActionTable(table)
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Asztalok"
        description="A terem alaprajza, élő asztalállapotokkal."
        actions={
          <>
            {editMode && (
              <Button onClick={() => setEditTable(null)}>+ Új asztal</Button>
            )}
            <Button
              variant={editMode ? 'default' : 'outline'}
              onClick={() => setEditMode((v) => !v)}
            >
              {editMode ? 'Szerkesztés kész' : 'Szerkesztés'}
            </Button>
          </>
        }
      />

      {/* Legend */}
      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
        {LEGEND_STATUSES.map((status) => (
          <span key={status} className="flex items-center gap-1">
            <span className={cn('inline-block h-3 w-3 rounded-sm border-2', TABLE_STATUS_COLORS[status])} />
            {TABLE_STATUS_LABELS[status]}
          </span>
        ))}
        <span className="flex items-center gap-1">
          <span className="inline-block h-3 w-3 rounded-full bg-success" />
          Kész tétel badge
        </span>
      </div>

      {editMode && (
        <p className="text-sm text-muted-foreground">
          Húzd az asztalokat az elrendezéshez. Kattints egy asztalra a szerkesztéshez.
        </p>
      )}

      <FloorPlan
        editable={editMode}
        readyCounts={readyCounts}
        onSelectTable={handleSelectTable}
      />

      {/* Edit mode: direct schema editor (table number / capacity / shape) */}
      {editTable !== undefined && (
        <TableDialog
          table={editTable ?? undefined}
          onClose={() => setEditTable(undefined)}
        />
      )}

      {/* View mode: contextual action menu */}
      {actionTable !== undefined && (
        <TableActionMenu
          table={actionTable}
          tablesBasePath="/admin/tables"
          onClose={() => setActionTable(undefined)}
        />
      )}
    </div>
  )
}
