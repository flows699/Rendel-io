# Architecture Decision Log

Append-only log of significant architecture and design decisions. Each entry helps future-you (and the thesis defense) reconstruct **why** something is the way it is.

**Format**: one entry per decision, newest at the top. Keep entries short — a few sentences for context, the decision, and the alternatives rejected.

---

## Template

### YYYY-MM-DD — Short decision title
**Context**: what problem are we solving, what was the trigger.
**Decision**: what we chose.
**Alternatives considered**: what we rejected and why.
**Consequences**: tradeoffs we're accepting.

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