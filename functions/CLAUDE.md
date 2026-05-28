# functions/CLAUDE.md — Cloud Functions conventions

> Auto-loaded when working in `functions/`. Use alongside the root `CLAUDE.md`.

## The three functions

| Function | Type | File | Purpose |
|---|---|---|---|
| `createUser` | callable | `src/users/createUser.ts` | Admin-only: create Auth user, set role claim, write `/users` doc |
| `completeOrderItem` | callable | `src/orders/completeOrderItem.ts` | Atomic: deduct stock per recipe + mark item ready |
| `onIngredientUpdate` | Firestore trigger | `src/ingredients/onIngredientUpdate.ts` | Set low-stock flag when crossing `lowStockThreshold` |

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
