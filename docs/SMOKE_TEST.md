# Smoke Test — the full flow, end to end

**What this is.** The M13 acceptance run: one pass through
`admin → pincér → bárpultos → számlázás` on the live project, from a phone. It is a
test and not a tour, so every step names the **write path it exercises** — a
client-side Firestore write **[FS]** or a named callable **[CF]**. When a step fails,
that column says whether to look at `firestore.rules`, at a Cloud Function, or at the
deployed bundle.

Run it twice: once on the emulator as a rehearsal, once on production. The emulator
pass is where the checklist gets debugged; the production pass is the one that counts.

---

## Why the production pass is one-way

`firestore.rules` denies, by design:

| Path | Rule | Line |
|---|---|---|
| `orders/{id}` delete | `if false` | `firestore.rules:118` |
| `orders/{id}/items/{id}` delete | `if false` | `firestore.rules:206` |
| `stockMovements/{id}` create / update / delete | `if false` — append-only, forever | `firestore.rules:91-93` |
| `bills/{id}` update | `if false` — only via `settleBill` | `firestore.rules:246` |
| `bills/{id}` delete | only while `paid == false` | `firestore.rules:247` |

A production run therefore leaves permanent rows: the order, its items, the bills, and
one `stockMovements` row per ingredient per completed item. **That is the M21 invariant
working**, not a gap to route around — `sum(delta) == currentAmount` only holds because
nothing can erase a movement.

Two consequences:

1. Rehearse on the emulator. A mistake there costs an `emulators:start` restart.
2. Design the production pass so its residue is *wanted*. Order real-looking items and
   pay the bills, and the leftovers become defense-day demo history — a revenue chart
   with data in it and a stock ledger with a plausible story.

---

## Preconditions

### The gate

All three green, in this order (`docs/DEVELOPMENT.md`, `docs/TESTING.md`):

```bash
npm run lint          # 0 warnings
npm run build         # tsc -b && vite build
npm run test:all      # 257 unit + 91 rules + 88 integration
```

### Accounts

Three, seeded by `scripts/seed.ts:15-19` (credentials there):

| Role | Email | Lands on |
|---|---|---|
| `admin` | `admin@rendel.io` | `/admin/dashboard` |
| `bartender` | `barpultos@rendel.io` | `/bar/kanban` |
| `waiter` | `pincer@rendel.io` | `/pincer/tables` |

### Three sessions at once

The whole point of the flow is real-time propagation: the bartender must see the
waiter's item appear without a reload, and the waiter must see it turn green. One
browser cannot hold three Firebase Auth sessions on one origin, so use three browser
profiles, or one normal window plus two private windows, or phone + laptop. **Set this
up before starting** — discovering it at step B4 means restarting the run.

Note that `RequireRole` accepts exactly **one** role per guard (`App.tsx:17-27`), so the
admin account cannot visit `/bar` or `/pincer`; it reaches those surfaces through its own
mirrored routes (`/admin/bar`, `/admin/tables/...`). This matters when choosing which
window does what.

### Which project the browser is talking to

There is **no runtime toggle**. `src/lib/firebase/init.ts:19-23` attaches emulator hosts
when `import.meta.env.DEV` is true, so:

- `npm run dev` → **always** the emulators. Cannot reach production.
- `npm run build && npm run preview`, or a deployed bundle → **always** live `rendel-io`.

### Live URL

`firebase.json` sets no `site` key, so hosting serves the project default:
**`https://rendel-io.web.app`** (also `rendel-io.firebaseapp.com`). This string appears
nowhere else in the repo — it is written down here on purpose.

### Production data

M13 seeded production, but confirm before starting, because two steps depend on it:

- `/admin/products` — at least one **cocktail with a recipe** (the "Recept" badge).
  Without a recipe, `completeOrderItem` writes zero ledger rows by design and step C3
  proves nothing.
- `/admin/ingredients` — stock above zero on that cocktail's ingredients, and one
  ingredient close to its threshold for the `INSUFFICIENT_STOCK` case.
- `/admin/settings` — a non-empty **Euró árfolyam**, or the Euró payment button stays
  disabled with the title "Nincs beállított euró árfolyam" and step E6 is unrunnable.

> **Do not run `npm run seed:prod`.** `scripts/seed.ts:7` is
> `initializeApp({ projectId: 'rendel-io' })` with no credential and no emulator-host
> check — emulator targeting comes **only** from the env vars in the `seed` npm script
> (`package.json:10`). `seed:prod` has none, so the Admin SDK falls back to Application
> Default Credentials and writes to the real project. It is idempotent on the three
> users (`skip (exists)`) but every other write is a `.set()` on a fixed document id, so
> it **overwrites** tables, products, recipes, ingredients and appends a fresh opening
> ledger. The file's own header comment still claims it requires emulators; it does not.
> Treat it as destructive.

### Bundle freshness

The production pass must run against `HEAD`:

```bash
npx firebase functions:list --project rendel-io   # 10 callables, no onIngredientUpdate
ls -la .firebase/hosting.ZGlzdA.cache             # mtime newer than the newest src/ commit
```

---

## Emulator rehearsal

```bash
npm run emulators     # terminal 1 — imports ./emulator-data, exports on exit
npm run seed          # terminal 2 — only if you did not import
npm run dev           # terminal 3
```

Walk the checklist below against `localhost`. Fix the checklist as you go: a wrong
Hungarian label, a missing precondition, a step that cannot happen in the order
written. The rehearsal's output is a corrected doc, not a pass/fail.

Two things the seed does that look like bugs and are not:

- **Mai foglalások is empty.** The only seeded reservation is hardcoded to
  `2026-05-29T19:00` (`scripts/seed.ts:65`), so the dashboard's today-card has nothing
  to show on any other day.
- **`ing-gin` opens at 140 ml against a 100 ml threshold** (`scripts/seed.ts:169-185`).
  That is the deliberate low-stock demo case — and the fastest route to
  `INSUFFICIENT_STOCK` in step G1.

---

## Deploy, then the production pass

```bash
npm run build && npx firebase deploy --only hosting --project rendel-io
```

Hosting only — functions and rules are current. If that ever stops being true, the order
is **functions → hosting → rules**: deploying rules first leaves the old running bundle
calling paths the new rules deny, which is how `refillIngredient` hit `permission-denied`
during the M21 deploy.

Then walk the checklist on `https://rendel-io.web.app`, on the phone.

---

## A — Admin: the surfaces that feed the flow

Signed in as `admin@rendel.io`.

| # | Action | Expected | Write path |
|---|---|---|---|
| A1 | Sign in | Lands on `/admin/dashboard`; sidebar shows Áttekintés, Asztalok, Bár, Felhasználók, Termékek, Alapanyagok, Számlák, Beállítások | `signInWithEmailAndPassword` |
| A2 | Read the dashboard | 5 stat cards render with numbers, not skeletons; no `ErrorState`. Ticks every 30 s | read-only (`useDashboardLive`) |
| A3 | **Termékek** → "+ Új termék", save a product | Appears in the list immediately | **[FS]** `saveProduct` → `setDoc(products/{id})` |
| A4 | On that product → **Recept**, add an ingredient with a quantity, Mentés | "Recept" badge appears on the row | **[FS]** `saveRecipe` → `setDoc(recipes/{productId})` |
| A5 | **Alapanyagok** → type a quantity in a row, **Feltölt** | Toast names the new balance; the row's stock rises; button shows a pending state and the typed value survives a failure | **[CF] `adjustStock`** (`reason: 'refill'`) |
| A6 | Same row → **Korrekció**, pick *Selejt*, quantity + Megjegyzés | Stock falls by that amount | **[CF] `adjustStock`** (`reason: 'waste'`) |
| A7 | Same row → **Előzmény** | Ledger lists the A5 and A6 rows, newest first, with sign, reason, balance, actor, note | read-only (`useStockMovements`, `limit(50)`) |
| A8 | **Felhasználók** → "Felhasználó létrehozása" | New user appears; no admin session loss | **[CF] `createUser`** |
| A9 | That user → **Szerkesztés**, change the role, Mentés | Role updates; that user's session is revoked | **[CF] `updateUser`** |
| A10 | That user → **Deaktiválás** | Row greys out; signing in as them gives "Ez a fiók le van tiltva" | **[CF] `deactivateUser`** |
| A11 | **Beállítások** → Euró árfolyam, Mentés | Toast confirms. **This is the M22 path** — `saveEurRate` now goes through `settingsConverter` instead of a raw `setDoc`, so a converter regression surfaces here first | **[FS]** `saveEurRate` → `setDoc(settings/general, …, {merge:true})` |
| A12 | **Asztalok** → Szerkesztés, drag a table, Szerkesztés kész | Position persists across reload | **[FS]** `updateTableLayout` |

---

## B — Pincér: taking the order

Signed in as `pincer@rendel.io`, in a second window. Keep A's window open.

| # | Action | Expected | Write path |
|---|---|---|---|
| B1 | Sign in | Lands on `/pincer/tables`; floor plan renders, tables colour-coded Szabad / Foglalt | read-only |
| B2 | Tap a **free** table → **Új rendelés** | Navigates to `/pincer/tables/{id}/order/{orderId}`. Calling it twice must return the **same** order, not a second one | **[CF] `openOrder`** |
| B3 | Tap a product tile | Line appears in the cart with the snapshotted name and price; the table turns Foglalt | **[FS]** `addOrderItem` → `runTransaction` (`tx.set` item + `tx.update` table) |
| B4 | Watch the bartender window | The item appears in **Új** without a reload | — (propagation check) |
| B5 | Cart **+** then **−** | Quantity follows; only allowed while status is `new` | **[FS]** `updateOrderItemQuantity` |
| B6 | Add a second product, 3 units | Needed for the partial split in E4 | as B3 / B5 |
| B7 | Change the product's price in the admin window, reload the order | The cart keeps the **old** price — the snapshot holds | read-only (proves B3) |
| B8 | **← Vissza az asztalokhoz** | Returns to the floor plan; the table stays Foglalt because the order has items | — |

---

## C — Bárpultos: the Kanban and the stock deduction

Signed in as `barpultos@rendel.io`, third window.

| # | Action | Expected | Write path |
|---|---|---|---|
| C1 | Sign in | Lands on `/bar/kanban`; three columns Új / Folyamatban / Kész, items grouped by table, oldest first | read-only (`useBarItems`) |
| C2 | **Folyamatban →** on B's item | Card moves; the waiter window shows "Készítés alatt" | **[FS]** `moveItemToInProgress` |
| C3 | **← Vissza az újakhoz** | Card returns to Új | **[FS]** `moveItemToNew` |
| C4 | Move it forward again, then **✓ Kész** | Card lands in Kész; **the recipe's ingredients drop in the admin Alapanyagok window**; one `stockMovements` row per ingredient | **[CF] `completeOrderItem`** |
| C5 | Watch the waiter window | The line turns green / "Elkészült — kihozásra vár" with a pulsing badge | — (propagation check) |
| C6 | Complete the second product too | Both lines ready | **[CF] `completeOrderItem`** |
| C7 | **Alaprajz** tab | Read-only floor plan; the nav item carries a live ready-count badge; tables are **not** clickable here | read-only |

---

## D — Pincér: serving

| # | Action | Expected | Write path |
|---|---|---|---|
| D1 | Open the order, **Kihozva** on a ready line | Line moves to the "Kihozva" section | **[FS]** `serveOrderItem` |
| D2 | Serve the rest | **Számla kérése** appears — it is shown only when at least one item is served | as D1 |

---

## E — Számlázás

From the waiter window: **Számla kérése** on the order, or **🧾 Számla kiállítása** from
the table menu. Only `served` items are billable.

| # | Action | Expected | Write path |
|---|---|---|---|
| E1 | Read the header | "Kiszolgált tételek összege" matches the served lines | read-only |
| E2 | Tap line names / use **Összes** | Running total tracks the selection | local state |
| E3 | **Új számla — {total}** | "1. számla" card appears with that total | **[FS]** `createBill` → `runTransaction` |
| E4 | On the 3-unit line, step the quantity to **2**, create a bill | The line's doc **splits**: 2 units on the bill, 1 unit back in the selectable list | **[FS]** `createBill` (shrink original + `tx.set` new doc) |
| E5 | On an unpaid bill → **Feloldás** → **Igen, feloldás** | Its items return to the selectable list; the bill disappears; the split line re-merges on display | **[FS]** `releaseBill` → `runTransaction` + `deleteField()` |
| E6 | Recreate the bills. On one, pick a tip (10% / 15% / 20% / **Egyéni Ft**) | The payable amount rises by the tip | local state |
| E7 | Switch currency to **Euró** | Enabled only with a valid rate; shows the converted amount. Without a rate the button is disabled, titled "Nincs beállított euró árfolyam" | read-only (`settings/general`) |
| E8 | **Fizetve — {amount}** on the euro bill | Bill flips to paid; `Bill` records currency, rate and paid amount | **[CF] `settleBill`** |
| E9 | Pay every remaining bill in Forint | On the last one: toast "Minden számla fizetve — az asztal felszabadult", the dialog closes, the table goes **Szabad** | **[CF] `settleBill`** (closes order + frees table server-side) |
| E10 | Reload the floor plan | Table is still Szabad — the close was committed, not optimistic | read-only |

---

## F — Admin: verification

| # | Action | Expected | Write path |
|---|---|---|---|
| F1 | **Számlák** | This run's bills appear; the euro one carries an **EUR** badge | read-only |
| F2 | Toggle Nap / Hét / Hónap and Mind / Fizetett / Nyitott | Totals change coherently; revenue is booked by **`paidAt`**, so a bill opened yesterday and paid today counts today | read-only (`aggregateBillsByPeriod`) |
| F3 | **Áttekintés** | Napi bevétel includes this run; Nyitott számlák is back to its prior count; Foglalt asztalok dropped | read-only |
| F4 | Top termékek ma | The products from this run appear with counts and revenue | read-only |

---

## G — The negative cases

These are the defensible ones. Each is one line, and each should **fail safely**.

| # | Action | Expected |
|---|---|---|
| G1 | Order enough of a cocktail to exceed an ingredient's stock, then **✓ Kész** | Toast "Nincs elég alapanyag: {ingredient names}. Kérj feltöltést az admintól." — **the ingredient is named**. Stock unchanged, **zero** ledger rows written (atomicity) |
| G2 | Cart **−** on a line at quantity 1 | `ConfirmDialog` "Tétel lemondása" first; **nothing is written** until confirmed. Cancelled lines stay out of the cart and out of the total |
| G3 | In the Kész column → **Újrakészítés** (behind a confirm) | Stock is given **back** from the ledger, not recomputed from the recipe; card returns to Új |
| G4 | In the Kész column → **Sztornó** (behind a confirm) | Stock returned; the item is never billable |
| G5 | As the waiter, navigate to `/admin/users` | `/forbidden`. Same for the admin at `/bar` — each guard accepts exactly one role |
| G6 | Visit `/this-does-not-exist` | The **404 page**, not a silent redirect to the role home |
| G7 | As the waiter, **Asztal felszabadítása** on a table with an unpaid bill | Refused: "Az asztalon fizetetlen számla van…" |
| G8 | Force a render error (or trust `ErrorBoundary.test.tsx`) | The error boundary's fallback, not a white screen |

---

## H — Invariant check, last

The one assertion that justifies M21. In **Alapanyagok**, open an ingredient this run
consumed and press **Előzmény**:

- The newest row's `balanceAfter` equals the ingredient's displayed stock.
- Each row's `balanceAfter` equals the row below it plus its own `delta`.
- This run's completed items appear as **Eladás** rows with negative deltas.
- G3/G4's reversal appears as a **Visszavezetés** row with the matching positive delta.
- A5/A6 appear as **Feltöltés** and **Selejt**.

`useStockMovements` caps at `limit(50)`, so a long-lived ingredient shows the recent
tail; the dialog's footnote says where the ledger begins.

---

## Triage

A failing step is one of four things. Check in this order:

1. **Stale bundle** — the UI does something the current `src/` does not. Rebuild,
   redeploy hosting, re-check.
2. **Rules** — console shows `permission-denied`. Reproduce in
   `test/rules/firestore.rules.test.ts` **first**, fix, `npm run test:rules`, then deploy
   rules.
3. **Callable** — console shows `functions/internal` or a named domain code
   (`INSUFFICIENT_STOCK`, `BILL_TOTAL_MISMATCH`, `NOT_REVERSIBLE`, `UNPAID_BILLS`).
   Reproduce in `test/integration/`, fix, `npm run test:integration`, then deploy
   functions.
4. **The checklist is wrong** — the app is right and the step describes something that
   was never built. Fix this doc.

Never hot-fix production. A fix with no failing test in front of it is how the next
regression gets in.
