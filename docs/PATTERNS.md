# Patterns & Gotchas

## Patterns

### Typed Firestore converter

All ten converters come from one factory in `lib/firebase/converters.ts`. Both
directions parse with the same schema, but they are not symmetric — three details
are load-bearing:

```ts
function makeConverter<T extends { id: string }>(schema: DocSchema<T>, what: string) {
  const writeSchema = schema.omit({ id: true });     // built once per converter
  const mergeSchema = writeSchema.partial();

  return {
    toFirestore(data, options?) {
      const { id: _id, ...rest } = data as Record<string, unknown>;
      const isMerge = options !== undefined && (options.merge === true || 'mergeFields' in options);
      const result = (isMerge ? mergeSchema : writeSchema).safeParse(stubSentinels(rest));
      if (!result.success) throw new Error(`${what}: invalid document write\n…`);
      return rest;                                   // the raw object, not result.data
    },
    fromFirestore: (snap) => schema.parse({ id: snap.id, ...snap.data() }),
  };
}
```

1. **`id` is stripped on write.** It lives in the document path, not the body, and
   `firestore.rules` pins `/bills` and `/ingredients` key by key — an extra `id`
   field is rejected outright.
2. **A `serverTimestamp()` sentinel cannot satisfy `TimestampSchema`** (it has no
   `seconds`/`nanoseconds`), so `stubSentinels` swaps each `FieldValue` for a
   Timestamp-shaped stub **in the parse input only**, top level only.
3. **The write parse is a check, not a transform** — hence `rest` rather than
   `result.data`. The real sentinel must reach Firestore, and `z.object()` strips
   unknown keys, so returning the parsed copy would silently drop data.

Zod is the runtime gatekeeper in both directions. Bad data in Firestore (old
version, bad migration) fails loudly at the read boundary; a write that does not
match its own schema throws before it leaves the client.

**What the converter does not cover**: `updateDoc` and `Transaction.update`. The
SDK runs `toFirestore` only for `setDoc` / `addDoc` / `WriteBatch.set` /
`Transaction.set`, so the partial updates in `features/*/api.ts` are validated by
value in `firestore.rules` instead. See `docs/DECISIONS.md` (2026-10-02).

### Transactional stock update — read, compute, write the balance

```ts
await runTransaction(db, async (tx) => {
  const ingSnap = await tx.get(ingredientRef);
  const ing = IngredientSchema.parse({ id: ingSnap.id, ...ingSnap.data() });
  if (ing.currentAmount < required) throw new InsufficientStockError();

  const balanceAfter = ing.currentAmount - required;
  tx.update(ingredientRef, { currentAmount: balanceAfter });
  tx.create(movementRef, { ingredientId: ing.id, delta: -required, balanceAfter, /* … */ });
});
```

**Do not use `increment()` on stock.** It is atomic at the server level, but it
never tells you the resulting value, and `/stockMovements` stores `balanceAfter`
so the ledger self-checks without a join. Read the document inside the
transaction, compute the new balance, write it explicitly, and append the ledger
row in the same transaction. Stock may only move this way, and only from
`completeOrderItem`, `adjustStock` and `reverseOrderItem` — see the hard rules in
the root `CLAUDE.md` §5.

`increment()` remains fine for fields no ledger tracks.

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