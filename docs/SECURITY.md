# Security Model

## Principles

1. **Default deny.** No collection is readable/writable without an explicit rule.
2. **Trust the claim, not the document.** Check `request.auth.token.role`. Never read `/users/{uid}` inside a rule (it's a billable read on every request).
3. **Sensitive writes are denied for clients.** Stock decrements, user creation, and role changes can only happen via Cloud Functions (which use Admin SDK and bypass rules).
4. **Think like an attacker.** For every rule, ask: "what's the cheapest way to bypass this?"

## Custom claims

Set by `createUser` Cloud Function. Shape:
```json
{ "role": "admin" | "bartender" | "waiter" }
```

The claim is part of the Firebase Auth ID token — it travels in every request automatically. After a role change, the client must call `getIdToken(true)` to force a token refresh.

## Rules shape

The authoritative version is `firestore.rules`; this section explains *why* it
looks the way it does. Read the file for the exact predicates.

| Path | Read | Write |
|---|---|---|
| `/users/{uid}` | own doc, or admin | **nobody** — Cloud Functions only |
| `/tables/{id}` | any signed-in | admin: everything. Waiter: `update` limited to the `status` and `reservation` keys **and** to the values `free` / `occupied`, with `reservation` writable only as `null` — checking only the keys would let a waiter forge a reservation state or book a table |
| `/products/{id}` | any signed-in | admin |
| `/recipes/{id}` | admin, bartender | admin |
| `/ingredients/{id}` | admin, bartender | admin, but **never `currentAmount`**. Create is pinned to five keys with `currentAmount == 0`, update to the four descriptive fields (`active` included — a soft delete is an update), delete is denied. Stock itself moves only inside a Cloud Function transaction that appends a `/stockMovements` row |
| `/stockMovements/{id}` | admin | **nobody** — append-only: create, update and delete are all `if false`. Written by `completeOrderItem`, `adjustStock` and `reverseOrderItem` with the Admin SDK |
| `/{path=**}/items/{itemId}` | any signed-in | — (read-only wildcard; `collectionGroup` queries are not covered by the nested match below) |
| `/orders/{orderId}` | any signed-in | create: **nobody** — `openOrder` only. Update: waiter/admin, `hasOnly(['status','updatedAt'])` with a valid status — the bartender never writes an order header, and `waiterId`/`tableId` are frozen after creation. Delete: never |
| `/orders/{orderId}/items/{itemId}` | any signed-in | create: waiter/admin with int quantity/price and status in `new`/`served`. Update: five explicit branches (edit a `new` line, serve a `ready` line, attach to a bill, shrink an unbilled remainder, detach from an *unpaid* bill, and bartender/admin moving a card between `new` and `in_progress` in either direction). Notably the bartender **cannot** set `ready` — only `completeOrderItem` can. Delete: never |
| `/settings/{id}` | any signed-in (the waiter needs the EUR rate to take a payment) | write: admin only — the rate is pricing-adjacent, same authority as `/products` |
| `/bills/{id}` | any signed-in | create: waiter/admin, with the key set pinned exactly and the values checked — `paid == false`, `paidAt == null`, `tipHuf == 0`, `totalHuf` a non-negative int, a non-empty `itemIds`, and `createdAt == request.time`. Update: **nobody** — `settleBill` only. Delete: only while unpaid (that is what "feloldás" does). The bartender has no bill access at all |

Four invariants are worth calling out because these rules exist to protect them:

- **Stock has exactly one write path.** No client-reachable rule can touch
  `currentAmount`, and the three functions that can each append a
  `/stockMovements` row in the same transaction. So
  `sum(delta) == currentAmount` holds for every ingredient by *construction*,
  not by convention, and "how do you know the stock is right?" has a one-
  sentence answer. This block could not be written before the ledger existed:
  rules cannot distinguish an admin's legitimate `increment()` refill from a
  full-document clobber, so the choice was "an admin writes anything" or
  "nobody refills".
- **A billed line is frozen.** `quantity` may only shrink while `!billId`, so a
  bill's `totalHuf` can never drift away from the documents it references.
- **A paid bill is final.** Detaching an item requires `get()`-ing the bill and
  finding `paid == false`, so settled history cannot be torn apart afterwards.
- **A paid bill cannot be produced from the client at all.** No role may update
  a `/bills` document; settlement happens only in `settleBill`.

### What rules can't say, and who says it instead

`createdAt == request.time` on a bill is the one place the "timestamps come
from the server" rule is actually *enforced* rather than trusted — everywhere
else it is the client code that calls `serverTimestamp()`. Tightening the rest
is tracked in the M16 hardening plan.

Rules also cannot compare a document against *other* documents' contents, so
nothing here can check that a bill's `totalHuf` matches the items it
references. A waiter can therefore write a forged total — and `settleBill`
recomputes it from those item documents and refuses to settle a bill that
disagrees (`BILL_TOTAL_MISMATCH`). The forged bill is never worth anything.
The same goes for the bill's `tableId`: `settleBill` frees the table named by
the order (frozen at creation), never the one the bill names, and refuses a
bill whose order is no longer open.

## Critical: writes denied here must happen via Cloud Functions

| Operation | Why it's denied at the rules level | Where it happens instead |
|---|---|---|
| Stock decrement | Rules can't validate that decrement matches the recipe | `completeOrderItem` |
| Manual stock adjustment (refill, correction, waste) | The balance and its ledger row must be written together; rules cannot require a second document | `adjustStock` |
| Returning the stock of a completed item | The amount to return is read from the item's own ledger rows — a query, inside the transaction | `reverseOrderItem` |
| Moving an item out of `ready` | A client-reachable `ready → new` would let one item be completed twice against a single deduction | `reverseOrderItem` |
| Setting `OrderItem.status = 'ready'` | Should only happen as part of atomic stock deduction | `completeOrderItem` |
| Opening an order for a table | The "is there already an open one?" query has to run *inside* the creating transaction; the client SDK cannot query in a transaction | `openOrder` |
| Settling a bill | Same reason: whether every *other* bill of the order is paid is a query, and the answer has to be read inside the transaction that frees the table | `settleBill` |
| User creation | Client SDK would log the admin into the new account | `createUser` |
| Role change | Custom claims require the Admin SDK | `updateUser` |
| Disabling / re-enabling an account | `active` alone is cosmetic — the Auth account must actually be disabled | `deactivateUser` / `reactivateUser` |
| Deleting a user | Removes the Auth account *and* the `/users` doc together | `deleteUser` |

Every callable validates its input with Zod and checks the role from the claim
via `requireRole` (`functions/src/auth.ts`): the five user-management ones
require `admin`, `completeOrderItem` and `reverseOrderItem` take `bartender` or
`admin`, `openOrder` / `settleBill` take `waiter` or `admin`, and `adjustStock`
is `admin` only — whoever can top stock up can also make their own shortfall
disappear.

Each also **parses** the documents it reads with the `shared/` schemas instead
of casting them — a Firestore document is untrusted input like any other, and a
cast let a malformed ingredient land as `increment(NaN)` in the stock level.

## Testing rules

Use the Firebase Emulator + `@firebase/rules-unit-testing`. Write a test for each rule that asserts both **allow** and **deny** cases. See `docs/TESTING.md`.

Run rules tests on every PR. A regression here is a security incident.