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

## Rules sketch

**This is a starting point**, not the final `firestore.rules`. Final version goes through review.

```
rules_version = '2';
service cloud.firestore {
  match /databases/{db}/documents {

    function isSignedIn() { return request.auth != null; }
    function role()       { return request.auth.token.role; }
    function isRole(r)    { return isSignedIn() && role() == r; }
    function isOneOf(rs)  { return isSignedIn() && role() in rs; }

    // /users — managed by createUser function only
    match /users/{uid} {
      allow read:  if isSignedIn() && (request.auth.uid == uid || isRole('admin'));
      allow write: if false;  // only via Cloud Function
    }

    // /tables
    match /tables/{id} {
      allow read:  if isSignedIn();
      allow write: if isRole('admin');
    }

    // /products
    match /products/{id} {
      allow read:  if isSignedIn();
      allow write: if isRole('admin');
    }

    // /recipes
    match /recipes/{id} {
      allow read:  if isOneOf(['admin', 'bartender']);
      allow write: if isRole('admin');
    }

    // /ingredients — admin restocks; decrements go through completeOrderItem (Admin SDK bypasses)
    match /ingredients/{id} {
      allow read:  if isOneOf(['admin', 'bartender']);
      allow write: if isRole('admin');
    }

    // /orders + /orders/{id}/items
    match /orders/{orderId} {
      allow read:   if isSignedIn();
      allow create: if isRole('waiter') &&
                       request.resource.data.waiterId == request.auth.uid;
      allow update: if isOneOf(['waiter', 'bartender', 'admin']);
      allow delete: if false;

      match /items/{itemId} {
        allow read:   if isSignedIn();
        allow create: if isRole('waiter');

        // Bartender cannot directly set status='ready' — must use completeOrderItem function.
        // Waiter can mark a 'ready' item as 'served' when delivered to the table.
        allow update: if (
          isRole('waiter') &&
          resource.data.status == 'ready' &&
          request.resource.data.status == 'served'
        ) || (
          // Allow attaching to a bill (billId assignment)
          isOneOf(['waiter', 'admin']) &&
          resource.data.status in ['served'] &&
          request.resource.data.diff(resource.data).affectedKeys() == ['billId'].toSet()
        );

        allow delete: if false;
      }
    }

    // /bills — waiter creates and updates payment status
    match /bills/{id} {
      allow read:   if isSignedIn();
      allow create: if isOneOf(['waiter', 'admin']);
      allow update: if isOneOf(['waiter', 'admin']);
      allow delete: if false;
    }
  }
}
```

## Critical: writes denied here must happen via Cloud Functions

| Operation | Why it's denied at the rules level | Where it happens instead |
|---|---|---|
| Stock decrement | Rules can't validate that decrement matches the recipe | `completeOrderItem` |
| User creation | Client SDK would log the admin into the new account | `createUser` |
| Role change | Custom claims require Admin SDK | `createUser` (no separate role-change function yet) |
| Setting `OrderItem.status = 'ready'` | Should only happen as part of atomic stock deduction | `completeOrderItem` |

## Testing rules

Use the Firebase Emulator + `@firebase/rules-unit-testing`. Write a test for each rule that asserts both **allow** and **deny** cases. See `docs/TESTING.md`.

Run rules tests on every PR. A regression here is a security incident.