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
  currentAmount: number;          // always in baseUnit
  lowStockThreshold: number;      // alert when currentAmount < this
  active: boolean;
  lowStockFlag?: boolean;         // written by onIngredientUpdate on threshold crossing
  lowStockFlagUpdatedAt?: Timestamp;
}
```

**On `lowStockFlag`**: the `onIngredientUpdate` trigger maintains it, but the UI
derives low stock straight from `currentAmount < lowStockThreshold` — a live
`onSnapshot` read is already up to date, so the flag is an audit trail of *when*
the threshold was crossed, not the thing the red badge reads. Both fields are in
the Zod schema so the typed converter doesn't silently strip them.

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