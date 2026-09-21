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

### Recommended: component tests
- Order entry flow (waiter screen): add item, remove item, change quantity.
- Kanban interactions (bartender screen): drag to status column, press "Kész".
- Bill splitting UI: select items, create split, see totals update.

Test **user-visible behavior**, not implementation. Query by role/label, not by `testid` (unless necessary).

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

## Test harness for emulator-backed tests

A reusable setup file initializes a fresh app pointing at the emulator, signs in a test user with the right claim, and clears Firestore between tests.

```ts
// test/firebase-test-utils.ts
export async function testApp(role: Role | null) {
  const app = initializeTestApp({ projectId: 'demo-rendel-io' });
  if (role) {
    await app.auth().signInWithCustomToken(makeCustomToken({ role }));
  }
  return app;
}

afterEach(async () => {
  await clearFirestoreData({ projectId: 'demo-rendel-io' });
});
```

## CI

`.github/workflows/test.yml` runs on every PR:
1. Lint + typecheck.
2. Unit + component tests.
3. Start emulators, run integration + rules tests.

PRs cannot merge if CI fails. (Set the branch protection rule once the repo is on GitHub.)