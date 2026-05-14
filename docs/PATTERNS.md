# Patterns & Gotchas

## Patterns

### Typed Firestore converter

```ts
// lib/firebase/converters.ts
export const orderConverter: FirestoreDataConverter<Order> = {
  toFirestore: (order) => OrderSchema.parse(order),
  fromFirestore: (snap) => OrderSchema.parse({ id: snap.id, ...snap.data() }),
};
```

Zod is the runtime gatekeeper. Bad data in Firestore (from an old version, bad migration) fails loudly at the boundary, not deep in component code.

### Transactional update with `increment`

```ts
await runTransaction(db, async (tx) => {
  const ingSnap = await tx.get(ingredientRef);
  const ing = ingSnap.data();
  if (ing.currentAmount < required) throw new InsufficientStockError();
  tx.update(ingredientRef, { currentAmount: increment(-required) });
});
```

`increment()` is atomic at the server level. Use it inside transactions when you also need to validate a precondition.

### Listening to a subcollection across all parents

```ts
// Bartender's "all new items" view
const q = query(
  collectionGroup(db, 'items').withConverter(orderItemConverter),
  where('status', '==', 'new'),
  orderBy('createdAt', 'asc'),
);
```

This requires a composite index on `items` (collection group) for `status, createdAt` — declare in `firestore.indexes.json`.

### Role-gated UI element (UX, not security)

```tsx
const { role } = useAuth();
{role === 'admin' && <Button>Új felhasználó</Button>}
```

**This is UX, not security.** Real protection is in security rules + Cloud Functions. The button can be force-rendered via DevTools; the request will still fail.

### Calling a Cloud Function

```ts
const completeOrderItem = httpsCallable<
  { orderId: string; itemId: string },
  { success: true }
>(functions, 'completeOrderItem');

try {
  await completeOrderItem({ orderId, itemId });
} catch (e) {
  if (e.code === 'functions/failed-precondition' && e.details?.code === 'INSUFFICIENT_STOCK') {
    toast.error(`Nincs elég ${e.details.ingredientName}.`);
  } else {
    toast.error('Ismeretlen hiba történt.');
  }
}
```

Always handle `HttpsError` codes explicitly. Don't swallow them.

---

## Gotchas

- **`serverTimestamp()` is `null` immediately after a local write** until the server round-trip completes. Type the field as `Timestamp | null`, or use `{ serverTimestamps: 'estimate' }` on snapshot options.
- **Custom claims update on token refresh, not immediately.** After a role change, call `getIdToken(true)` to force-refresh.
- **Firestore transactions: max 500 documents and 10 MB.** Not a concern at thesis scale, but document it in the thesis.
- **Realtime listeners leak if you forget `unsubscribe`.** Always return `unsubscribe` from `useEffect`. The `useFirestoreCollection` hook handles this.
- **`onSnapshot` fires once with cached data, then again with server data.** Usually fine; watch for double-firing animations or analytics events.
- **Don't trust `request.auth.uid` to determine role in security rules** — read `request.auth.token.role` (the custom claim).
- **`writeBatch` is NOT a transaction.** It's atomic across writes but does NOT read first. Use `runTransaction` when correctness depends on a read.
- **Floating-point in totals**: HUF is integer; never divide for VAT/tip in a way that introduces fractions. If needed, round explicitly with `Math.round`.
- **shadcn/ui `Form`**: requires `react-hook-form` AND wrapping in `<Form>` (the shadcn component), not just `<FormProvider>`.
- **`collectionGroup` requires its own index**, separate from same-name top-level collection indexes.
- **Emulator data is wiped on restart** unless you use `--import` / `--export-on-exit`. For dev with persistent data:
  ```bash
  firebase emulators:start --import=./emulator-data --export-on-exit
  ```
- **Cloud Functions cold starts** add ~1-2s on the first call after idle. Don't optimize prematurely; document this if performance comes up in the thesis defense.