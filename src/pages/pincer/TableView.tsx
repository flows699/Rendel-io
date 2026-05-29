import { useState } from 'react'
import { TableActionMenu } from '@/components/shared/TableActionMenu'
import { FloorPlan, useReadyItemsByTable } from '@/features/tables'
import type { Table } from '@shared/types/firestore'

export function TableView() {
  const readyCounts = useReadyItemsByTable()
  const [actionTable, setActionTable] = useState<Table | undefined>(undefined)

  return (
    <div className="flex-1 p-6 space-y-4">
      <h2 className="text-xl font-semibold">Asztalok</h2>
      <FloorPlan
        readyCounts={readyCounts}
        onSelectTable={setActionTable}
      />

      {actionTable !== undefined && (
        <TableActionMenu
          table={actionTable}
          tablesBasePath="/pincer/tables"
          onClose={() => setActionTable(undefined)}
        />
      )}
    </div>
  )
}
