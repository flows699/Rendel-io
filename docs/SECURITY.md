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
| `/ingredients/{id}` | admin, bartender | admin. Decrements never pass through rules at all — `completeOrderItem` writes them with the Admin SDK |
| `/{path=**}/items/{itemId}` | any signed-in | — (read-only wildcard; `collectionGroup` queries are not covered by the nested match below) |
| `/orders/{orderId}` | any signed-in | create: waiter/admin, `waiterId == auth.uid`. Update: waiter/admin, `hasOnly(['status','updatedAt'])` with a valid status — the bartender never writes an order header, and `waiterId`/`tableId` are frozen after creation. Delete: never |
| `/orders/{orderId}/items/{itemId}` | any signed-in | create: waiter/admin with int quantity/price and status in `new`/`served`. Update: five explicit branches (edit a `new` line, serve a `ready` line, attach to a bill, shrink an unbilled remainder, detach from an *unpaid* bill, and bartender/admin moving a card between `new` and `in_progress` in either direction). Notably the bartender **cannot** set `ready` — only `completeOrderItem` can. Delete: never |
| `/settings/{id}` | any signed-in (the waiter needs the EUR rate to take a payment) | write: admin only — the rate is pricing-adjacent, same authority as `/products` |
| `/bills/{id}` | any signed-in | create: waiter/admin with `paid == false`. Update: only while unpaid, `hasOnly(['paid','paidAt','tipHuf','paymentCurrency','paidAmountMinor','eurRateHuf'])` — so `itemIds`/`totalHuf` are write-once and the payment record can only be written by the same update that settles the bill. Delete: only while unpaid (that is what "feloldás" does). The bartender has no bill access at all |

Two invariants are worth calling out because the item rules exist to protect them:

- **A billed line is frozen.** `quantity` may only shrink while `!billId`, so a
  bill's `totalHuf` can never drift away from the documents it references.
- **A paid bill is final.** Detaching an item requires `get()`-ing the bill and
  finding `paid == false`, so settled history cannot be torn apart afterwards.

## Critical: writes denied here must happen via Cloud Functions

| Operation | Why it's denied at the rules level | Where it happens instead |
|---|---|---|
| Stock decrement | Rules can't validate that decrement matches the recipe | `completeOrderItem` |
| Setting `OrderItem.status = 'ready'` | Should only happen as part of atomic stock deduction | `completeOrderItem` |
| User creation | Client SDK would log the admin into the new account | `createUser` |
| Role change | Custom claims require the Admin SDK | `updateUser` |
| Disabling / re-enabling an account | `active` alone is cosmetic — the Auth account must actually be disabled | `deactivateUser` / `reactivateUser` |
| Deleting a user | Removes the Auth account *and* the `/users` doc together | `deleteUser` |

The five user-management callables validate their input with Zod and require
`request.auth.token.role == 'admin'`; `completeOrderItem` does the same for
`bartender` or `admin`.

## Testing rules

Use the Firebase Emulator + `@firebase/rules-unit-testing`. Write a test for each rule that asserts both **allow** and **deny** cases. See `docs/TESTING.md`.

Run rules tests on every PR. A regression here is a security incident.