import { describe, expect, it } from 'vitest'
import type { User } from '@shared/types'
import { isClaimStale } from './AuthContext'

const userDoc: User = {
  id: 'u1',
  uid: 'u1',
  email: 'pincer@example.com',
  displayName: 'Pincér',
  role: 'waiter',
  active: true,
  createdAt: null,
}

describe('isClaimStale', () => {
  it('keeps the token when the doc matches the claim', () => {
    expect(isClaimStale('waiter', userDoc)).toBe(false)
  })

  it('refreshes after a role change', () => {
    expect(isClaimStale('admin', { ...userDoc, role: 'waiter' })).toBe(true)
  })

  it('refreshes after deactivation', () => {
    expect(isClaimStale('waiter', { ...userDoc, active: false })).toBe(true)
  })

  it('refreshes after deletion', () => {
    expect(isClaimStale('waiter', null)).toBe(true)
  })
})
