import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { formatHuf } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { Bill, OrderItem } from '@shared/types/firestore'
import { createBill, markBillPaid } from '../api'
import { useBills } from '../hooks/useBills'
import { calcTipFromPercent } from '../utils'

const TIP_PERCENTS = [0, 10, 15, 20] as const

function UnassignedItem({
  item,
  selected,
  onToggle,
}: {
  item: OrderItem
  selected: boolean
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={cn(
        'flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors',
        selected
          ? 'border-primary bg-primary/5'
          : 'border-border hover:bg-accent',
      )}
    >
      <span
        className={cn(
          'flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 text-xs',
          selected ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground',
        )}
      >
        {selected && '✓'}
      </span>
      <span className="flex-1 text-sm">{item.productNameSnapshot}</span>
      <span className="shrink-0 tabular-nums text-xs text-muted-foreground">×{item.quantity}</span>
      <span className="shrink-0 tabular-nums text-sm font-medium">
        {formatHuf(item.priceHufSnapshot * item.quantity)}
      </span>
    </button>
  )
}

function BillCard({
  bill,
  items,
  index,
  tableId,
  orderId,
}: {
  bill: Bill
  items: OrderItem[]
  index: number
  tableId: string
  orderId: string
}) {
  const [paying, setPaying] = useState(false)
  const [selectedPercent, setSelectedPercent] = useState<number>(0)
  const [customTip, setCustomTip] = useState('')

  // A non-empty custom amount overrides the percent selection.
  const isCustom = customTip !== ''
  const customTipHuf = isCustom ? Math.max(0, Math.round(Number(customTip)) || 0) : 0
  const tipHuf = isCustom ? customTipHuf : calcTipFromPercent(bill.totalHuf, selectedPercent)
  const payTotal = bill.totalHuf + tipHuf
  const paidTip = bill.tipHuf ?? 0

  function selectPercent(percent: number) {
    setSelectedPercent(percent)
    setCustomTip('')
  }

  async function handlePay() {
    setPaying(true)
    try {
      await markBillPaid(bill.id, tableId, orderId, tipHuf)
      toast.success(`${index}. számla kifizetve`)
    } catch {
      toast.error('Hiba a fizetés rögzítésekor')
    } finally {
      setPaying(false)
    }
  }

  return (
    <div className={cn('rounded-lg border p-3', bill.paid && 'opacity-60')}>
      <div className="mb-2 flex items-center justify-between">
        <span className="font-medium">{index}. számla</span>
        <div className="flex items-center gap-2">
          <span className="tabular-nums text-sm font-semibold">
            {formatHuf(bill.paid ? bill.totalHuf + paidTip : bill.totalHuf)}
          </span>
          {bill.paid ? (
            <Badge className="bg-green-600 text-white hover:bg-green-600">Fizetve ✓</Badge>
          ) : (
            <Button
              size="sm"
              className="h-8 bg-green-600 hover:bg-green-700 text-white"
              disabled={paying}
              onClick={handlePay}
            >
              {paying ? 'Feldolgozás…' : `Fizetve — ${formatHuf(payTotal)}`}
            </Button>
          )}
        </div>
      </div>

      {bill.paid && paidTip > 0 && (
        <p className="mb-2 text-xs text-muted-foreground">
          Borravaló: <span className="tabular-nums">{formatHuf(paidTip)}</span>
        </p>
      )}

      {!bill.paid && (
        <div className="mb-3 space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">Borravaló</p>
          <div className="flex flex-wrap items-center gap-1.5">
            {TIP_PERCENTS.map((percent) => (
              <button
                key={percent}
                type="button"
                onClick={() => selectPercent(percent)}
                className={cn(
                  'h-9 shrink-0 rounded-md border px-3 text-xs font-medium transition-colors',
                  !isCustom && selectedPercent === percent
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-border text-muted-foreground hover:bg-accent',
                )}
              >
                {percent === 0 ? 'Nincs' : `${percent}%`}
              </button>
            ))}
            <Input
              type="number"
              min={0}
              step={10}
              inputMode="numeric"
              placeholder="Egyéni Ft"
              value={customTip}
              onChange={(e) => setCustomTip(e.target.value)}
              className="h-9 w-28"
            />
          </div>
        </div>
      )}

      <ul className="space-y-1">
        {items.map((item) => (
          <li key={item.id} className="flex justify-between text-sm text-muted-foreground">
            <span>{item.productNameSnapshot} ×{item.quantity}</span>
            <span className="tabular-nums">{formatHuf(item.priceHufSnapshot * item.quantity)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

interface BillingDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  orderId: string
  tableId: string
  servedItems: OrderItem[]
  onOrderClosed: () => void
}

export function BillingDialog({
  open,
  onOpenChange,
  orderId,
  tableId,
  servedItems,
  onOrderClosed,
}: BillingDialogProps) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [creating, setCreating] = useState(false)
  const { bills } = useBills(orderId)

  const unassignedItems = servedItems.filter((i) => !i.billId)
  const selectedItems = unassignedItems.filter((i) => selectedIds.has(i.id))
  const selectedTotal = selectedItems.reduce(
    (sum, i) => sum + i.priceHufSnapshot * i.quantity,
    0,
  )
  const servedTotal = servedItems.reduce(
    (sum, i) => sum + i.priceHufSnapshot * i.quantity,
    0,
  )
  const allBillsPaid = bills.length > 0 && unassignedItems.length === 0 && bills.every((b) => b.paid)

  useEffect(() => {
    if (allBillsPaid) {
      toast.success('Minden számla fizetve — az asztal felszabadult')
      onOrderClosed()
    }
  }, [allBillsPaid, onOrderClosed])

  function toggleItem(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function selectAll() {
    setSelectedIds(new Set(unassignedItems.map((i) => i.id)))
  }

  function clearSelection() {
    setSelectedIds(new Set())
  }

  async function handleCreateBill() {
    if (selectedItems.length === 0) return
    setCreating(true)
    try {
      await createBill(tableId, orderId, selectedItems)
      setSelectedIds(new Set())
      toast.success('Számla létrehozva')
    } catch {
      toast.error('Hiba a számla létrehozásakor')
    } finally {
      setCreating(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Számlázás</DialogTitle>
          <p className="text-sm text-muted-foreground">
            Kiszolgált tételek összege:{' '}
            <span className="tabular-nums font-semibold text-foreground">{formatHuf(servedTotal)}</span>
          </p>
        </DialogHeader>

        <div className="space-y-5">
          {unassignedItems.length > 0 && (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-semibold">Tételek kijelölése</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={selectAll}
                    className="text-xs text-primary hover:underline"
                  >
                    Összes
                  </button>
                  {selectedIds.size > 0 && (
                    <button
                      type="button"
                      onClick={clearSelection}
                      className="text-xs text-muted-foreground hover:underline"
                    >
                      Törlés
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                {unassignedItems.map((item) => (
                  <UnassignedItem
                    key={item.id}
                    item={item}
                    selected={selectedIds.has(item.id)}
                    onToggle={() => toggleItem(item.id)}
                  />
                ))}
              </div>

              <Button
                className="mt-3 w-full"
                disabled={selectedItems.length === 0 || creating}
                onClick={handleCreateBill}
              >
                {creating
                  ? 'Létrehozás…'
                  : selectedItems.length > 0
                    ? `Új számla — ${formatHuf(selectedTotal)}`
                    : 'Jelöljön ki tételeket'}
              </Button>
            </div>
          )}

          {bills.length > 0 && (
            <div>
              <p className="mb-2 text-sm font-semibold">Számlák</p>
              <div className="space-y-3">
                {bills.map((bill, i) => (
                  <BillCard
                    key={bill.id}
                    bill={bill}
                    index={i + 1}
                    items={servedItems.filter((item) => bill.itemIds.includes(item.id))}
                    tableId={tableId}
                    orderId={orderId}
                  />
                ))}
              </div>
            </div>
          )}

          {servedItems.length === 0 && (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Még nincsenek kiszolgált tételek
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
