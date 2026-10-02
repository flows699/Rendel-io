# Testing Strategy

**Goal**: cover the parts where bugs are expensive or invisible. Not every line; just the high-leverage ones.

## Stack

- **Vitest** — test runner (Vite-native, fast).
- **React Testing Library** — component tests.
- **`@firebase/rules-unit-testing`** — security rules tests.
- **Firebase Emulator Suite** — integration tests for Cloud Functions and rules.

## What to test

### Required: pure logic
- `lib/units.ts` — every conversion path (cl→ml, dl→ml, edge cases).
- `lib/format.ts` — money/date formatting, especially Hungarian locale edge cases.
- `features/billing/` — bill splitting, total calculation, partial payment.
- `features/recipes/` — recipe → ingredient consumption calculation.

### Required: Cloud Functions (integration via emulator)
For each function:
- **Happy path** — output + side effects correct.
- **Auth failures** — `unauthenticated` when no token, `permission-denied` when wrong role.
- **Domain failures** — `INSUFFICIENT_STOCK`, item already complete, duplicate user email.
- **Concurrency** — two `completeOrderItem` calls racing on the same ingredient must both succeed atomically OR one fails cleanly with the right error.

### Required: Firestore rules
For every collection, assert both **allow** and **deny** for each role. A regression in rules is a security incident.

### Component tests — the three that exist
- `src/pages/pincer/OrderPage.test.tsx` — order entry: add item, change quantity,
  remove the last unit behind a confirmation, cart total.
- `src/features/bar/components/KanbanBoard.test.tsx` — Kanban: the status
  transitions, "Kész" → `completeOrderItem`, the `INSUFFICIENT_STOCK` toast,
  reverse behind a confirmation. There is **no** drag and drop in this app: the
  columns are driven by the buttons on `OrderItemCard`, and these tests follow the
  buttons.
- `src/features/billing/components/BillingDialog.test.tsx` — bill splitting:
  select units, watch the running total, create, pay with tip and in euro.

Test **user-visible behavior**, not implementation. Query by role/label, not by `testid` (unless necessary).

**How they are isolated.** These suites mock the feature hooks and the feature
`api.ts` modules — never the Firestore SDK. Two reasons: the emulator-backed paths
are already covered in `test/integration/`, and `src/lib/firebase/init.ts` builds a
real app and attaches emulator hosts **at import time** (`import.meta.env.DEV` is
true under Vitest), so any transitive import wires the test run to localhost. Each
suite therefore starts with:

```ts
vi.mock('@/lib/firebase/init', () => import('@/test-firebase'))
```

`src/test-firebase.ts` hands back a genuine but unconnected Firestore instance,
because components build real references with it (`doc(db, 'tables', id)`), and
those constructors validate their arguments. Nothing ever subscribes.

Money assertions go through `formatHuf` rather than a literal: Node's ICU renders
`4800` where a browser renders `4 800`, and the separator is not the subject.

### Not worth testing
- shadcn/ui primitives (third-party).
- Trivial wrappers around Firestore SDK calls.
- Static configuration.
- One-off scripts (seed data, migrations).

## How to run

```bash
# Unit + component tests (no emulator)
npm test

# Watch mode
npm test -- --watch

# Integration tests (against emulator)
# --project demo-rendel-io matters: the test clients are built with that id, and
# a callable is served under the project the emulator was started with — start it
# as `rendel-io` and every httpsCallable in the suite answers `not-found`.
firebase emulators:exec --project demo-rendel-io --only auth,firestore,functions "npm run test:integration"

# Rules tests
firebase emulators:exec --only firestore "npm run test:rules"

# Everything (CI)
npm run test:all
```

## Setup files

There is one, and it belongs to the jsdom config only:

- **`src/test-setup.ts`** — `@testing-library/jest-dom/vitest` plus
  `afterEach(cleanup)`. RTL does not auto-clean when it cannot detect the test
  framework's globals, and this project runs without `globals: true` because every
  suite imports from `'vitest'` explicitly.
- **`src/test-firebase.ts`** — not a setup file but the `@/lib/firebase/init`
  stand-in described above, loaded per suite through `vi.mock`.

The emulator-backed configs (`vitest.integration.config.ts`,
`vitest.rules.config.ts`) declare **no** `setupFiles`: each suite wires its own
`RulesTestEnvironment` / admin app in `beforeAll` and clears Firestore between
tests itself. A shared harness was considered and skipped — the suites differ in
which emulators and which signed-in roles they need, and the duplication is a few
lines each.

## CI

There is no CI pipeline and no pre-commit hook: this is a single-author thesis
project, and the gate is run by hand before every deploy — `npm run lint`,
`npm run build`, `npm run test:all`, in that order (`docs/DEVELOPMENT.md`). If the
project ever moves to a shared repo, those three commands are what a workflow would
run.