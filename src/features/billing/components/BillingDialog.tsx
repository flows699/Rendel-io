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
import { useSettings } from '@/features/settings'
import { isValidEurRate, payableMinor } from '@shared/lib/currency'
import { formatEur, formatHuf } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { Bill, OrderItem, PaymentCurrency } from '@shared/types/firestore'
import { createBill, releaseBill, settleBill, type BillLineSelection } from '../api'
import { useBills } from '../hooks/useBills'
import {
  calcSelectionTotal,
  calcTipFromPercent,
  groupUnassignedItems,
  type UnassignedGroup,
} from '../utils'

const TIP_PERCENTS = [0, 10, 15, 20] as const

/** Per-row quantity stepper — how many of a grouped, still-unbilled line go on the new bill. */
function SplitLineRow({
  group,
  quantity,
  onChange,
}: {
  group: UnassignedGroup
  quantity: number
  onChange: (quantity: number) => void
}) {
  const selected = quantity > 0

  function step(delta: number) {
    onChange(Math.max(0, Math.min(group.totalQuantity, quantity + delta)))
  }

  return (
    <div
      className={cn(
        'flex w-full items-center gap-2 rounded-lg border px-3 py-2',
        selected ? 'border-primary bg-primary/5' : 'border-border',
      )}
    >
      <button
        type="button"
        onClick={() => onChange(selected ? 0 : group.totalQuantity)}
        className="flex-1 text-left text-sm"
      >
        {group.productNameSnapshot}
      </button>
      <div className="flex shrink-0 items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-11 w-11"
          disabled={quantity === 0}
          onClick={() => step(-1)}
          aria-label="Eggyel kevesebb"
        >
          −
        </Button>
        <span className="w-14 shrink-0 text-center text-sm tabular-nums">
          {quantity} / {group.totalQuantity}
        </span>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-11 w-11"
          disabled={quantity === group.totalQuantity}
          onClick={() => step(1)}
          aria-label="Eggyel több"
        >
          +
        </Button>
      </div>
      <span className="w-20 shrink-0 text-right tabular-nums text-sm font-medium">
        {formatHuf(group.priceHufSnapshot * quantity)}
      </span>
    </div>
  )
}

function BillCard({
  bill,
  items,
  index,
  eurRateHuf,
}: {
  bill: Bill
  items: OrderItem[]
  index: number
  /** Current venue rate, null when the admin has not set a usable one. */
  eurRateHuf: number | null
}) {
  const [paying, setPaying] = useState(false)
  const [releasing, setReleasing] = useState(false)
  const [confirmingRelease, setConfirmingRelease] = useState(false)
  const [selectedPercent, setSelectedPercent] = useState<number>(0)
  const [customTip, setCustomTip] = useState('')
  const [currency, setCurrency] = useState<PaymentCurrency>('HUF')

  // A non-empty custom amount overrides the percent selection.
  const isCustom = customTip !== ''
  const customTipHuf = isCustom ? Math.max(0, Math.round(Number(customTip)) || 0) : 0
  const tipHuf = isCustom ? customTipHuf : calcTipFromPercent(bill.totalHuf, selectedPercent)
  const payTotal = bill.totalHuf + tipHuf
  const paidTip = bill.tipHuf ?? 0

  const eurAvailable = isValidEurRate(eurRateHuf)
  // Falling back to HUF keeps the card payable if the rate disappears while
  // the dialog is open (admin cleared it) instead of blocking the payment.
  const payCurrency: PaymentCurrency = currency === 'EUR' && eurAvailable ? 'EUR' : 'HUF'
  const payAmountMinor = payableMinor(bill.totalHuf, tipHuf, payCurrency, eurRateHuf)
  const payLabel =
    payCurrency === 'EUR' ? formatEur(payAmountMinor) : formatHuf(payAmountMinor)

  // How a settled bill is shown: in the currency it was actually settled in.
  const paidCurrency: PaymentCurrency = bill.paymentCurrency ?? 'HUF'
  const paidLabel =
    paidCurrency === 'EUR' && bill.paidAmountMinor != null
      ? formatEur(bill.paidAmountMinor)
      : formatHuf(bill.totalHuf + paidTip)

  function selectPercent(percent: number) {
    setSelectedPercent(percent)
    setCustomTip('')
  }

  async function handlePay() {
    setPaying(true)
    try {
      await settleBill(bill.id, tipHuf, {
        currency: payCurrency,
        paidAmountMinor: payAmountMinor,
        eurRateHuf: payCurrency === 'EUR' ? eurRateHuf : null,
      })
      toast.success(`${index}. számla kifizetve`)
    } catch (err) {
      // settleBill recomputes the total from the item documents and refuses a
      // bill that disagrees — worth naming, it means the bill is stale or was
      // tampered with, not that the payment failed to go through.
      if ((err as { message?: string }).message?.includes('BILL_TOTAL_MISMATCH')) {
        toast.error('A számla összege nem egyezik a tételeivel. Oldd fel és állítsd ki újra.')
      } else {
        toast.error('Hiba a fizetés rögzítésekor')
      }
    } finally {
      setPaying(false)
    }
  }

  async function handleRelease() {
    setReleasing(true)
    try {
      await releaseBill(bill.id)
      toast.success('Számla feloldva')
    } catch {
      toast.error('Hiba a számla feloldásakor')
    } finally {
      setReleasing(false)
      setConfirmingRelease(false)
    }
  }

  return (
    <div className={cn('rounded-lg border p-3', bill.paid && 'opacity-60')}>
      <div className="mb-2 flex items-center justify-between">
        <span className="font-medium">{index}. számla</span>
        <div className="flex items-center gap-2">
          <span className="tabular-nums text-sm font-semibold">
            {bill.paid ? paidLabel : formatHuf(bill.totalHuf)}
          </span>
          {bill.paid ? (
            <Badge className="bg-success text-success-foreground hover:bg-success">Fizetve ✓</Badge>
          ) : (
            <Button
              size="sm"
              className="h-11 bg-success text-success-foreground hover:bg-success/90"
              disabled={paying}
              onClick={handlePay}
            >
              {paying ? 'Feldolgozás…' : `Fizetve — ${payLabel}`}
            </Button>
          )}
        </div>
      </div>

      {bill.paid && (paidTip > 0 || paidCurrency === 'EUR') && (
        <p className="mb-2 text-xs text-muted-foreground">
          {paidTip > 0 && (
            <>
              Borravaló: <span className="tabular-nums">{formatHuf(paidTip)}</span>
            </>
          )}
          {paidCurrency === 'EUR' && bill.eurRateHuf != null && (
            <>
              {paidTip > 0 && ' · '}
              Euróban fizetve:{' '}
              <span className="tabular-nums">
                {formatHuf(bill.totalHuf + paidTip)} · {bill.eurRateHuf} Ft/€
              </span>
            </>
          )}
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
                  'h-11 shrink-0 rounded-md border px-3 text-xs font-medium transition-colors',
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
              className="h-11 w-28"
            />
          </div>

          {/* Payment currency. The tip is always entered in HUF: the bill is
              priced in HUF and converting once, on the gross total, keeps the
              euro amount consistent with the forint amount shown. */}
          <p className="pt-1 text-xs font-medium text-muted-foreground">Fizetés pénzneme</p>
          <div className="flex flex-wrap items-center gap-1.5">
            {(['HUF', 'EUR'] as const).map((option) => {
              const disabled = option === 'EUR' && !eurAvailable
              return (
                <button
                  key={option}
                  type="button"
                  disabled={disabled}
                  onClick={() => setCurrency(option)}
                  className={cn(
                    'h-11 shrink-0 rounded-md border px-3 text-xs font-medium transition-colors',
                    payCurrency === option
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border text-muted-foreground hover:bg-accent',
                    disabled && 'cursor-not-allowed opacity-50 hover:bg-transparent',
                  )}
                  title={disabled ? 'Nincs beállított euró árfolyam' : undefined}
                >
                  {option === 'HUF' ? 'Forint' : 'Euró'}
                </button>
              )
            })}
            {payCurrency === 'EUR' && (
              <span className="text-xs tabular-nums text-muted-foreground">
                {formatHuf(payTotal)} · {eurRateHuf} Ft/€
              </span>
            )}
            {!eurAvailable && (
              <span className="text-xs text-muted-foreground">
                Euró árfolyam nincs beállítva (Admin → Beállítások)
              </span>
            )}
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

      {!bill.paid && (
        <div className="mt-3 border-t pt-2">
          {confirmingRelease ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">Biztosan feloldja?</span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-11"
                  disabled={releasing}
                  onClick={() => setConfirmingRelease(false)}
                >
                  Mégse
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  className="h-11"
                  disabled={releasing}
                  onClick={handleRelease}
                >
                  {releasing ? 'Feloldás…' : 'Igen, feloldás'}
                </Button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingRelease(true)}
              className="min-h-11 px-2 text-xs text-muted-foreground hover:text-destructive hover:underline"
            >
              Feloldás
            </button>
          )}
        </div>
      )}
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
  const [selection, setSelection] = useState<Record<string, number>>({})
  const [creating, setCreating] = useState(false)
  const { bills } = useBills(orderId)
  const { settings } = useSettings()
  const eurRateHuf = isValidEurRate(settings?.eurRateHuf) ? settings!.eurRateHuf : null

  const groups = groupUnassignedItems(servedItems)
  const unassignedItems = groups.flatMap((g) => g.items)
  const selectedTotal = calcSelectionTotal(groups, selection)
  const hasSelection = Object.values(selection).some((n) => n > 0)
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

  // A group can disappear (fully billed) or shrink between renders — drop
  // stale/out-of-range selections rather than let them point at nothing.
  useEffect(() => {
    setSelection((prev) => {
      let changed = false
      const next: Record<string, number> = {}
      for (const g of groups) {
        const n = prev[g.key]
        if (n === undefined) continue
        const clamped = Math.max(0, Math.min(n, g.totalQuantity))
        if (clamped > 0) next[g.key] = clamped
        if (clamped !== n) changed = true
      }
      return changed ? next : prev
    })
  }, [groups])

  function setGroupQuantity(key: string, quantity: number) {
    setSelection((prev) => ({ ...prev, [key]: quantity }))
  }

  function selectAll() {
    setSelection(Object.fromEntries(groups.map((g) => [g.key, g.totalQuantity])))
  }

  function clearSelection() {
    setSelection({})
  }

  async function handleCreateBill() {
    const selections: BillLineSelection[] = groups
      .map((group) => ({ group, quantity: selection[group.key] ?? 0 }))
      .filter((s) => s.quantity > 0)
    if (selections.length === 0) return

    setCreating(true)
    try {
      await createBill(tableId, orderId, selections)
      setSelection({})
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
          {groups.length > 0 && (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-semibold">Tételek kijelölése</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={selectAll}
                    className="min-h-11 px-2 text-xs text-primary hover:underline"
                  >
                    Összes
                  </button>
                  {hasSelection && (
                    <button
                      type="button"
                      onClick={clearSelection}
                      className="min-h-11 px-2 text-xs text-muted-foreground hover:underline"
                    >
                      Törlés
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                {groups.map((group) => (
                  <SplitLineRow
                    key={group.key}
                    group={group}
                    quantity={selection[group.key] ?? 0}
                    onChange={(n) => setGroupQuantity(group.key, n)}
                  />
                ))}
              </div>

              <Button
                className="mt-3 h-11 w-full"
                disabled={!hasSelection || creating}
                onClick={handleCreateBill}
              >
                {creating
                  ? 'Létrehozás…'
                  : hasSelection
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
                    eurRateHuf={eurRateHuf}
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
