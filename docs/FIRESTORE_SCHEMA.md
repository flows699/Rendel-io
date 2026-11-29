# Firestore Schema

All documents use a **typed Firestore converter** (`src/lib/firebase/converters.ts`). Schemas are Zod definitions in `shared/types/firestore.ts`; the TS type is `z.infer<typeof Schema>`.

---

## `/users/{uid}`

```ts
{
  uid: string;                    // matches Firebase Auth uid
  email: string;
  displayName: string;
  role: 'admin' | 'bartender' | 'waiter';
  active: boolean;
  createdAt: Timestamp;
}
```

**Role duplication is intentional**: the Firestore field is for display in the admin UI. The **Auth custom claim** is what security rules trust. Both are set by the `createUser` Cloud Function.

---

## `/tables/{tableId}`

```ts
{
  number: number;                 // displayed table number (1, 2, ...)
  capacity: number;
  status: 'free' | 'occupied' | 'reserved';
  // Floor plan geometry — all values in px relative to logical 1000×700 canvas
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  shape?: 'rect' | 'circle';     // default 'rect' if omitted
  reservation?: {                 // null = no reservation
    guestName: string;
    time: Timestamp;              // user-chosen domain time (Timestamp.fromDate), not an audit field
    phone?: string;
  } | null;
}
```

**Notes:**
- Geometry fields are optional so legacy/un-positioned tables don't break; FloorPlan assigns a default grid position at render time.
- `reservation.time` uses `Timestamp.fromDate(new Date(...))` — this is intentional. The `serverTimestamp()` rule in CLAUDE.md applies to audit fields (`createdAt`/`updatedAt`). See `DECISIONS.md`.
- Only admin can write geometry, capacity, and reservations. Waiters may only update `status`.

---

## `/products/{productId}`

```ts
{
  name: string;                   // "Mojito", "Hosszú Lépés", ...
  category: 'cocktail' | 'beer' | 'wine' | 'spirit' | 'soft' | 'coffee' | 'other';
  priceHuf: number;               // INTEGER forint
  active: boolean;                // soft-delete via active=false (never hard-delete)
  imageUrl?: string;
}
```

---

## `/recipes/{recipeId}`

One recipe per product (1:1). **Use `productId` as the `recipeId`** for direct lookup.

```ts
{
  productId: string;
  ingredients: Array<{
    ingredientId: string;
    amount: number;               // in the ingredient's baseUnit
  }>;
}
```

---

## `/ingredients/{ingredientId}`

```ts
{
  name: string;                   // "Fehér rum", "Lime", "Cukor", ...
  baseUnit: 'ml' | 'g' | 'piece';
  currentAmount: number;          // INTEGER, always in baseUnit
  lowStockThreshold: number;      // INTEGER; alert when currentAmount < this
  active: boolean;
}
```

**`currentAmount` is never written on its own.** Every change to it happens
inside a Cloud Function transaction that also appends a `/stockMovements` row,
and `firestore.rules` denies the client every path that could touch it. See
that collection below, and `docs/DECISIONS.md`.

---

## `/stockMovements/{movementId}`

```ts
{
  ingredientId: string;
  delta: number;            // INTEGER, signed, in the ingredient's baseUnit. Never 0
  balanceAfter: number;     // INTEGER — currentAmount after this movement
  reason: 'sale' | 'refill' | 'correction' | 'waste' | 'reversal';
  orderId?: string;         // together with orderItemId, or neither
  orderItemId?: string;
  userId: string;           // uid of whoever caused it
  note?: string;            // max 200 chars; the admin's words on a correction or waste
  createdAt: Timestamp;
}
```

**The stock ledger. Append-only: `create`, `update` and `delete` are all
denied to every client**, and only the Admin SDK writes it. Readable by admin
(the ingredient history dialog is the only reader).

**Invariant: `sum(delta) == currentAmount` for every ingredient**, counting
from the ledger's first row. It holds because a stock write and its row are
made in the same transaction — never one without the other. `balanceAfter` is
stored as well so the ledger self-checks without joining to the ingredient.

Who writes which reason:

| `reason` | Written by | Sign |
|---|---|---|
| `sale` | `completeOrderItem` | negative |
| `refill` | `adjustStock` | positive |
| `correction` | `adjustStock` | either |
| `waste` | `adjustStock`, `reverseOrderItem` (`stock: 'waste'`) | negative |
| `reversal` | `reverseOrderItem` | opposite of the `sale` row it negates |

A product with no recipe is not stock-tracked and writes **no** row — not a
zero-delta one. `reverseOrderItem` gives back the negative of the item's own net ledger delta
per ingredient (so a remade item can be reversed again) rather than
recomputing the recipe, so a recipe edited in between cannot corrupt the
ledger; see `docs/DECISIONS.md`. With `stock: 'waste'` (the drink was made and
lost) each `reversal` row is paired with an equal `waste` row, so the level
does not move; `waste` rows are left out of that net.

There is deliberately no `ingredientNameSnapshot`. Unlike `priceHufSnapshot`,
a rename does not change what the guest paid — it relabels the same physical
stock — and an ingredient can only be soft-deleted, so the name always
resolves.

---

## `/orders/{orderId}` + subcollection `/orders/{orderId}/items/{itemId}`

Split into header + items subcollection so individual items can be updated reactively and queried via `collectionGroup`.

**Order header**:
```ts
{
  tableId: string;
  waiterId: string;
  status: 'open' | 'closed' | 'cancelled';   // open = items still being added/prepared
  createdAt: Timestamp;
  updatedAt: Timestamp;                      // serverTimestamp on every write
}
```

**No denormalized order total.** The `OrderItem` docs are the source of truth and
every view sums them live from its existing `onSnapshot`. Keeping a `totalHuf` on
the header would mean a transaction on every item write for a number nothing
reads. See `DECISIONS.md` (2026-09-20).

**OrderItem**:
```ts
{
  productId: string;
  productNameSnapshot: string;               // snapshot at order time
  priceHufSnapshot: number;                  // snapshot at order time (immutable post-creation)
  quantity: number;
  status: 'new' | 'in_progress' | 'ready' | 'served' | 'cancelled';
  createdAt: Timestamp;
  completedAt?: Timestamp;
  completedBy?: string;                      // bartender uid
  billId?: string;                           // set once attached to a bill (for splitting)
}
```

**Why snapshots?** If a product's price changes after an order is placed, the order amount must NOT change. Snapshot price and name at OrderItem creation.

**Per-unit bill splitting**: a `served` line's `quantity` may only ever be *decreased*, and only while the doc is still unbilled (`!billId`) — a doc that already carries a `billId` is frozen and can never have its quantity touched again. Splitting a line across bills (e.g. `Sör ×3` → 2 on one bill, 1 on another) shrinks the original doc's `quantity` to the unbilled remainder and creates a **sibling document** for the billed part, carrying the same `productId` / `productNameSnapshot` / `priceHufSnapshot` / `completedAt` / `completedBy` and the original's `createdAt` (not a fresh `serverTimestamp()` — it's the same ordering event, re-expressed as two docs). `Σ quantity` across the sibling docs is conserved. `billId` is **absent** when unassigned, never `null` — clearing it uses `deleteField()`, since the Zod field is `.optional()` not `.nullable()`. See `DECISIONS.md` (2026-07-28).

---

## `/bills/{billId}`

```ts
{
  tableId: string;
  orderId: string;                           // bills belong to a single order
  itemIds: string[];                         // which OrderItems are on this bill (for splits)
  totalHuf: number;                          // sum of item snapshots ONLY — never includes the tip
  tipHuf?: number;                           // optional guest tip (borravaló), set at payment time
  paid: boolean;
  paidAt?: Timestamp;
  createdAt: Timestamp;
  paymentCurrency?: 'HUF' | 'EUR';           // what the guest actually settled in
  paidAmountMinor?: number;                  // in the minor unit: Ft for HUF, cent for EUR
  eurRateHuf?: number | null;                // rate snapshot at payment time, null for HUF
}
```

A single order can have multiple bills (számlabontás): each `OrderItem.billId` points to its bill. An OrderItem with no `billId` is not yet assigned to a bill.

**Tips (`tipHuf`)**: kept separate from `totalHuf` so venue revenue and gratuities never mix — the amount actually collected is `totalHuf + tipHuf`. Set via `markBillPaid` when the waiter marks the bill paid; absent/`0` means no tip. See `DECISIONS.md` (2026-07-25).

**Payment currency**: HUF is the canonical currency of the system — `totalHuf` and `tipHuf` are always integer forint, whatever the guest pays with. Paying in euro is recorded, not priced: `markBillPaid` writes `paymentCurrency`, the amount handed over (`paidAmountMinor`, always an integer in that currency's minor unit) and the `eurRateHuf` in force at that moment. The rate is snapshotted for the same reason `priceHufSnapshot` is: a later rate change must not rewrite what a closed bill was worth. Revenue reporting sums `totalHuf` and is therefore currency-independent. See `DECISIONS.md` (2026-09-20).

**Immutability**: `itemIds` and `totalHuf` are write-once — a legitimate update only ever touches `paid` / `paidAt` / `tipHuf` / the three payment fields (enforced in `firestore.rules`). An unpaid bill can be **deleted** (`releaseBill`, "feloldás") to fix a bad split: its items' `billId` is cleared and they return to the unbilled pool. A `paid` bill is final — it can never be updated, deleted, or have its items detached again.

---

## `/settings/{settingsId}`

Single document, id `general`.

```ts
{
  eurRateHuf: number;                        // 1 EUR = N Ft, integer
  updatedAt: Timestamp;
}
```

Venue-wide operational settings the admin edits (`/admin/settings`). Readable by every signed-in role — the waiter needs the rate to take a euro payment — writable by admin only.

---

## Composite indexes

Declare in `firestore.indexes.json`:

- `orders` where `tableId == X` and `status == 'open'` *(the active-order lookup)*
- `collectionGroup('items')` where `status in [...]` orderBy `createdAt asc` *(bartender's queue — oldest first)*
- `stockMovements` where `ingredientId == X` orderBy `createdAt desc` *(the ingredient history dialog)*
- three on `bills`: `(orderId, createdAt)`, `(paid, createdAt desc)` and `(paid, paidAt desc)`
- plus a `fieldOverrides` entry making `items.status` single-field indexable at collection-group scope

Only indexes an actual query uses are declared. Two speculative ones
(`orders` by `createdAt`, `items` by `completedAt`) were removed — an unused
composite index still costs write amplification. Add them back with the view
that needs them.

The Firestore SDK logs missing index errors with a direct link to create them in the console — also commit those generated indexes to source.

---

## Adding a new collection

When adding a new top-level or subcollection:

1. Add the Zod schema to `shared/types/firestore.ts`.
2. Add a converter in `src/lib/firebase/converters.ts`.
3. Add security rules in `firestore.rules` (see `docs/SECURITY.md`).
4. Add composite indexes for any multi-field queries.
5. Add seed data in `scripts/seed.ts`.
6. **Document the collection in this file.**