import { serverTimestamp, type QueryDocumentSnapshot } from 'firebase/firestore'
import { describe, expect, it } from 'vitest'
import { billConverter, orderItemConverter, productConverter, settingsConverter } from './converters'
import { SETTINGS_DOC_ID, type Bill, type OrderItem, type Product } from '@shared/types/firestore'

// A Timestamp as Firestore would hand one back. TimestampSchema is duck-typed on
// seconds/nanoseconds (shared/ cannot import either Firebase SDK), so this is
// exactly as valid as the real class.
const TS = { seconds: 1_700_000_000, nanoseconds: 0, toDate: () => new Date(0) }

function product(overrides: Partial<Product> = {}): Product {
  return {
    id: 'p1',
    name: 'Mojito',
    category: 'cocktail',
    priceHuf: 1500,
    active: true,
    ...overrides,
  }
}

/** Only `id` and `data()` are read, so the rest of the snapshot is irrelevant. */
function snapshot(id: string, data: Record<string, unknown>): QueryDocumentSnapshot {
  return { id, data: () => data } as unknown as QueryDocumentSnapshot
}

describe('toFirestore — the id', () => {
  it('strips it: firestore.rules pins the keys of /bills exactly', () => {
    const out = productConverter.toFirestore(product())
    expect(out).not.toHaveProperty('id')
    expect(out).toEqual({
      name: 'Mojito',
      category: 'cocktail',
      priceHuf: 1500,
      active: true,
    })
  })
})

describe('toFirestore — validation', () => {
  it('lets a valid document through', () => {
    expect(() => productConverter.toFirestore(product())).not.toThrow()
  })

  it('rejects a wrong-typed field', () => {
    const broken = product({ priceHuf: '1500' as unknown as number })
    expect(() => productConverter.toFirestore(broken)).toThrow(/priceHuf/)
  })

  it('rejects a value the schema narrows further than its type', () => {
    expect(() => productConverter.toFirestore(product({ priceHuf: -100 }))).toThrow(/priceHuf/)
  })

  it('rejects a missing required field on a full write', () => {
    const { active: _active, ...withoutActive } = product()
    expect(() => productConverter.toFirestore(withoutActive as Product)).toThrow(/active/)
  })

  it('names the converter that rejected, so the stack trace is readable', () => {
    expect(() => productConverter.toFirestore(product({ priceHuf: 0 }))).toThrow(/^products:/)
  })
})

describe('toFirestore — serverTimestamp sentinels', () => {
  const item = (): OrderItem => ({
    id: 'i1',
    productId: 'p1',
    productNameSnapshot: 'Mojito',
    priceHufSnapshot: 1500,
    quantity: 2,
    status: 'new',
    // The cast the real call site uses too (features/orders/api.ts): a FieldValue
    // does not fit TimestampSchema's inferred type.
    createdAt: serverTimestamp() as never,
    completedAt: null,
  })

  it('accepts a sentinel where the schema wants a Timestamp', () => {
    expect(() => orderItemConverter.toFirestore(item())).not.toThrow()
  })

  it('passes the sentinel through untouched — the stub must never be written', () => {
    const sentinel = serverTimestamp()
    const out = orderItemConverter.toFirestore({ ...item(), createdAt: sentinel as never })

    // Identity, not shape: a Timestamp-shaped stub here would write 1970 to the
    // ledger instead of asking the server for the time.
    expect(out.createdAt).toBe(sentinel)
  })

  it('still accepts a real Timestamp — the split path copies the original', () => {
    expect(() => orderItemConverter.toFirestore({ ...item(), createdAt: TS })).not.toThrow()
  })

  it('still rejects a nonsense timestamp', () => {
    const broken = { ...item(), createdAt: 'yesterday' as never }
    expect(() => orderItemConverter.toFirestore(broken)).toThrow(/createdAt/)
  })
})

describe('toFirestore — merge writes', () => {
  // A deliberately incomplete product: name, category and priceHuf are missing.
  const partial = { active: false }

  it('accepts a partial document when merge is set', () => {
    expect(() => productConverter.toFirestore(partial, { merge: true })).not.toThrow()
  })

  it('accepts a partial document when mergeFields is set', () => {
    expect(() => productConverter.toFirestore(partial, { mergeFields: ['active'] })).not.toThrow()
  })

  it('rejects the same document without merge — the other three fields are required', () => {
    expect(() => productConverter.toFirestore(partial as Product)).toThrow(/products:/)
  })

  it('treats merge: false as the full write it is', () => {
    expect(() => productConverter.toFirestore(partial as Product, { merge: false })).toThrow(
      /products:/,
    )
  })

  it('still validates the fields that are present', () => {
    const broken = { priceHuf: -1 }
    expect(() => productConverter.toFirestore(broken, { merge: true })).toThrow(/priceHuf/)
  })

  it('accepts what saveEurRate actually sends', () => {
    // Settings has three fields and `id` is stripped, so this payload is already
    // complete — the merge flag is there for the create-on-first-save, not to
    // excuse a missing field. Pinned so a new Settings field cannot silently
    // start arriving unvalidated through the merge branch.
    const rate = { eurRateHuf: 420, updatedAt: serverTimestamp() }
    expect(() => settingsConverter.toFirestore(rate, { merge: true })).not.toThrow()
    expect(() =>
      settingsConverter.toFirestore({ id: SETTINGS_DOC_ID, ...rate }),
    ).not.toThrow()
  })
})

describe('toFirestore — the parse is a check, not a transform', () => {
  it('returns the raw object, so an unknown key survives for the rules to reject', () => {
    // z.object() strips unknown keys. Returning the parsed copy would hide a
    // stray field from firestore.rules, which pins /bills key by key — the write
    // would then succeed with data nobody validated.
    const bill = {
      id: 'b1',
      tableId: 't1',
      orderId: 'o1',
      itemIds: ['i1'],
      totalHuf: 3000,
      tipHuf: 0,
      paid: false,
      paidAt: null,
      createdAt: TS,
      typo: 'ide nem kellene',
    } as unknown as Bill

    const out = billConverter.toFirestore(bill)
    expect(out).toHaveProperty('typo', 'ide nem kellene')
  })
})

describe('fromFirestore', () => {
  it('builds the id from the snapshot, not from the document body', () => {
    const parsed = productConverter.fromFirestore(
      snapshot('p9', { name: 'Negroni', category: 'cocktail', priceHuf: 2200, active: true }),
    )
    expect(parsed).toEqual({
      id: 'p9',
      name: 'Negroni',
      category: 'cocktail',
      priceHuf: 2200,
      active: true,
    })
  })

  it('throws on a malformed document', () => {
    expect(() => productConverter.fromFirestore(snapshot('p9', { name: 'Negroni' }))).toThrow()
  })
})
