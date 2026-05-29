import { useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { BillingDialog } from '@/features/billing'
import {
  addOrderItem,
  cancelOrderItem,
  serveOrderItem,
  updateOrderItemQuantity,
  useOrderItems,
} from '@/features/orders'
import { useProducts } from '@/features/products'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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

function StatusBadge({ status }: { status: OrderItem['status'] }) {
  if (status === 'new') {
    return <Badge variant="outline" className="text-xs">Új</Badge>
  }
  if (status === 'in_progress') {
    return <Badge className="bg-yellow-500 text-xs text-white hover:bg-yellow-500">Készül…</Badge>
  }
  if (status === 'ready') {
    return (
      <Badge className="animate-pulse bg-green-500 text-xs text-white hover:bg-green-500">
        Kész ✓
      </Badge>
    )
  }
  if (status === 'served') {
    return <Badge variant="secondary" className="text-xs">Kihozva</Badge>
  }
  return null
}

function CartItem({
  item,
  orderId,
}: {
  item: OrderItem
  orderId: string
}) {
  if (item.status === 'cancelled') return null

  const canEdit = item.status === 'new'
  const canServe = item.status === 'ready'

  return (
    <div
      className={cn(
        'flex items-center gap-2 border-b py-2 last:border-0',
        item.status === 'ready' && 'bg-green-50 dark:bg-green-950/20',
      )}
    >
      <div className="flex flex-1 flex-col gap-1">
        <div className="flex items-center gap-2">
          <span className="flex-1 text-sm">{item.productNameSnapshot}</span>
          <StatusBadge status={item.status} />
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
            className="h-7 w-7 p-0 text-base"
            onClick={() => {
              const p = item.quantity > 1
                ? updateOrderItemQuantity(orderId, item.id, item.quantity - 1)
                : cancelOrderItem(orderId, item.id)
              p.catch(() => toast.error('Hiba a tétel módosításakor'))
            }}
          >
            −
          </Button>
          <span className="w-5 text-center tabular-nums text-sm font-medium">
            {item.quantity}
          </span>
          <Button
            size="sm"
            variant="outline"
            className="h-7 w-7 p-0 text-base"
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
        <Button
          size="sm"
          className="h-7 shrink-0 bg-green-600 hover:bg-green-700 text-white"
          onClick={() =>
            serveOrderItem(orderId, item.id).catch(() =>
              toast.error('Hiba a kiszolgálás rögzítésekor'),
            )
          }
        >
          Kihozva
        </Button>
      )}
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
    <div className={cn('mb-3', highlight && 'rounded-lg border border-green-300 bg-green-50 p-2 dark:border-green-800 dark:bg-green-950/20')}>
      <p className={cn('mb-1 text-xs font-semibold uppercase tracking-wide', highlight ? 'text-green-700 dark:text-green-400' : 'text-muted-foreground')}>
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
}: {
  product: Product
  orderId: string
}) {
  return (
    <button
      onClick={() =>
        addOrderItem(orderId, product, 1).catch(() =>
          toast.error('Hiba a tétel hozzáadásakor'),
        )
      }
      className="flex flex-col items-start rounded-lg border p-3 text-left transition-colors hover:bg-accent active:scale-95"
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
  const { products, loading: productsLoading } = useProducts()
  const { items } = useOrderItems(orderId ?? null)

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

  const byCategory = products.reduce<Partial<Record<ProductCategory, Product[]>>>(
    (acc, p) => {
      ;(acc[p.category] ??= []).push(p)
      return acc
    },
    {},
  )

  if (!orderId || !tableId) return null

  return (
    <div className="flex h-[calc(100vh-56px)] gap-0">
      {/* Menu */}
      <div className="flex-1 overflow-y-auto p-4">
        <h2 className="mb-4 text-lg font-semibold">Italap</h2>
        {productsLoading ? (
          <p className="text-muted-foreground">Betöltés…</p>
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
                      <ProductButton key={p.id} product={p} orderId={orderId} />
                    ))}
                  </div>
                </div>
              ))}
          </div>
        )}
      </div>

      {/* Cart */}
      <div className="flex w-72 flex-col border-l bg-card">
        <div className="border-b p-4">
          <h2 className="font-semibold">
            Rendelés — {visibleItems.length} tétel
          </h2>
          {readyItems.length > 0 && (
            <p className="mt-1 animate-pulse text-xs font-medium text-green-600 dark:text-green-400">
              {readyItems.length} tétel elkészült, ki kell hozni!
            </p>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-2">
          {visibleItems.length === 0 ? (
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
              className="mb-2 w-full bg-blue-600 hover:bg-blue-700 text-white"
              onClick={() => setBillingOpen(true)}
            >
              Számla kérése
            </Button>
          )}
          <Button
            variant="ghost"
            className="w-full text-muted-foreground"
            onClick={() => navigate(tablesPath)}
          >
            ← Vissza az asztalokhoz
          </Button>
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
  )
}
