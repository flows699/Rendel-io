# Architecture Decision Log

Append-only log of significant architecture and design decisions. Each entry helps future-you (and the thesis defense) reconstruct **why** something is the way it is.

**Format**: one entry per decision, newest at the top. Keep entries short — a few sentences for context, the decision, and the alternatives rejected.

---

### 2026-11-12 — An item's `billId` must name a bill that lists it
**Context**: the attach rule accepted any string as `billId`, and item create ignored it. An item pointed at a nonexistent bill looked billed: it left the billing screen and no bill could ever collect for it.
**Decision**: on attach, and on create whenever `billId` is present, the rule `getAfter`s the bill and requires `orderId` to match and `itemIds` to contain this item.
**Alternatives considered**: `exists()` (still allows an unrelated real bill); `get()` (cannot see the bill createBill writes in the same transaction); moving attach into a Cloud Function (rules can express it).
**Consequences**: one extra document read per attached item. A forged bill that lists the item still passes this rule, but settleBill refuses it because its total disagrees with its items.

---

### 2026-10-02 — The write side of the converters validates, as a check and not a transform

**Context**: the root `CLAUDE.md` §5 has claimed from the start that *"all
Firestore writes go through typed converters with Zod parsing"*, and
`docs/PATTERNS.md` showed the implementation. Neither was true. `toFirestore`
stripped `id` and returned everything else untouched; only `fromFirestore`
parsed. Three converters' `toFirestore` (`settings`, `user`, `stockMovement`)
were never called at all. A documented invariant that the code does not hold is
worse than an undocumented one — it stops anyone from looking.

**Decision**: the factory now builds a write schema once (`schema.omit({ id: true })`,
plus its `.partial()`) and parses every write against it. Three things about
*how* are deliberate:

- **The parse result is discarded; `toFirestore` returns the raw object.** A
  `serverTimestamp()` sentinel must reach Firestore as itself, and Zod 4's
  `z.object()` strips unknown keys — returning `result.data` would silently drop
  a stray field in the very step meant to protect the data. Returning the raw
  object instead lets the key-pinned rules on `/bills` and `/ingredients` reject
  it, which is the correct place for that decision.
- **`FieldValue` sentinels are stubbed in the parse input.** `TimestampSchema` is
  duck-typed on `seconds`/`nanoseconds` because `shared/` must not import either
  Firebase SDK, so a sentinel can never satisfy it. A local helper swaps each
  `FieldValue` for a Timestamp-shaped stub before parsing. Top level only: every
  sentinel this app writes is a root audit field, and the one nested timestamp
  (`reservation.time`) is a real `Timestamp.fromDate`. A recursive walk would cost
  a deep clone per write to catch a case that does not exist.
- **It throws, in production too.** A write that does not match its own schema is
  a bug. The caller's existing `.catch()` turns it into a generic Hungarian toast,
  so no Zod text reaches the UI — the same boundary `functions/CLAUDE.md` draws for
  `HttpsError`.

`features/settings/api.ts` was rebound to `settingsConverter`, which is what makes
the merge branch live: `{ merge: true }` selects the partial schema.

**Scope, and why it is not wider**: the SDK runs `toFirestore` only for `setDoc`,
`addDoc`, `WriteBatch.set` and `Transaction.set` — `updateDoc` and
`Transaction.update` do not call it (`applyFirestoreDataConverter` appears in the
first four and not the last two). The ~20 partial updates in `features/*/api.ts`
therefore cannot be covered here, and should not be: they are validated **by
value** in `firestore.rules`, which is the work of M16 and M21, and which a client
cannot bypass. The converter guards shape at the client boundary; the rules guard
authority at the server boundary. Claiming the converter covers updates would
re-introduce exactly the kind of false invariant this entry removes.

A side effect worth noting: the SDK's own types already distinguish the two cases
(`toFirestore` is overloaded — no options means `WithFieldValue`, options mean
`PartialWithFieldValue`), so the runtime check mirrors a rule TypeScript was
quietly enforcing all along.

**Alternatives considered**:
- *Per-schema write schemas in `shared/types/firestore.ts`*: rejected. The
  sentinel problem needs `instanceof FieldValue`, and `shared/` is compiled for
  both the browser and the Admin SDK with two separate Zod copies — the check
  belongs on the client side of the seam.
- *Relaxing `TimestampSchema` to accept sentinels*: rejected. It would weaken the
  read validation, which is the side that actually guards against bad stored data,
  to fix a write-side problem.
- *Warn in production, throw in dev*: rejected. It would leave §5 half-true and
  put the interesting failure in the console of the machine least likely to be
  watched.

---

### 2026-09-29 — Stock moves only with a ledger row beside it

**Context**: stock could change from five places and none of them left a trace —
the sale in `completeOrderItem` (`increment(-needed)`), a client-side
`refillIngredient` (`increment(+n)`, no transaction), the zero on create, the
seed, and any admin writing `/ingredients` directly, which the rules allowed
with nothing pinned. A week later "why is there 300 ml of rum?" had no answer.
The only clue, `completedBy`/`completedAt` on the item, is destroyed by a bill
split, which copies items onto fresh documents.

**Decision**: a new append-only `/stockMovements` collection. Every write to
`Ingredient.currentAmount` happens inside a transaction that also appends
exactly one row: signed `delta` in the base unit, `balanceAfter`, a `reason`
from five values, the order context where there is one, the causing `userId`,
and an optional `note`. Three functions may do it — `completeOrderItem`,
`adjustStock`, `reverseOrderItem` — and `firestore.rules` denies the client
every path that could touch the field. The invariant
`sum(delta) == currentAmount` therefore holds by construction, not by
convention.

**Alternatives considered**:
- *An `onDocumentUpdated` trigger deriving the row from before/after*: rejected
  — it cannot be atomic with the write it observes (a crash between them leaves
  a balance with no row), and it has no access to the uid of whoever caused the
  change, which is most of the value.
- *A bounded history array on the ingredient document*: rejected — it grows
  against the 1 MiB limit, and every read of the stock *level* would then pay
  for the history.
- *A reporting query over orders instead of a ledger*: rejected — it can only
  ever explain sales, and refills, waste and corrections are exactly the
  movements nobody can otherwise account for.

**Consequences**: `/ingredients` could finally be locked down (below), and the
history dialog answers "where did it go" per ingredient. The ledger records only
from its introduction; the dialog says so, otherwise the missing prehistory
looks like a bug.

---

### 2026-09-29 — Stock is an integer in the base unit

**Context**: `currentAmount`, `lowStockThreshold` and `RecipeIngredient.amount`
were plain `z.number()`.

**Decision**: all three become `.int()`. This is codification rather than a
migration — `convertToBaseUnit` already `Math.round()`s on every branch, and
the seed and every fixture were integers. What forced the question was the
ledger: `sum(delta) == currentAmount` is only *exact* over integers, and an
invariant that holds approximately is worthless as an audit. Same argument as
integer HUF; ml, g and piece are the smallest units the venue measures in.

**Alternatives considered**: *scaled fixed point (tenths of a ml)*: rejected —
nothing in a bar measures below 1 ml / 1 g / 1 piece, and the conversion helper
already rounded there anyway.

**Consequences**: the ingredient form gained a matching `.int()` rule, so a
fractional threshold produces a Hungarian message instead of the opaque
permission error the stricter rules would otherwise return.

---

### 2026-09-29 — The balance is computed and written, not incremented

**Context**: `completeOrderItem` deducted with `FieldValue.increment(-needed)`.

**Decision**: compute `balanceAfter` and `tx.update(ref, { currentAmount:
balanceAfter })`. `increment()` is the right tool when you write a field you did
*not* read, because the server applies the transform at commit time. Here the
transaction must read the ingredient anyway — the sufficiency check and the Zod
parse both need it — so the document is in the read set either way, and two
concurrent completions collide and retry exactly as before. The transform bought
**zero** concurrency and withheld the one value the ledger requires: the
resulting balance. The row is written with `tx.create`, not `tx.set`, so writing
over an existing row throws; append-only is stated at the call site.

**Consequences**: a product with no recipe writes *no* row rather than a
zero-delta one, and a test pins that so nobody "fixes" it later.

---

### 2026-09-29 — The refill moves from the client into `adjustStock`, and `/ingredients` closes

**Context**: `refillIngredient` was a client `updateDoc` with `increment()`,
fired with `void` from the ingredients page — no transaction, no server
validation, no toast, no trace. And `/ingredients` was `allow write: if
isRole('admin')` with neither keys nor values pinned.

**Decision**: an admin-only `adjustStock` callable with a signed delta, a reason
(`refill` / `correction` / `waste`), an optional note and sanity limits, writing
the balance and its ledger row in one transaction. With that in place the rules
close: create is pinned to five keys with `currentAmount == 0`, update to the
four descriptive fields, delete is denied outright.

**This pays a promise.** The 2026-09-20 entry ("Editing an ingredient never
writes its stock level") said the lock-down "comes when the refill moves into a
callable next to the ledger". It could not happen earlier because rules cannot
distinguish an admin's legitimate `increment()` from a full-document clobber —
the only choices were "an admin writes anything" or "nobody refills".

**Method note**: the four deny tests were written first and run against the old
rules, where all four failed — the writes went through. That run is the evidence
the hole was real rather than theoretical. One existing test asserted that
`admin.set({ name: 'Rum', currentAmount: 1000 })` *succeeds*; on a non-existent
document that is a create with non-zero stock, so the assertion was asserting
the bug, and it was rewritten rather than worked around.

**Consequences**: admin-only, because whoever can top stock up can also make
their own shortfall disappear. A `StockAdjustDialog` exposes correction and
waste, which had no UI at all; it takes an unsigned amount and derives the sign
from the reason, since asking a user to type a minus sign is how you get a
refill of −500.

---

### 2026-09-29 — A reversal returns exactly what the sale took

**Context**: a glass breaks after the item was marked ready. There was no way
back: the stock was gone, and the only recovery was an admin refilling by hand
with nothing recording why. (This is the 1.6 item carried over from M16.)

**Decision**: `reverseOrderItem` moves the item to `new` (remake) or `cancelled`
(write-off) and gives the stock back — but **the amount comes from the ledger,
not from the recipe**. Inside the transaction it queries the item's own
`stockMovements` and negates the `sale` rows.

Three reasons: a recipe edited between the completion and the reversal would
make a recomputation return the wrong amount and break the ledger silently;
the same query finds an existing `reversal` row, so idempotence comes free
without a flag field on the item; and it is the **third** instance of the
argument this project already makes — the client SDK cannot query inside a
transaction, the Admin SDK can. `openOrder` and `settleBill` exist for the same
reason, and three instances argue a principle much better than two.

**Alternatives considered**:
- *Recompute from the recipe*: rejected for the correctness reason above; there
  is a test that edits the recipe between the two calls.
- *A `reversed: true` flag on the item for idempotence*: rejected as redundant —
  the ledger already answers it.
- *A rules branch allowing a client `ready → new`*: rejected outright. It would
  reopen the stock hole: the same item could be completed twice against one
  deduction. The absence is documented in `firestore.rules` so it reads as
  deliberate.

**Consequences**: a billed item cannot be reversed (the same invariant the rules
and `BILL_TOTAL_MISMATCH` protect — a bill's total must not drift from its
documents), nor can a `served` one. The ingredient level is re-read rather than
taken from the sale row's `balanceAfter`, which is historical.
*Amended 2026-11-06*: the refusal is "net delta per ingredient is already
zero", not "a `reversal` row exists" — otherwise sale / reversal / sale could
never be reversed again and the second sale's stock was lost.

---

### 2026-09-29 — `onIngredientUpdate` deleted rather than turned into a notification

**Context**: the trigger maintained `lowStockFlag` / `lowStockFlagUpdatedAt`,
which nothing reads — the dashboard derives low stock live from
`currentAmount < lowStockThreshold`, and an `onSnapshot` read is already current.

**Decision**: delete the trigger, the two schema fields and their documentation.
With a ledger it is not merely useless but actively worse: it would fire on
every stock movement, write back to the document it just observed, and maintain
a second definition of "low" that can drift from the one the UI shows.

Its one surviving purpose — *when* the threshold was crossed — is now answered by
the movement row whose `balanceAfter` first fell below it.

**Alternatives considered**: *turn it into a real notification*: that needs a
`/notifications` collection and a dashboard reader, which is a feature, not
hardening. It belongs in M17 alongside the reports page.

**Consequences**: safe on existing data — `z.object` strips the unknown keys off
any document that still carries them.

---

### 2026-09-29 — Revenue is booked by `paidAt`, and every bill query is bounded

**Context**: `useAllBills` was a live subscription to the entire `bills` collection with
no `limit` and no date filter, mounted on **both** admin pages. Every dashboard load
streamed the venue's whole history to compute one day's revenue, and the answer to
"does it scale?" was "no". Worse, the aggregation keyed on `createdAt`, so a bill
opened at 23:30 and settled at 00:15 was booked to the **previous** day — a bar closing
after midnight would misreport revenue every single night.

**Decision**: split the hook by what the two consumers actually need.
`useOpenBills()` queries `paid == false`, which is bounded by how many tables are open
right now and needs no limit. `useRecentPaidBills(sinceMs)` queries
`paid == true && paidAt >= since`, ordered by `paidAt` descending, with
`limit(500)`. The dashboard asks for seven days (what its chart shows); the bills page
asks for a window that follows its period toggle (30 days / 26 weeks / 12 months) and
says so in its header. `aggregateBillsByPeriod` and the revenue chart now bucket on
`paidAt`, and a paid bill whose `paidAt` has not landed yet is **skipped** rather than
booked to the wrong period.

**Alternatives considered**:
- *Keep one hook, add `limit(500)`*: rejected — the two pages want different windows,
  and a shared limit would silently truncate whichever one needed more.
- *`paidAt ?? createdAt` as the bucket key*: rejected — it reintroduces the exact
  off-by-one-day error for any row missing `paidAt`, which is the bug being fixed.
  `paidAt` is optional in the schema only so pre-multi-currency bills still parse.
- *Server-side aggregation (a callable or a scheduled rollup doc)*: rejected as out of
  scope — it is a reporting feature, not hardening, and belongs with the reports page.

**Consequences**: three new `bills` composite indexes — `(orderId, createdAt)`,
`(paid, createdAt DESC)`, `(paid, paidAt DESC)` — which **must be deployed**, because
the emulator serves missing composite indexes silently and no test will catch it. The
bills page no longer shows the all-time total; it shows the selected window, which is
what a bounded query can honestly report.

---

### 2026-09-20 — A 'new' order item's editable surface is two fields, checked twice

**Context**: the `items` update rule let a waiter/admin write *anything* on an item still in `new` status — the branch checked only the old and new `status`, with no `affectedKeys()` restriction, unlike every other branch in the same rule. `completeOrderItem` then multiplied the recipe amount by `item.quantity` without re-validating it. A waiter could set `quantity: -100` from the console; the bartender's next "Kész" tap computed `needed = amount * -100`, sailed through `currentAmount < needed` (false for a negative number), and ran `increment(+100 * amount)` — **minting ingredients out of nothing**. A fractional quantity, or re-pointing `productId` at an expensive recipe while keeping the cheap `priceHufSnapshot`, exploited the same gap.

**Decision**: narrow the branch to `hasOnly(['status', 'quantity'])` with `quantity is int && quantity > 0`, and add an independent integer/positivity check inside the `completeOrderItem` transaction. Both must fail for stock to move wrongly. The rule is the boundary; the function is what does the arithmetic, and the thing doing the arithmetic does not get to assume its input was already checked.

**Alternatives considered**: fixing only the rule — rejected: the rule is the one thing a future edit can loosen by accident, and the function is where the damage happens. Fixing only the function — rejected: it leaves `productId` and `priceHufSnapshot` freely rewritable, which corrupts the bill even when stock is safe. Moving quantity edits into a callable — rejected as disproportionate: adjusting a line before the bar picks it up is not a privileged operation, it just needs a bounded write surface.

**Consequences**: eight rules tests pin the allowed and denied keys (they failed before the fix, which is what proved the hole), and two integration tests forge a negative and a fractional quantity through the Admin SDK to confirm the function refuses on its own.

---

### 2026-09-20 — Editing an ingredient never writes its stock level

**Context**: `saveIngredient` was a whole-document `setDoc`, and `IngredientDialog` filled `currentAmount` from the snapshot read when the dialog opened. An admin who left the dialog open, then saved a renamed ingredient, silently restored the stock to its pre-deduction value — undoing every sale the bartender had completed in between. The hard rule says stock moves only through `completeOrderItem`; this was a last-write-wins path around it, in the same file as `refillIngredient`, which does it correctly with `increment()`.

**Decision**: split the write in two. `createIngredient` is the only path that sets `currentAmount`, and it sets it to zero; `updateIngredient` patches just the hand-edited fields (`name`, `baseUnit`, `lowStockThreshold`) via `updateDoc`. An `IngredientDraft` type makes the omission explicit rather than incidental.

**Alternatives considered**: keeping one function and stripping `currentAmount` inside it — rejected: create and edit genuinely differ (one initialises stock, one must not touch it), and a single function hides that behind a conditional. Blocking `currentAmount` writes in `firestore.rules` — cannot be done yet: the rules cannot tell an admin's legitimate `increment()` refill from a clobber. That lockdown lands when refilling moves into a callable alongside the stock-movement ledger.

**Consequences**: stock now has exactly two client-reachable writers — the refill increment and the Cloud Function — instead of three.

---

### 2026-09-20 — Deactivating or demoting a user revokes their session

**Context**: `deactivateUser`, `updateUser` and `deleteUser` changed the Auth record and the `/users` doc but never called `revokeRefreshTokens`. A custom claim only reaches the client on its next token refresh, so a demoted user kept their old `role` — and with it their old rules access — for as long as their current ID token lived. `firestore.rules` does not read the `active` field either, so a disabled account's open tab kept working.

**Decision**: revoke in `deactivateUser` unconditionally, and in `updateUser` only when the role actually changed — signing someone out because a typo in their name was fixed would be its own bug. `deleteUser` is left alone: the account record that would carry the revocation timestamp is being deleted anyway.

**Alternatives considered**: checking `active` in `firestore.rules` via `get(/users/$(uid))` — rejected for now: it adds a document read to every rule evaluation. Putting `active` in the custom claim is the cheaper version of that idea and remains open.

**Consequences**: this caps the exposure window, it does not close it. Firestore rules do not consult revocation state, so an already-issued ID token still passes until it expires; what revocation prevents is the client minting a replacement. Be precise about this distinction in the defence rather than claiming instant lockout.

---

### 2026-09-20 — A waiter may clear a reservation, but never write one

**Context**: `freeTable` writes `{ status: 'free', reservation: null }`, while the waiter rule allowed `hasOnly(['status'])`. Every waiter tap on "🟢 Asztal felszabadítása" was therefore denied by `firestore.rules` — the button could only ever work for an admin. It went unnoticed because the integration tests ran against the emulator unauthenticated, so they never exercised the waiter's rule path. It also made the 2026-05-29 "reservation stays until an admin clears it" limitation worse than documented: the waiter could not free the table at all, not merely leave a stale reservation behind.

**Decision**: widen the waiter branch to `hasOnly(['status', 'reservation'])`, keep the `free` / `occupied` value check, and allow the `reservation` key **only** when the new value is `null`. Clearing is what freeing a table means; creating or editing a reservation stays admin-only, so the attack surface grows by exactly one erasable field on a table the waiter may already flip.

**Alternatives considered**: splitting `freeTable` into a status write plus an admin-only reservation clear — rejected, it drops atomicity (a table could end up free while still showing a reservation) for no security gain. Leaving the reservation untouched by `freeTable` — rejected: a stale reservation on a freed table misleads the next waiter, which is the exact complaint the original limitation records.

**Consequences**: the emulator-backed `freeTable` tests now sign in as a waiter, which is who actually presses the button.

---

### 2026-09-20 — A table is seated by its first item, not by opening the order

**Context**: `createOrder` flipped `Table.status` to `occupied` in the same call that created the order. A waiter who tapped a free (green) table, looked at the menu and backed out left it red, with an empty `open` order attached — and the next tap created a *second* open order for the same table, which `useActiveOrder` (a `limit(1)` query) would then pick between arbitrarily.

**Decision**: split the two events. `openOrderForTable` returns the table's existing open order or creates one, and never writes the table. `addOrderItem` became a transaction that writes the item and, only when the table is not already `occupied`, seats it. Leaving the order page with zero items cancels the empty order.

**Alternatives considered**: creating the order lazily on the first item — rejected, the order id is in the route (`/tables/:tableId/order/:orderId`) and the page would have to handle an id-less state. A scheduled cleanup of empty orders — rejected as machinery for a case the reuse lookup already makes harmless.

**Consequences**: "occupied" now means "has ordered something", which is what the floor plan's colour was always read as. `addOrderItem` costs one extra document read per item.

---

### 2026-09-20 — Euro is a payment attribute, not a second set of prices

**Context**: the venue wanted to accept euro. The project's hard rule is that money is integer HUF (`priceHuf`, `totalHuf`), and the thesis' reporting is built on summing `totalHuf`.

**Decision**: keep HUF canonical and record the payment. Products, order items, bill totals and tips stay integer forint; at payment time the waiter picks HUF or EUR, and the bill stores `paymentCurrency`, `paidAmountMinor` (integer — forint, or euro **cent**) and `eurRateHuf`, the rate in force at that moment. Conversion happens once, on `totalHuf + tipHuf`, in `src/lib/currency.ts`. The rate lives in `/settings/general`, editable by the admin.

**Alternatives considered**: a parallel `priceEur` on every product — rejected: two prices drift, and the integer-HUF rule dies with them. Converting per line — rejected: rounding each line separately makes the euro total disagree with the forint total the guest was shown. A live exchange-rate API — rejected: a network dependency in the payment path, for a number a venue sets once a day anyway.

**Consequences**: revenue figures stay currency-independent and need no back-conversion. A euro payment's cent amount is a historical fact, not a derived value — changing the rate never rewrites a settled bill.

---

### 2026-09-20 — Bartender may move a card back from Folyamatban to Új

**Context**: the Kanban board was one-way. A card tapped by mistake could only go forward, and going forward is `completeOrderItem` — which deducts stock.

**Decision**: allow `new ↔ in_progress` in both directions for bartender and admin, as a `status`-only write. The rules branch lists both allowed values on both sides and requires the value to actually change, so `ready` stays unreachable from the client — it remains exclusively `completeOrderItem`'s to set, because that is what deducts ingredients.

**Consequences**: the security boundary is unchanged; only the harmless half of the queue became bidirectional.

---

### 2026-09-20 — Mobile drawer instead of a second layout (and no shadcn `sheet`)

**Context**: `SidebarLayout` hardcoded a 240px rail with no breakpoint behaviour. On a 768px tablet — the device the waiter actually works on — that is a third of the viewport, and on a phone the content column becomes unusable. The project's own rule ("touch targets ≥ 44×44px, waiters use tablets") was being violated by the most-tapped controls: the quantity steppers and the "Kihozva" button were 28px.

**Decision**: one layout, made responsive. Below `md` the existing aside becomes an off-canvas drawer (`fixed` + `-translate-x-full`, backdrop, hamburger in a `md:hidden` top bar); from `md` up nothing changes. Implemented with `useState` and transforms rather than adding shadcn's `sheet` — we needed a slide-in panel, not a dialog primitive, and the root CLAUDE.md rule is to expand existing tools before adding libraries. `BarArea` was converted from its ad-hoc header to `SidebarLayout` at the same time, so all three roles now share one shell. `FloorPlan`'s scale clamp got a `0.45` floor (≈40px tables) with the canvas scrolling below that, instead of shrinking tables to an untappable 18px.

**Alternatives considered**: a separate mobile layout component — rejected, it doubles the surface that has to stay in sync for three role areas. Adding `sheet` — rejected as a dependency for one panel.

**Consequences**: every page inherits the drawer for free, including any added later. The `md` breakpoint is now load-bearing: a new area must render inside `SidebarLayout` to get it.

---

### 2026-09-20 — `markBillPaid` settles the bill and frees the table in one transaction

**Context**: `markBillPaid` did `updateDoc(bill)` → `getDocs(sibling bills)` → a separate `runTransaction` to close the order and free the table. Two waiters paying the last two bills of a split at the same moment both read "not all paid", so neither closed the order and the table stayed `occupied` with no open order — recoverable only by the manual "Asztal felszabadítása" action.

**Decision**: one `runTransaction`. The sibling bill **ids** are still collected by a query beforehand (the client SDK cannot run a query inside a transaction), but their `paid` **state** is read with `tx.get` inside it, alongside the write that settles this bill. A concurrent payment now invalidates the read set and Firestore retries, so exactly one of the two callers observes "all paid" and performs the close.

**Alternatives considered**: moving the whole thing into a Cloud Function — rejected; the root CLAUDE.md already scopes client-side `runTransaction` to non-sensitive multi-document ops, and bill settlement is fully constrained by `firestore.rules` (a paid bill is immutable). A Firestore trigger on `/bills` — rejected as an eventually-consistent path for something the waiter is standing there waiting to see.

**Consequences**: the read set now includes every bill of the order, so a very large split retries more often. Bills per order are single digits in practice.

---

### 2026-09-20 — `Order.totalHuf` removed rather than maintained

**Context**: `createOrder` wrote `totalHuf: 0` and nothing ever updated it. Every view (order page, billing dialog, admin reports) summed the `OrderItem` docs it was already subscribed to. The field was a schema-level promise the code never kept.

**Decision**: remove it from `OrderSchema`, the converter, `createOrder`, the security rules and the seed/test fixtures. The item documents are the source of truth.

**Alternatives considered**: maintaining it — rejected. Keeping it correct means a transaction on every add / quantity change / cancel / bill split, for a number that no reader needs: each consumer already holds a live `onSnapshot` of the items and can sum them for free. The only real argument for denormalizing is reading an order's total *without* reading its items, and no screen does that.

**Consequences**: an order header alone no longer answers "how much is this table". Add the field back with a transaction if a future report needs it.

---

### 2026-09-20 — No i18n layer and no global state store

**Context**: `CLAUDE.md` mandated Hungarian strings in `src/i18n/hu.ts` and Zustand for UI state. Neither existed: strings are inline in every component, and `zustand` was not even a dependency. The docs were describing an intention, not the system.

**Decision**: drop both mandates and record why. **i18n**: the app is single-venue and single-language by design; an indirection layer whose every key has exactly one value adds a lookup between the developer and the text without ever enabling a translation. Label maps shared across components (status labels, category labels) live in a module beside the shared component instead. **Global store**: all server state is Firestore via `onSnapshot` — mirroring it into a store is explicitly forbidden — and what remains is per-component UI state (open dialog, search term, selected table) that has no cross-tree readers. A store with nothing to hold is ceremony.

**Alternatives considered**: implementing both to match the docs — rejected as work that makes the codebase larger without making it better; the honest fix for a doc that contradicts the code is to correct whichever one is wrong, and here it was the doc.

**Consequences**: adding a second language later means a real refactor, not a config change. Accepted: it is not a goal of this thesis. If genuinely cross-cutting client state ever appears, introducing a store is a local change.

---

### 2026-09-20 — Only indexes an actual query uses are declared

**Context**: `firestore.indexes.json` declared four composite indexes; three were unused. Two documented sort orders (the bartender queue by `createdAt`, the ready list by `completedAt`) had been designed and indexed but never wired into the queries.

**Decision**: implement the one that mattered — the bartender's queue now queries `orderBy('createdAt', 'asc')` and `KanbanBoard` groups each column by table, as `docs/UI_DESIGN.md` always specified — and delete the two indexes nothing queries. An unused composite index is not free: it costs write amplification on every document write.

**Consequences**: `firestore.indexes.json` is now a description of the query surface rather than a wish list. A new multi-field query must add its index back.

---

### 2026-07-28 — Per-unit bill splitting by splitting the OrderItem document

**Context**: A `served` `OrderItem` is one line (`quantity: 3`), not one unit — the pre-existing `számlabontás` flow could only assign a whole line to a bill. A group of guests splitting one multi-quantity round (e.g. `Sör ×3`, 2-and-1) had no way to pay separately.

**Decision**: keep `Bill.itemIds: string[]` and `OrderItem.billId?: string` exactly as they are — no schema migration. When a chosen quantity doesn't line up with whole docs, `createBill` (single `runTransaction`) shrinks the original doc's `quantity` to the *unbilled remainder* and creates a **sibling doc** carrying the *billed* part, with `billId` set and the original's `productId` / snapshots / `createdAt` / `completedAt` / `completedBy` copied over. A doc is **frozen once billed**: `firestore.rules` only allows shrinking `quantity` while `!billId`, so a bill's `totalHuf` can never drift from the docs it references after the fact. `groupUnassignedItems` (in `src/features/billing/utils.ts`) re-groups sibling docs of the same product/price for display, so the waiter never sees the document split — a row reads `Sör 2 / 3` whether it's one doc or two. A new `releaseBill` lets an **unpaid** bill be undone ("feloldás"): it clears `billId` (via `deleteField()`, never `null` — the schema field is `.optional()` not `.nullable()`) on its items and deletes the bill; sibling docs are **not** merged back, since that would require growing a billed-or-previously-billed doc's quantity, which is exactly the invariant the freeze protects.

`firestore.rules` splits the old single `billId`-assignment branch into three: **attach** (`billId`-only, requires the doc currently unbilled), **shrink** (`quantity`-only, requires still unbilled, strictly decreasing, `> 0`), and **detach** (`billId`-only, clearing, requires `get()`-reading the referenced bill and finding `paid == false`). This also closes two latent holes the old single combined branch had: a waiter could previously shrink quantity on an *already-billed* doc without updating the bill's total, and could re-point `billId` from one bill straight to another in a single write. `/bills` update is now further restricted to `hasOnly(['paid', 'paidAt', 'tipHuf'])`, making `itemIds`/`totalHuf` write-once, and delete is allowed only while `paid == false`.

**Alternatives considered**:
- *`Bill.lines: { itemId, quantity }[]` + an `OrderItem.billedQuantity` counter* — rejected. It turns every bill total and the "is this item fully billed" check into a derived, join-like computation instead of a direct field read, and duplicates the price snapshot logic between `Bill` and `OrderItem`. The chosen design keeps `Bill.itemIds` a plain list of full documents, unchanged from before this feature.
- *Merging sibling docs back together on `releaseBill`* — rejected. It would require increasing a doc's quantity, breaking the "frozen once billed, monotonic decrease while unbilled" invariant that makes the rules provably safe. `groupUnassignedItems` makes the visual cost of not merging effectively zero.
- *Enforcing `priceHufSnapshot` against the live `/products` doc on item `create`* — rejected as unenforceable without contradicting the existing snapshot invariant (2026-02-01): if the admin changes a price mid-shift, a correct historical snapshot would no longer match the live product and would be wrongly rejected. Firestore rules also cannot correlate one document's write against another pending write in the same transaction, so the split's own source doc can't be cross-checked either. Accepted residual: a forged client could create a `served` item at an arbitrary price. This is not a new capability — the pre-existing `new`-item create rule never checked price against `/products` either — and it only ever **overcharges** a guest, never touches stock (`completeOrderItem` never runs on a `served` doc) or steals inventory. The actual trust boundary here has always been "the waiter is an authenticated, accountable employee," not the rules layer.

**Correction to the 2026-02-15 entry** ("Bill splitting via client-side runTransaction, not a Cloud Function"): its stated consequence — a `resource.data.paid == false` guard on `/bills` update — did not actually exist in `firestore.rules` until this change. It does now.

---

### 2026-07-25 — Tip (borravaló) stored as a separate Bill.tipHuf field
**Context**: Guests may optionally leave a tip when paying a bill. We needed to decide whether the tip is folded into the existing `Bill.totalHuf` or tracked separately.
**Decision**: Add an optional `tipHuf` field to `/bills/{id}`, set via `markBillPaid`. `totalHuf` remains exactly the sum of the bill's `OrderItem` snapshots — it never includes the tip. The amount actually collected is `totalHuf + tipHuf`. The waiter picks the tip via quick percent buttons (0/10/15/20%, rounded to the nearest 10 HUF via `calcTipFromPercent`) or a custom HUF amount, both in `BillingDialog`. The admin Bills report sums tips separately (`calcTotalTips`, and per-period in `aggregateBillsByPeriod`).
**Alternatives considered**: Adding the tip directly into `totalHuf` — rejected, because it would permanently mix venue revenue with a gratuity that legally/operationally belongs to staff, making it impossible to report or account for separately after the fact. A separate `/tips` collection — rejected as unnecessary; a tip is always 1:1 with the bill it was given on, so a field on `Bill` is simpler and keeps the write atomic with `markBillPaid`.

---

### 2026-06-16 — react-hooks/set-state-in-effect disabled project-wide
**Context**: `useFirestoreCollection`, `useFirestoreDoc`, `useRecipe`, `useBills`, `useOrderItems`, and `RecipeEditor` all call `setState` synchronously at the start of a `useEffect` to reset the `loading` flag before subscribing (or to seed form rows from fetched data with an `initialized` guard). ESLint's `react-hooks/set-state-in-effect` rule flags these as potentially causing cascading renders.
**Decision**: Disable the rule in `eslint.config.js` with an explanatory comment. The pattern is intentional and correct: the `onSnapshot` callback fires almost immediately with the locally-cached snapshot (Firestore persistence), so the extra render is negligible. Alternatives — initialising state lazily or using a `useRef`-based flag — add complexity with no correctness benefit.
**Alternatives considered**: Per-line `eslint-disable` at each call site — rejected, it scatters the rationale across 6+ files. Refactoring to avoid the synchronous `setState` — rejected, it obscures the subscription lifecycle logic without improving correctness.

---

### 2026-05-29 — Admin can operate the bar Kanban (completeOrderItem + in_progress)
**Context**: Development and ops oversight require an admin to mark order items ready (triggering stock deduction) without needing a separate bartender account. The `completeOrderItem` Cloud Function previously restricted callers to `bartender` only.
**Decision**: Allow `admin` role in `completeOrderItem` alongside `bartender`. Grant admin the `new → in_progress` Firestore rule on order items (the same transition bartenders have). Admins still cannot set `status = 'ready'` directly via Firestore — the Cloud Function remains the only path for that, keeping stock deduction atomic and auditable. A new `BarPage` in AdminArea reuses the existing `KanbanBoard` component unchanged.
**Alternatives considered**: Separate admin-only Cloud Function for `completeOrderItem` — rejected (unnecessary duplication). Giving admin the direct `→ ready` Firestore rule — rejected (would bypass stock deduction and break the CLAUDE.md hard rule).

---

### 2026-05-29 — Admin has full operational order authority
**Context**: The admin area includes a floor plan with the same action menu as the waiter view, including "Új rendelés" / "Rendelés megnyitása". However `firestore.rules` only permitted `waiter` to create orders and order-items, so the button silently failed (permission denied → error toast → no navigation).
**Decision**: Grant `admin` the same operational order permissions as `waiter`: create orders, create order-items, edit new items (quantity/cancel), and mark ready items as served. The ownership check on `waiterId == request.auth.uid` is preserved — the admin's own uid is stored as `waiterId`. The rule is expressed as `isOneOf(['waiter', 'admin'])` using the existing helper.
**Alternatives considered**: Separate "admin-only" cloud function for order creation — rejected, it adds a function invocation with no security benefit; the existing client-side path is fine once the rules are updated.

---

### 2026-05-29 — Floor plan: geometry stored on Table document, logical canvas
**Context**: Admin needed an interactive top-down floor plan to place, drag, and resize tables. We needed to decide where to store geometry and what coordinate space to use.
**Decision**: `x, y, width, height, shape` stored as optional fields directly on the `/tables/{id}` document. All coordinates are in a logical 1000×700 px canvas; the FloorPlan component scales it via CSS `transform: scale()` to fit the available width. Optional fields mean tables without geometry get auto-positioned at render time and the existing schema/seed stays valid.
**Alternatives considered**: Separate `/floor-plan` document holding a layout array — rejected because it would require a transaction to keep it in sync with table deletes; embedding in the Table is simpler and atomic.

### 2026-05-29 — react-rnd for drag-and-resize
**Context**: CLAUDE.md requires justification for every new library. The floor plan editor needs per-table drag and resize with parent bounds clamping and `scale` support.
**Decision**: Added `react-rnd` (v10). A hand-rolled solution with native pointer events would require handling offset math, bounds checking, scale correction, and resize handles — substantial error-prone code. react-rnd is a focused, well-maintained library that solves exactly this problem; it is only rendered in edit mode so it does not affect the read-only views for waiters/bartenders.
**Alternatives considered**: Native pointer events (too much code for a thesis scope); react-konva (canvas-based, overkill, much larger).

### 2026-05-29 — reservation.time uses Timestamp.fromDate, not serverTimestamp
**Context**: CLAUDE.md mandates `serverTimestamp()` for all Firestore timestamps. `reservation.time` is a user-chosen appointment time, not an audit field.
**Decision**: Use `Timestamp.fromDate(new Date(datetimeLocalValue))` for `reservation.time`. The `serverTimestamp()` rule covers audit fields (`createdAt`, `updatedAt`) — fields that record *when something happened on the server*. A reservation time is a *future domain event chosen by the user*, which must be stored as-is.
**Alternatives considered**: Storing as a plain ISO string — rejected to stay consistent with Firestore Timestamp types used elsewhere and to allow future Firestore range queries.

### 2026-05-29 — Reservation stays on table after waiter seats guest
**Context**: When a waiter creates an order at a reserved table the status flips to `occupied`, but the `reservation` object remains (security rule only allows `status` update for waiters).
**Decision**: Accept this as a known limitation. Admin clears the reservation explicitly. The alternative (allowing waiter to also update `reservation`) adds rule complexity and a wider attack surface for negligible UX gain — the admin already monitors the table view in real time.
**Superseded on 2026-09-20** — see below: the status-only rule turned out to break "Asztal felszabadítása" for waiters outright, so clearing a reservation is now allowed (setting one still is not).

---

## 2026-01-10 — Initial stack and architecture

**Context**: BSc thesis project, single-developer, hospitality POS with real-time sync between waiter and bartender views.

**Decision**: React 18 + Vite + TypeScript SPA, Firebase backend (Auth + Firestore + Cloud Functions + Hosting), single codebase with role-based routing, shadcn/ui + Tailwind for design system.

**Alternatives considered**:
- *Next.js*: rejected, no SSR/SEO benefit for an internal POS; adds complexity.
- *Two separate apps for waiter/bartender*: rejected, doubles deploy/config work, no real benefit over role-based routing in one app.
- *Realtime Database*: rejected, Firestore has stronger queries and transactions (critical for atomic stock deduction).
- *No Cloud Functions, client-side only*: rejected, security rules can't validate recipe-based stock decrements, and admin user creation requires the Admin SDK anyway.

**Consequences**: slightly more setup complexity from Cloud Functions, but defensible security model and atomic stock operations. Custom claims require token refresh after role changes.

---

## 2026-01-15 — Stock deduction exclusively in Cloud Function

**Context**: Ingredient stock must decrease when a bartender marks an item ready. The decrement amount depends on the product's recipe, and any client could forge the amount or bypass it entirely if done client-side.

**Decision**: `completeOrderItem` is a callable Cloud Function that runs a Firestore transaction: reads the recipe, verifies each ingredient has sufficient stock, decrements all ingredients atomically, and sets `OrderItem.status = 'ready'`. Firestore security rules explicitly deny direct writes to `Ingredient.currentAmount` from clients.

**Alternatives considered**:
- *Client-side `runTransaction`*: rejected, security rules cannot inspect the transaction's business logic (recipe amounts), so any client could write arbitrary decrements.
- *Batched writes*: rejected, batches don't read, so recipe lookup would require a separate round-trip and opens a TOCTOU race.

**Consequences**: one Cloud Function invocation per item completion adds ~200–500 ms latency, which is acceptable for a bar context. The atomicity guarantee eliminates overselling.

---

## 2026-01-15 — Firebase Auth custom claims as the role authority

**Context**: Users have one of three roles (admin, bartender, waiter). Role must be enforced server-side for both security rules and Cloud Function access control.

**Decision**: The role is stored in the Firebase Auth ID token as a custom claim (`token.role`). Firestore security rules and Cloud Functions both read from `request.auth.token.role`. The `/users/{uid}.role` Firestore field is display-only and carries no authority.

**Alternatives considered**:
- *Firestore-based role lookup in rules*: rejected, `get()` calls in rules are expensive, add latency, and can fail silently under load.
- *Role in JWT sub-claim or email domain*: rejected, not flexible enough for reassignment.

**Consequences**: after a role change the user must obtain a fresh token (`getIdToken(true)` or re-login). The admin `createUser` and `updateUser` functions handle claim setting.

---

## 2026-01-20 — User creation exclusively via Cloud Function

**Context**: Creating a Firebase Auth user requires the Admin SDK, which means it cannot run client-side. Additionally, calling `createUserWithEmailAndPassword` from the admin's browser would silently sign the admin out and sign in as the new user.

**Decision**: `createUser` is a callable Cloud Function (admin-only, enforced via custom claim) that calls `admin.auth().createUser()`, sets the role claim, and creates the `/users/{uid}` Firestore document in one sequence.

**Alternatives considered**:
- *Client-side creation + separate claim-setting call*: rejected, window between user creation and claim assignment would allow the new user to log in with no role.

**Consequences**: admin can never accidentally sign themselves out. Role is set atomically with user creation.

---

## 2026-02-01 — Price and name snapshot on OrderItem at creation time

**Context**: Menu prices and product names change over time. Historical orders and bills must reflect what the guest was actually charged.

**Decision**: When a waiter adds an item to an order, `priceHufSnapshot` and `productNameSnapshot` are copied from the current Product document onto the `OrderItem`. Billing uses these snapshot fields, never the live product data.

**Alternatives considered**:
- *Always read current product price at billing time*: rejected, a price change mid-session would silently alter an open bill.
- *Version products by timestamp*: rejected, over-engineering for this scope.

**Consequences**: the Product document can be edited freely without affecting in-flight orders. Deleted products don't break existing order display.

---

## 2026-02-15 — Bill splitting via client-side runTransaction, not a Cloud Function

> **Partially revised on 2026-09-21** — splitting stays here, settlement does not.
> See "Bill settlement moves to a `settleBill` Cloud Function" below.

**Context**: A table's served items may be split across multiple bills (e.g., guests paying separately). This requires reassigning `OrderItem.billId` values and creating `Bill` documents transactionally.

**Decision**: bill splitting is handled client-side with `runTransaction`. No Cloud Function is needed because there is no privileged computation: assigning items to bills doesn't change inventory, prices, or auth state. Security rules allow waiters to update `billId` on served items and to create Bill documents.

**Alternatives considered**:
- *Cloud Function for bill splitting*: rejected, adds latency and complexity with no security benefit — the waiter has legitimate write access to these fields.

**Consequences**: splitting is fast (no CF cold-start). The tradeoff is that security rules must be carefully scoped to prevent a waiter from altering finalized (paid) bills — handled by a `resource.data.paid == false` condition.

---

## 2026-03-01 — serverTimestamp() for all Firestore timestamps

**Context**: Clients may have incorrect system clocks. Timestamps used for ordering (order creation, completion time) must be consistent across all clients.

**Decision**: All `createdAt`, `updatedAt`, `completedAt`, and `paidAt` fields are written with `FieldValue.serverTimestamp()` (Admin SDK) or `serverTimestamp()` (client SDK). The `new Date()` client clock is never used for Firestore writes.

**Alternatives considered**:
- *Client timestamp*: rejected, clock skew would corrupt ordering of the kanban view and billing timeline.

**Consequences**: Firestore timestamps are authoritative. Before the server acknowledges the write, the local optimistic value may show `null` — components handle this gracefully.

---

## 2026-03-10 — onSnapshot subscriptions for all live views

**Context**: The bartender and waiter views must reflect each other's actions in real time (item status changes). Polling would add latency and waste bandwidth.

**Decision**: All views that need real-time data use `onSnapshot` listeners via the typed `useFirestoreCollection` / `useFirestoreDoc` hooks. One-shot `getDoc` / `getDocs` calls are limited to form initial values.

**Alternatives considered**:
- *REST polling*: rejected, up to several seconds of lag; unacceptable for a live kitchen display.
- *React Query with refetch intervals*: rejected, not real-time; would require Firebase REST API instead of SDK.

**Consequences**: multiple open listeners per page (one per collection). Firebase charges per document read; for a single-venue demo this is acceptable. Each hook returns an unsubscribe function called on component unmount to prevent listener leaks.

---

## 2026-05-28 — Production deploy: service account for initial data seeding

**Context**: The emulator seed script (`scripts/seed.ts`) needs to run against the production Firebase project once to populate initial data (users, tables, products, ingredients, recipes). The Firebase Auth emulator env vars must be absent for production writes.

**Decision**: A separate npm script `seed:prod` runs the same seed.ts without emulator env vars. Authentication uses Application Default Credentials (ADC) — the developer runs `firebase login` and uses the Firebase CLI token, or downloads a service account key and sets `GOOGLE_APPLICATION_CREDENTIALS`. The script is idempotent: it skips already-existing users.

**Alternatives considered**:
- *Manual data entry via the app UI*: rejected for initial setup, too slow for 15 ingredients and 20 products.
- *Separate seed-prod.ts*: rejected, duplicate maintenance burden; environment variable presence controls the target.

**Consequences**: `npm run seed:prod` must never be run with emulator env vars set. The script is safe to re-run (idempotent for users, last-write-wins for other collections).

---

## 2026-09-21 — Bill settlement moves to a `settleBill` Cloud Function

**Context**: this revises the 2026-02-15 decision below, and the revision is the
point. That decision kept bill splitting client-side on the grounds that there
is "no privileged computation". For *splitting* that still holds. For
*settlement* it turned out not to: `markBillPaid` had to decide whether every
other bill of the order was paid, in order to close the order and free the
table. That is a query, and the client Firestore SDK cannot run a query inside a
transaction — so the sibling bill ids were collected **before** the transaction.
A bill created in between was simply absent from the list, `allPaid` came out
`true`, and the table was freed with an unpaid bill on it.

**Decision**: settlement moves into a `settleBill` callable. The Admin SDK reads
the sibling-bill query inside the transaction, which turns that race into a
retry. While there, the function also recomputes `totalHuf` from the item
documents the bill references and refuses to settle a bill whose stored total
disagrees (`BILL_TOTAL_MISMATCH`), validates the payment amount against the
venue's EUR rate, and refuses to free a table that still has an unbilled served
item. `orderId` and `tableId` are read from the bill document, never taken from
the caller. `firestore.rules` consequently denies **all** client updates to
`/bills`.

Splitting (`createBill`) and releasing (`releaseBill`) stay client-side: they
touch only documents the waiter may legitimately write, and neither decision
depends on a query.

**Alternatives considered**:
- *Keep it client-side and accept the race*: rejected — it strands revenue, and
  it is the failure a reviewer would find first.
- *Denormalize an unpaid-bill counter on the order*: rejected, it needs the same
  transactional guarantee and adds a field that can drift.

**Consequences**: one Cloud Function round-trip when taking a payment (not on
the hot path — it happens once per bill). The bill's total is no longer a client
claim: the client may propose it, but the server will not settle one that
disagrees with the items. The "money is integer HUF" rule is now enforced on the
server too, not only in the UI.

---

## 2026-09-21 — Order opening moves to an `openOrder` Cloud Function

**Context**: `openOrderForTable` was a check-then-act — `getDocs` for an open
order, then `addDoc` if there was none, with no transaction between them. Two
waiters tapping the same table at the same moment each saw "no open order" and
created one. `useActiveOrder` takes `limit(1)` and would then pick between the
two arbitrarily, so half the table's items could land on an order nobody is
looking at.

**Decision**: the same reasoning as `settleBill` — the existence query has to run
inside the transaction that creates the order, and only the Admin SDK can do
that. `openOrder` takes a `tableId`, stamps `waiterId` from the caller's token,
and returns the existing order when there is one. `/orders` create is now denied
to every client role.

**Alternatives considered**:
- *A deterministic document id derived from the table*: rejected — a table has
  many orders over time, so the id would have to encode a session, which is the
  same problem one level down.
- *An `activeOrderId` pointer on the Table document*: workable client-side, but
  it adds a field two roles must be allowed to write and a migration for
  existing tables — more surface than the race is worth.

**Consequences**: opening a table costs a function call. In exchange, one table
can never hold two open orders, and the waiter id can no longer be supplied by
the caller.

---

## 2026-09-21 — A product without a recipe is not stock-tracked

**Context**: `completeOrderItem` read the recipe with `if (recipeSnap.exists)`
and, when there was none, marked the item ready having deducted nothing —
silently. That is both a legitimate case (bottled beer, soft drinks and coffee
have no ingredient breakdown; the seed has recipes for 10 of 20 products) and
the quietest possible way for a genuinely missing recipe to go unnoticed.

**Decision**: a missing recipe stays legitimate and deducts nothing, but is now
logged (`firebase-functions/logger`) with the product and item id. A recipe that
*exists* and references an ingredient document that does not is a hard
`failed-precondition` — it used to be skipped silently per ingredient, which is
how a stock model drifts without anyone noticing.

**Alternatives considered**:
- *Require a recipe for every product*: rejected, it would force fake
  single-ingredient recipes for bottled drinks.
- *An explicit `Product.stockTracked` flag*: the most self-documenting model, and
  worth revisiting — deferred because it touches the schema, the admin UI, the
  rules and the seed for an invariant the log already makes visible.

**Consequences**: "why is the stock unchanged?" is answerable from the function
logs. A broken recipe fails loudly instead of serving the drink for free.

---

## 2026-09-21 — `shared/` is compiled into `functions/`

**Context**: the root `CLAUDE.md` claimed schemas were shared with the Cloud
Functions, and they were not: `functions/tsconfig.json` had `rootDir: "src"` with
no way to reach `shared/`, so the `Role` enum was hand-copied into two files and
the role strings were literals in five more. Parsing documents with the `shared/`
Zod schemas — the fix for the `as` casts in `completeOrderItem` — was impossible
until this changed.

**Decision**: `rootDir` moves up to `".."` and `../shared` joins the include, so
the emit is `lib/functions/src/**` next to `lib/shared/**` (hence `main:
lib/functions/src/index.js`). A single file, `functions/src/shared.ts`, re-exports
`../../shared`; every other file imports from it. `src/lib/currency.ts` moved to
`shared/lib/currency.ts` for the same reason — the server has to recompute the
payable amount, and it must use the same function the client showed the guest.

**Alternatives considered**:
- *An `@shared/*` path alias in `functions/tsconfig.json`*: rejected — `tsc` does
  not rewrite the emitted CommonJS `require()` paths, so it type-checks and then
  fails at runtime. This is the trap worth knowing about.
- *An npm workspace package for `shared/`*: cleaner in a larger repo, but adds a
  publish/link step to every deploy for two directories.

**Consequences**: one relative path exists in the codebase (`src/shared.ts`), and
it is the only thing to fix if the output layout moves. The functions bundle
carries the compiled `shared/` code, so a deploy must run the build first (it
does — `firebase.json` has the predeploy hook).

---

## 2026-09-21 — User mutations: take authority first, grant it last

**Context**: all five user callables wrote three systems — the Auth profile, the
role claim, and the `/users` document — with `Promise.all` and no compensation. A
partial failure in `createUser` left an Auth account that could sign in with no
role and no presence in the admin list, so nobody could even delete it. In
`updateUser` it left the claim and the document disagreeing about someone's
role: `firestore.rules` reads the claim, the UI reads the document.

**Decision**: the writes are sequenced so that a partial failure always leaves
the user with *less* access than intended, never more. `deleteUser` and
`deactivateUser` remove the Auth account or disable it first; `reactivateUser`
enables the account last; `updateUser` writes the claim before the document and
restores the previous claim if the document write fails; `createUser` deletes the
account it could not finish setting up. The `/users` writes use `set(…, {merge:
true})` so a missing document is repaired rather than failing with an opaque
`internal`.

Two guards were added at the same time (`functions/src/users/guards.ts`): an
admin cannot change their own role (they could previously demote themselves to
waiter), and no operation may remove the venue's **last active admin** — there is
no client path to grant the role back, so that would lock the place out of user
management permanently.

**Alternatives considered**:
- *A single distributed transaction across Auth and Firestore*: not available;
  Auth is not transactional with Firestore. Compensation is the only option.
- *A reconciliation job that fixes claim/document drift later*: rejected, more
  machinery than ordering the writes correctly.

**Consequences**: user mutations are a few milliseconds slower (sequential rather
than parallel) and can leave a cosmetic orphan — a `/users` row for a deleted
account — which is visible and fixable, unlike the invisible orphan they left
before. The last-admin guard costs one query on the operations that take the
admin role away.

---

### 2026-09-21 — Theme preference is per device (localStorage), applied before first paint

**Context**: the app shipped light-only. A bar at night is dim, and a bright
white tablet on the counter is glaring; the admin also wanted a way to make the
UI feel more like "their" venue. The `.dark` token set already existed but had
no switch.

**Decision**: light / dark / system mode plus four accent palettes (wine, olive,
night blue, amber). The choice is stored in `localStorage` under
`rendelio-theme` and parsed with Zod (`src/lib/theme.ts`) — malformed values
fall back field-by-field to `system` + `wine`. A tiny inline script in
`index.html` applies the `.dark` class and `data-accent` before React mounts;
`ThemeProvider` takes over afterwards and follows OS changes in `system` mode.
Accents are pure CSS-variable overrides keyed on `[data-accent]`, so every
shadcn component and status color follows without code changes.

**Alternatives considered**:
- *Per user in Firestore (`/users/{uid}`)*: rejected — a device is shared by
  several staff and its lighting does not change with who is logged in; it
  would also need schema, converter and rules changes for a cosmetic setting.
- *Venue-wide in `/settings/general`*: rejected for the same reason — the bar
  tablet and the office laptop want different modes.
- *A theming library (`next-themes` etc.)*: rejected per the "no new
  libraries" rule; the logic is ~60 lines and unit-tested.

**Consequences**: the preference does not follow a user between devices, and
the key/defaults are duplicated in `index.html` (commented, mirrors
`theme.ts`). Every color in feature code must now come from a theme token —
raw Tailwind palette classes (`green-500`, `amber-50`) would break in dark
mode — see `docs/UI_DESIGN.md`.

---

### 2026-11-29 — A reversal asks whether the drink was lost

**Context**: `reverseOrderItem` always gave the stock back. That is right when
"Kész" was pressed by mistake and nothing was poured, and wrong when the drink
was made and then spilled: a remake gave back the first portion and deducted
again, so the ledger showed one portion where two were used. The real loss
only reached the ledger if an admin later remembered to log it as waste.

**Decision**: the callable takes a required `stock: 'restock' | 'waste'`, and
the bartender picks it in the confirm dialog ("Sztornó" / "Selejt"; restock is
the default). With `waste`, each `reversal` row is paired with a `waste` row of
the same size in the same transaction: `currentAmount` does not move, and the
ledger stops calling the lost portion a sale. The net-owed computation skips
`waste` rows — otherwise a spilled-then-remade item, reversed again, would give
back the spilled portion too. The card's old "Sztornó" button became "Törlés"
so the word is not used for two things.

**Alternatives considered**:
- *Write no rows for waste, only flip the status*: rejected — the ledger would
  keep a `sale` for an item that is never billed, and the next reversal of a
  remake would give back two portions.
- *Let the bartender call `adjustStock`*: rejected — it would widen a stock
  write the rules keep admin-only, and the waste would not be linked to the item.
- *A third "Selejt" button on the card*: rejected — it cannot express
  "spilled, make it again", which is the common case.

**Consequences**: the bartender now records waste at the moment it happens; the
admin's `adjustStock` waste remains for losses not tied to an order item. A
waste pair has two rows with the same server timestamp, so their order in the
history dialog is not guaranteed; each row's `balanceAfter` still reads
correctly in sequence (reversal, then waste).

---

## Template

### YYYY-MM-DD — Short decision title
**Context**: what problem are we solving, what was the trigger.
**Decision**: what we chose.
**Alternatives considered**: what we rejected and why.
**Consequences**: tradeoffs we're accepting.
