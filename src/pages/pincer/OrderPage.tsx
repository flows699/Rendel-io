import { useCallback, useMemo, useState } from 'react'
import { doc } from 'firebase/firestore'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { BillingDialog } from '@/features/billing'
import {
  addOrderItem,
  cancelOrder,
  cancelOrderItem,
  serveOrderItem,
  updateOrderItemQuantity,
  useOrderItems,
} from '@/features/orders'
import { useProducts } from '@/features/products'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useFirestoreDoc } from '@/hooks/useFirestoreDoc'
import { ErrorState } from '@/components/shared/ErrorState'
import { tableConverter } from '@/lib/firebase/converters'
import { db } from '@/lib/firebase/init'
import { formatHuf } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { OrderItem, Product, ProductCategory } from '@shared/types/firestore'

const CATEGORY_LABELS: Record<ProductCategory, string> = {
  cocktail: 'Koktélok',
  beer: 'Sörök',
  wine: 'Borok',
  spirit: 'Párlatok',
  soft: 'Üdítők',
  coffee: 'Kávék',
  other: 'Egyéb',
}

function CartItem({
  item,
  orderId,
}: {
  item: OrderItem
  orderId: string
}) {
  const [confirmCancel, setConfirmCancel] = useState(false)

  if (item.status === 'cancelled') return null

  const canEdit = item.status === 'new'
  const canServe = item.status === 'ready'

  return (
    <div className="flex items-center gap-2 border-b py-2 last:border-0">
      <div className="flex flex-1 flex-col gap-1">
        <div className="flex items-center gap-2">
          <span className="flex-1 text-sm">{item.productNameSnapshot}</span>
          <StatusBadge kind="orderItem" status={item.status} />
        </div>
        <span className="tabular-nums text-xs text-muted-foreground">
          {formatHuf(item.priceHufSnapshot * item.quantity)}
        </span>
      </div>

      {canEdit && (
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="outline"
            className="h-11 w-11 p-0 text-base"
            aria-label="Mennyiség csökkentése"
            onClick={() => {
              // Dropping below 1 cancels the line — ask first, it is not undoable
              if (item.quantity === 1) {
                setConfirmCancel(true)
                return
              }
              updateOrderItemQuantity(orderId, item.id, item.quantity - 1).catch(() =>
                toast.error('Hiba a tétel módosításakor'),
              )
            }}
          >
            −
          </Button>
          <span className="w-6 text-center tabular-nums text-sm font-medium">
            {item.quantity}
          </span>
          <Button
            size="sm"
            variant="outline"
            className="h-11 w-11 p-0 text-base"
            aria-label="Mennyiség növelése"
            onClick={() =>
              updateOrderItemQuantity(orderId, item.id, item.quantity + 1)
                .catch(() => toast.error('Hiba a tétel módosításakor'))
            }
          >
            +
          </Button>
        </div>
      )}

      {!canEdit && !canServe && (
        <span className="shrink-0 tabular-nums text-xs text-muted-foreground">
          ×{item.quantity}
        </span>
      )}

      {canServe && (
        // Visually compact to sit next to the status badge; the ::before layer
        // keeps the tap target at 44px tall for tablets
        <Button
          size="sm"
          className="relative h-8 shrink-0 px-3 text-xs bg-success text-success-foreground hover:bg-success/90 before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']"
          onClick={() =>
            serveOrderItem(orderId, item.id).catch(() =>
              toast.error('Hiba a kiszolgálás rögzítésekor'),
            )
          }
        >
          Kihozva
        </Button>
      )}

      <ConfirmDialog
        open={confirmCancel}
        onOpenChange={setConfirmCancel}
        title="Tétel lemondása"
        description={`Biztosan lemondod a(z) "${item.productNameSnapshot}" tételt?`}
        confirmLabel="Lemondás"
        onConfirm={async () => {
          try {
            await cancelOrderItem(orderId, item.id)
          } catch {
            toast.error('Hiba a tétel módosításakor')
          }
        }}
      />
    </div>
  )
}

function StatusSection({
  label,
  items,
  orderId,
  highlight,
}: {
  label: string
  items: OrderItem[]
  orderId: string
  highlight?: boolean
}) {
  if (items.length === 0) return null
  return (
    <div className={cn('mb-3', highlight && 'rounded-lg border border-success/40 bg-success/10 p-2')}>
      <p className={cn('mb-1 text-xs font-semibold uppercase tracking-wide', highlight ? 'text-success' : 'text-muted-foreground')}>
        {label}
      </p>
      {items.map((item) => (
        <CartItem key={item.id} item={item} orderId={orderId} />
      ))}
    </div>
  )
}

function ProductButton({
  product,
  orderId,
  tableId,
}: {
  product: Product
  orderId: string
  tableId: string
}) {
  return (
    <button
      onClick={() =>
        addOrderItem(orderId, tableId, product, 1).catch(() =>
          toast.error('Hiba a tétel hozzáadásakor'),
        )
      }
      className="flex min-h-11 flex-col items-start rounded-lg border p-3 text-left transition-colors hover:bg-accent active:scale-95"
    >
      <span className="text-sm font-medium">{product.name}</span>
      <span className="mt-1 tabular-nums text-xs text-muted-foreground">
        {formatHuf(product.priceHuf)}
      </span>
    </button>
  )
}

export function OrderPage() {
  const { tableId, orderId } = useParams<{
    tableId: string
    orderId: string
  }>()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  // Derive the correct tables path from the current URL so admin and waiter
  // both return to their own tables page after closing the order
  const tablesPath = pathname.startsWith('/admin') ? '/admin/tables' : '/pincer/tables'
  const [billingOpen, setBillingOpen] = useState(false)
  const [search, setSearch] = useState('')
  const { products, loading: productsLoading, error: productsError } = useProducts()
  const { items, loading: itemsLoading, error: itemsError } = useOrderItems(orderId ?? null)
  // Memoized: useFirestoreDoc resubscribes whenever the ref identity changes
  const tableRef = useMemo(
    () => doc(db, 'tables', tableId ?? '_').withConverter(tableConverter),
    [tableId],
  )
  const { data: table } = useFirestoreDoc(tableRef)

  // Leaving an order that never received a single item cancels it, so no empty
  // 'open' order is left behind for the table. The table itself was never
  // seated (addOrderItem does that), so nothing else needs undoing.
  const leaveOrder = useCallback(async () => {
    if (orderId && !itemsLoading && items.length === 0) {
      try {
        await cancelOrder(orderId)
      } catch {
        // Non-critical: a stray empty order is reused on the next open
      }
    }
    navigate(tablesPath)
  }, [orderId, items.length, itemsLoading, navigate, tablesPath])

  const visibleItems = items.filter((i) => i.status !== 'cancelled')
  const totalHuf = visibleItems.reduce(
    (sum, i) => sum + i.priceHufSnapshot * i.quantity,
    0,
  )

  const newItems = items.filter((i) => i.status === 'new')
  const inProgressItems = items.filter((i) => i.status === 'in_progress')
  const readyItems = items.filter((i) => i.status === 'ready')
  const servedItems = items.filter((i) => i.status === 'served')
  const servedTotal = servedItems.reduce(
    (sum, i) => sum + i.priceHufSnapshot * i.quantity,
    0,
  )

  const term = search.trim().toLowerCase()
  const byCategory = useMemo(() => {
    const matching = term
      ? products.filter((p) => p.name.toLowerCase().includes(term))
      : products
    return matching.reduce<Partial<Record<ProductCategory, Product[]>>>((acc, p) => {
      ;(acc[p.category] ??= []).push(p)
      return acc
    }, {})
  }, [products, term])

  const hasMatches = Object.values(byCategory).some((list) => list?.length)

  if (!orderId || !tableId) return null

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Top bar — the back button stays reachable without scrolling the cart */}
      <div className="sticky top-0 z-10 flex shrink-0 items-center gap-3 border-b bg-card px-4 py-2">
        <Button
          variant="ghost"
          className="h-11 shrink-0 px-3"
          onClick={leaveOrder}
        >
          ← Vissza az asztalokhoz
        </Button>
        <span className="truncate text-sm font-medium text-muted-foreground">
          {table != null ? `${table.number}. asztal` : 'Rendelés'}
        </span>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-0 md:flex-row">
        {/* Menu */}
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
          <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-lg font-semibold">Italap</h2>
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Keresés a termékek között…"
              className="h-11 sm:max-w-xs"
            />
          </div>
          {productsError ? (
            <ErrorState message="Az italap nem tölthető be." error={productsError} />
          ) : productsLoading ? (
            <p className="text-muted-foreground">Betöltés…</p>
          ) : !hasMatches ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Nincs találat</p>
          ) : (
            <div className="space-y-6">
              {(Object.entries(CATEGORY_LABELS) as [ProductCategory, string][])
                .filter(([cat]) => byCategory[cat]?.length)
                .map(([cat, label]) => (
                  <div key={cat}>
                    <h3 className="mb-2 text-sm font-medium uppercase tracking-wide text-muted-foreground">
                      {label}
                    </h3>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {byCategory[cat]!.map((p) => (
                        <ProductButton
                          key={p.id}
                          product={p}
                          orderId={orderId}
                          tableId={tableId}
                        />
                      ))}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>

        {/* Cart */}
        <div className="flex w-full shrink-0 flex-col border-t bg-card max-md:max-h-[50%] md:w-72 md:border-l md:border-t-0">
          <div className="border-b p-4">
            <h2 className="font-semibold">
              Rendelés — {visibleItems.length} tétel
            </h2>
            {readyItems.length > 0 && (
              <p className="mt-1 animate-pulse text-xs font-medium text-success">
                {readyItems.length} tétel elkészült, ki kell vinni!
              </p>
            )}
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-2">
            {itemsError ? (
              <ErrorState message="A rendelés tételei nem tölthetők be." error={itemsError} />
            ) : itemsLoading ? (
              <p className="py-8 text-center text-sm text-muted-foreground">Betöltés…</p>
            ) : visibleItems.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Még nincs tétel
              </p>
            ) : (
              <>
                <StatusSection label="Elkészült — kihozásra vár" items={readyItems} orderId={orderId} highlight />
                <StatusSection label="Készítés alatt" items={[...inProgressItems, ...newItems]} orderId={orderId} />
                <StatusSection label="Kihozva" items={servedItems} orderId={orderId} />
              </>
            )}
          </div>

          <div className="border-t p-4">
            <div className="mb-1 flex justify-between text-sm font-medium">
              <span>Összesen</span>
              <span className="tabular-nums">{formatHuf(totalHuf)}</span>
            </div>
            {servedItems.length > 0 && (
              <div className="mb-3 flex justify-between text-xs text-muted-foreground">
                <span>Kiszolgált tételek</span>
                <span className="tabular-nums">{formatHuf(servedTotal)}</span>
              </div>
            )}
            {servedItems.length > 0 && (
              <Button
                className="mb-2 h-11 w-full bg-info text-info-foreground hover:bg-info/90"
                onClick={() => setBillingOpen(true)}
              >
                Számla kérése
              </Button>
            )}
          </div>

          {orderId && tableId && (
            <BillingDialog
              open={billingOpen}
              onOpenChange={setBillingOpen}
              orderId={orderId}
              tableId={tableId}
              servedItems={servedItems}
              onOrderClosed={() => {
                setBillingOpen(false)
                navigate(tablesPath)
              }}
            />
          )}
        </div>
      </div>
    </div>
  )
}
