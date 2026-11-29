# functions/CLAUDE.md — Cloud Functions conventions

> Auto-loaded when working in `functions/`. Use alongside the root `CLAUDE.md`.

## The functions

| Function | Type | File | Purpose |
|---|---|---|---|
| `createUser` | callable | `src/users/createUser.ts` | Admin-only: create Auth user, set role claim, write `/users` doc |
| `updateUser` | callable | `src/users/updateUser.ts` | Admin-only: change display name / email / role (re-sets the claim) |
| `deactivateUser` | callable | `src/users/deactivateUser.ts` | Admin-only: disable the Auth account, `active: false` |
| `reactivateUser` | callable | `src/users/reactivateUser.ts` | Admin-only: re-enable the Auth account, `active: true` |
| `deleteUser` | callable | `src/users/deleteUser.ts` | Admin-only: delete the Auth account and the `/users` doc |
| `openOrder` | callable | `src/orders/openOrder.ts` | Return the table's open order, creating one only if there is none |
| `completeOrderItem` | callable | `src/orders/completeOrderItem.ts` | Atomic: deduct stock per recipe + mark item ready |
| `settleBill` | callable | `src/billing/settleBill.ts` | Settle a bill; close the order and free the table when it was the last |
| `reverseOrderItem` | callable | `src/orders/reverseOrderItem.ts` | Undo a completed item's sale (remake or cancel), read from its own ledger rows; restock it, or log it as waste |
| `adjustStock` | callable | `src/ingredients/adjustStock.ts` | Admin-only: the one manual stock write — refill / correction / waste, with its ledger row |

The three in the root `CLAUDE.md` are the architecturally load-bearing ones; the
four user-management callables exist because *every* Auth-account mutation needs
the Admin SDK, for the same reason `createUser` does.

`openOrder`, `settleBill` and `reverseOrderItem` exist for a different reason:
**the client Firestore SDK cannot run a query inside a transaction, and the
Admin SDK can.** All three decisions — "does this table already have an open
order?", "is every other bill of this order paid?" and "what exactly did this
item take from stock?" — are queries whose answer must be read inside the
transaction that acts on it. See `docs/DECISIONS.md` (2026-09-21, 2026-09-29).

All exports go through `src/index.ts`.

## Critical rules

- **Admin SDK bypasses Firestore security rules.** Use it only for operations that are intentionally denied to clients (stock decrements, user creation, role claims). Never use Admin SDK to skip validation — validate with Zod first.
- **Validate all callable input with Zod** using schemas from `./shared`. Throw `HttpsError('invalid-argument', ...)` on failure.
- **Parse documents you read, don't cast them.** Everything in Firestore is untrusted input — a waiter writes order items, an admin writes ingredients. Use the `shared/` schema (`OrderItemSchema`, `RecipeSchema`, …) on `{ id: snap.id, ...snap.data() }`, the same shape the client converters use. An `as` cast let a missing `currentAmount` through as `undefined < needed === false` and land as `increment(NaN)`.
- **Never return a Zod error to the client.** Its issue list names fields and leaks the schema; log it and throw a plain Hungarian `HttpsError`.
- **Role checks come from the claim**, not Firestore: use `requireRole(request, [...])` from `src/auth.ts`. Throw `unauthenticated` / `permission-denied` accordingly.
- **Take authority first, grant it last.** A user mutation touches three systems (Auth profile, role claim, `/users` doc) and can fail in between. Order the writes so a partial failure leaves the user with *less* access than intended, never more — and compensate (`createUser` deletes the account it could not finish; `updateUser` restores the previous claim).
- **Every `currentAmount` write happens in a transaction that also appends a `/stockMovements` row.** Exactly three functions do it: `completeOrderItem`, `adjustStock`, `reverseOrderItem`. One without the other breaks `sum(delta) == currentAmount`, which is the whole point of the ledger.
- **No `FieldValue.increment` on stock.** These transactions already read the ingredient, so the transform buys no concurrency and withholds the resulting balance the ledger needs. Compute `balanceAfter` and write it.
- **Timestamps**: `admin.firestore.FieldValue.serverTimestamp()` — never `new Date()`.
- **Money**: always integer HUF. No floats.

## Error handling pattern

```ts
import * as logger from 'firebase-functions/logger'
import { onCall, HttpsError } from 'firebase-functions/v2/https'
import { requireRole } from '../auth'

export const someCallable = onCall(async (request) => {
  const caller = requireRole(request, ['admin'])   // throws unauthenticated / permission-denied
  const parsed = SomeInput.safeParse(request.data)
  // Never the Zod message: its issue list names fields and leaks the schema.
  if (!parsed.success) {
    logger.warn('someCallable: invalid input', { issues: parsed.error.issues })
    throw new HttpsError('invalid-argument', 'Érvénytelen adat')
  }
  // ...
})
```

## File & naming conventions

- Files: `camelCase.ts` everywhere in functions (not components).
- Feature dirs mirror the Firestore collections they touch: `src/users/`, `src/orders/`, `src/billing/`, `src/ingredients/`.
- No `any`. TypeScript `strict: true` (see `tsconfig.json`).

## Build commands

```bash
npm run build        # tsc — one-shot compile to lib/
npm run build:watch  # tsc -w — auto-rebuild on save
```

The root `npm run emulators` picks up the compiled `lib/` automatically.

## `shared/` wiring

`tsconfig.json` sets `rootDir: ".."` and includes `../shared`, so the emit is
`lib/functions/src/**` alongside `lib/shared/**` (hence `main:
lib/functions/src/index.js`). Import schemas and shared helpers from
`./shared` — `src/shared.ts` is the only file that reaches outside the
directory. **No `@shared/*` path alias here**: `tsc` does not rewrite the
emitted commonjs `require()` paths, so an alias would compile and then fail at
runtime.
