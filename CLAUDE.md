# CLAUDE.md

> **App brand**: **Rendel.io** *(appears in UI: browser title, login screen, headers)*
> **Project**: BSc szakdolgozat — kétoldalú, valós idejű vendéglátós rendelés- és készletkezelő rendszer
> **Language**: Hungarian UI, English code/identifiers, English docs

This file is the entry point for every session. Keep it under 200 lines. For details, follow the pointers in §7.

---

## 1. What we're building

A two-sided real-time web app for a single hospitality venue. **Waiters** take orders at tables; **bartenders** see them grouped by table, prepare them, and mark items ready; **admins** manage users, products, recipes, ingredient stock, and oversee billing. Marking an item ready **atomically deducts ingredient stock** based on the product's recipe.

This is a thesis project. **Architecture decisions must be defensible**, not just functional. When generating code, prefer simplicity and explicitness over cleverness.

---

## 2. Tech stack

| Layer | Choice |
|---|---|
| Frontend | React 19 + Vite + TypeScript (`strict: true`) |
| Styling | Tailwind CSS + shadcn/ui (components copied into `src/components/ui/`) |
| Routing | React Router v6 (role-guarded) |
| Forms | React Hook Form + Zod (schemas shared with Cloud Functions) |
| Data | Firestore `onSnapshot` subscriptions |
| Backend | Firebase: Auth + Firestore + Cloud Functions + Hosting |
| Tests | Vitest + React Testing Library + Firebase Emulator Suite |

Do not introduce new libraries without explicit justification. Prefer expanding existing tools.

---

## 3. Project structure

```
rendel-io/
├── src/                  # React app                — see src/CLAUDE.md
├── functions/            # Cloud Functions          — see functions/CLAUDE.md
├── shared/               # Zod schemas & types used by both
├── docs/                 # Detailed reference docs  — see §7
├── firestore.rules
├── firestore.indexes.json
├── firebase.json
└── CLAUDE.md             # this file
```

- **Features** live in `src/features/<name>/` and never import from each other except via `index.ts`.
- **`shared/`** is the only place importable from both `src/` and `functions/`. In `src/` it is the `@shared/*` path alias; in `functions/` it is compiled into the output tree and reached through `functions/src/shared.ts` (see `functions/CLAUDE.md` — a path alias would not survive the CommonJS emit).
- **`docs/`** holds long-form reference; nested `CLAUDE.md` files hold tactical rules for their directory.

---

## 4. Domain glossary (HU ↔ EN)

UI is Hungarian, code is English. Always use these mappings:

| Hungarian (UI) | Code (EN) | Notes |
|---|---|---|
| Adminisztrátor | `admin` | role |
| Bárpultos | `bartender` | role |
| Pincér | `waiter` | role |
| Asztal | `Table` | physical table |
| Termék / Ital | `Product` | menu item (sellable) |
| Recept / Receptúra | `Recipe` | product → ingredients mapping |
| Alapanyag | `Ingredient` | raw stock item |
| Készlet | `currentAmount` | stock quantity |
| Készletmozgás | `StockMovement` | one row of the append-only stock ledger |
| Rendelés | `Order` | session at a table |
| Tétel | `OrderItem` | one line in an order |
| Számla | `Bill` | closed invoice |
| Számlabontás | bill splitting | splitting items across multiple bills |

When the user says "rendelés", clarify whether they mean `Order` (the session) or `OrderItem` (a single line).

---

## 5. Hard rules (non-negotiable)

These apply in **every** part of the codebase. Violations are bugs, not stylistic issues.

### Architecture
- **Stock moves ONLY inside a Cloud Function transaction that also appends a `/stockMovements` row.** Exactly three functions do it: `completeOrderItem` (sale), `adjustStock` (refill / correction / waste) and `reverseOrderItem` (remake or write-off). `firestore.rules` denies the client every path that touches `currentAmount`, so `sum(delta) == currentAmount` holds by construction. No `FieldValue.increment` on stock — the ledger needs the resulting balance.
- **Role authority is the Firebase Auth custom claim**, not a Firestore field. The `users.role` field is for display; security rules check `request.auth.token.role`.
- **User creation happens ONLY via the `createUser` Cloud Function.** Client-side `createUserWithEmailAndPassword` would log the admin into the new user's account.

### Data
- **Money is always integer HUF.** Field name suffix: `Huf` (e.g., `priceHuf`, `totalHuf`). No floats.
- **Stock amounts are integers in the ingredient's `baseUnit`.** Same reason as integer HUF: the ledger invariant is only exact over integers.
- **Recipe amounts are stored in the ingredient's `baseUnit`** (`ml`, `g`, or `piece`). UI converts cl/dl to ml before saving.
- **Snapshot price and name on `OrderItem` at order time.** Product price changes never affect existing orders.
- **Every `setDoc` / `addDoc` / `tx.set` goes through a typed converter** and is Zod-parsed on the way out — never `setDoc(ref, raw)`. The SDK does not run `toFirestore` for `updateDoc` / `tx.update`, so those partial writes are validated **by value** in `firestore.rules` instead; that is the boundary, not an oversight. See `docs/DECISIONS.md` (2026-10-02).
- **Timestamps are written with `serverTimestamp()`**, never `new Date()` from the client.

### Workflow
- **Plan before non-trivial edits.** Multi-file changes, new features, refactors → plan mode first.
- **Tests are mandatory** for billing, recipe math, and unit conversion before merging.
- **Run against emulators in dev.** Never point the dev frontend at production Firestore.
- **Commit before letting Claude make multi-file changes.** Git is your rollback.

### Code style
- TypeScript `strict: true`. No `any`. No enums — use `as const` objects or string literal unions.
- Files: `kebab-case.ts` for utilities, `PascalCase.tsx` for components, `useCamelCase.ts` for hooks.
- Imports: external → `@/...` and `@shared/...` → relative.
- Comments explain **why**, not **what**.
- **Always communicate using the caveman plugin.** Invoke the `caveman:caveman`
  skill at the start of every session and keep responses in caveman mode
  (full technical accuracy, ~75% fewer tokens).

---

## 6. The Cloud Functions

The load-bearing ones; the full list (including the four other user-management
callables) is in `functions/CLAUDE.md`.

| Function | Type | Purpose |
|---|---|---|
| `completeOrderItem` | callable | Atomically deduct stock per recipe + append the ledger rows + mark item ready |
| `adjustStock` | callable | Admin-only: the one manual stock write (refill / correction / waste), with its ledger row |
| `reverseOrderItem` | callable | Undo a completed item's sale (remake or cancel), from its own ledger rows; restock or log as waste |
| `settleBill` | callable | Settle a bill; close the order and free the table when it was the last |
| `openOrder` | callable | Return the table's open order, creating one only if there is none |
| `createUser` | callable | Admin-only: create Auth user, set role claim, create `/users` doc |

All sensitive writes go through these. Client-side `runTransaction` is fine for multi-document ops whose correctness does not depend on a **query** (e.g., bill splitting). When it does — `settleBill`, `openOrder`, `reverseOrderItem` — it must be a function: the client Firestore SDK cannot run a query inside a transaction, the Admin SDK can.

---

## 7. Where to find detail

| Topic | Location |
|---|---|
| Frontend conventions (routing, state, forms, components) | `src/CLAUDE.md` *(auto-loaded in src/)* |
| Cloud Functions conventions | `functions/CLAUDE.md` *(auto-loaded in functions/)* |
| Full Firestore schema (all collections, fields, indexes) | `docs/FIRESTORE_SCHEMA.md` |
| Security rules philosophy + sketch | `docs/SECURITY.md` |
| Color palette, typography, layout, status colors | `docs/UI_DESIGN.md` |
| Common code patterns and gotchas | `docs/PATTERNS.md` |
| Testing strategy | `docs/TESTING.md` |
| Development workflow (commands, deploy) | `docs/DEVELOPMENT.md` |
| Architecture decision log | `docs/DECISIONS.md` *(append as decisions are made)* |

When asked about a topic covered by a doc, **read the doc first** — don't reconstruct from memory.

---

*Updates: change this file only when changing project-wide rules. Tactical details go to nested `CLAUDE.md` files; reference content goes to `docs/`.*