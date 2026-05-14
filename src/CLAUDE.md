# src/CLAUDE.md — Frontend conventions

> Auto-loaded when working in `src/`. Use alongside the root `CLAUDE.md`.

## Feature organization

```
src/features/orders/
├── components/        # React components specific to this feature
├── hooks/             # feature-specific hooks
├── api.ts             # Firestore queries & mutations for this feature
├── types.ts           # UI-only types not in shared/
└── index.ts           # public exports — the ONLY surface other features may import
```

**Features must not import from each other** except via the target feature's `index.ts`. Cross-feature shared code goes in `lib/`, `hooks/`, or `components/shared/`.

## Auth & routing

- `AuthProvider` listens to `onIdTokenChanged` and decodes the custom claim into `role`.
- `useAuth()` returns `{ user, role, loading }`.
- Routes are gated by `<RequireRole roles={[...]} />` — never use inline `{role === 'admin' && ...}` for **security**. (Inline checks are fine for UX hiding.)
- Post-login redirect by role: `admin` → `/admin`, `bartender` → `/bar`, `waiter` → `/pincer`.
- After role change, call `getIdToken(true)` to force-refresh the claim.

## Data fetching

- **Live views: `onSnapshot` only.** Use `useFirestoreCollection` / `useFirestoreDoc` from `hooks/`.
- **One-shot reads (`getDoc`/`getDocs`)**: only in form initial values or non-reactive mutation handlers.
- **Always use typed converters** from `lib/firebase/converters.ts`. Never read raw `DocumentData`.
- For cross-collection queries, use `collectionGroup` (e.g., the bartender's "all new items" view).

## Mutations

- Simple writes: `setDoc` / `updateDoc` directly in component handlers.
- Multi-doc atomic writes: `runTransaction` (NOT `writeBatch` — batches don't read).
- Sensitive operations: call the Cloud Function via `httpsCallable`. **Never** decrement stock or create users client-side.

## Forms

- React Hook Form + Zod resolver.
- **Zod schemas live in `shared/types/`** and are reused by Cloud Functions for input validation.
- Use shadcn/ui `<Form>` (not bare `<FormProvider>`) — required for the shadcn Form components to work.

## State (Zustand)

- **UI state only**: open modals, selected table, draft order being built, theme preference.
- **Never mirror Firestore data into Zustand.** Subscribe to Firestore directly.

## UI essentials

- **Touch targets ≥ 44×44px** (waiters use tablets).
- Status colors come from theme tokens — see `docs/UI_DESIGN.md`.
- Numbers (prices, amounts) use `tabular-nums` Tailwind class.
- Hungarian strings in `src/i18n/hu.ts` (single file is fine; namespace if it grows).

## Checklist: adding a new feature

1. Create `features/<name>/` with `index.ts`.
2. Define Zod schema in `shared/types/<name>.ts` → `z.infer` for TS type.
3. Add Firestore converter in `lib/firebase/converters.ts`.
4. Add security rules in `firestore.rules` — see `docs/SECURITY.md`.
5. Add composite indexes in `firestore.indexes.json` if querying with multiple `where` clauses.
6. Add seed data in `scripts/seed.ts`.
7. Add tests for any non-trivial logic.