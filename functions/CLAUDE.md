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
| `completeOrderItem` | callable | `src/orders/completeOrderItem.ts` | Atomic: deduct stock per recipe + mark item ready |
| `onIngredientUpdate` | Firestore trigger | `src/ingredients/onIngredientUpdate.ts` | Set `lowStockFlag` when crossing `lowStockThreshold` |

The three in the root `CLAUDE.md` are the architecturally load-bearing ones; the
four user-management callables exist because *every* Auth-account mutation needs
the Admin SDK, for the same reason `createUser` does.

All exports go through `src/index.ts`.

## Critical rules

- **Admin SDK bypasses Firestore security rules.** Use it only for operations that are intentionally denied to clients (stock decrements, user creation, role claims). Never use Admin SDK to skip validation — validate with Zod first.
- **Validate all callable input with Zod** using schemas from `@shared/types/`. Throw `functions.https.HttpsError('invalid-argument', ...)` on failure.
- **Role checks come from the claim**, not Firestore: `context.auth?.token.role`. Throw `unauthenticated` / `permission-denied` accordingly.
- **Stock deduction is the only place `currentAmount` is decremented.** Happens inside a Firestore transaction inside `completeOrderItem`.
- **Timestamps**: `admin.firestore.FieldValue.serverTimestamp()` — never `new Date()`.
- **Money**: always integer HUF. No floats.

## Error handling pattern

```ts
import * as functions from 'firebase-functions'

if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Login required')
if (context.auth.token.role !== 'admin') throw new functions.https.HttpsError('permission-denied', 'Admin only')
```

## File & naming conventions

- Files: `camelCase.ts` for utilities, `PascalCase.ts` for... no — keep `camelCase.ts` everywhere in functions (not components).
- Feature dirs mirror the Firestore collections they touch: `src/users/`, `src/orders/`, `src/ingredients/`.
- No `any`. TypeScript `strict: true` (see `tsconfig.json`).

## Build commands

```bash
npm run build        # tsc — one-shot compile to lib/
npm run build:watch  # tsc -w — auto-rebuild on save
```

The root `npm run emulators` picks up the compiled `lib/` automatically.
`@shared/` ↔ functions wiring is finalized in M3/M4 when real shared Zod schemas exist.
