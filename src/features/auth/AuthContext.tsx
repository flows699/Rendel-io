import { createContext, useContext, useEffect, useState } from 'react'
import { type User, onIdTokenChanged } from 'firebase/auth'
import { doc, onSnapshot } from 'firebase/firestore'
import { auth, db } from '@/lib/firebase/init'
import { userConverter } from '@/lib/firebase/converters'
import { RoleSchema, type Role, type User as UserDoc } from '@shared/types'

type AuthState = {
  user: User | null
  role: Role | null
  loading: boolean
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({
    user: null,
    role: null,
    loading: true,
  })

  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, async (user) => {
      if (!user) {
        setState({ user: null, role: null, loading: false })
        return
      }
      const token = await user.getIdTokenResult()
      const parsed = RoleSchema.safeParse(token.claims['role'])
      setState({
        user,
        role: parsed.success ? parsed.data : null,
        loading: false,
      })
    })
    return unsubscribe
  }, [])

  // Revoking refresh tokens does not void the ID token already issued, so a
  // demoted or deactivated user would keep the old claim for up to an hour.
  // Watching the own /users doc lets the client force a refresh as soon as
  // an admin changes it: the refresh fails on a revoked or disabled account
  // and the SDK signs the user out; otherwise it brings in the new claim.
  const uid = state.user?.uid
  useEffect(() => {
    const currentUser = auth.currentUser
    if (!uid || !currentUser) return
    return onSnapshot(
      doc(db, 'users', uid).withConverter(userConverter),
      async (snap) => {
        const { claims } = await currentUser.getIdTokenResult()
        if (!isClaimStale(claims['role'], snap.exists() ? snap.data() : null)) return
        await currentUser.getIdToken(true).catch((err: unknown) => {
          console.error('[AuthProvider] token refresh after user change failed:', err)
        })
      },
      (err) => console.error('[AuthProvider] own user doc snapshot error:', err),
    )
  }, [uid])

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>
}

/** True when the admin has changed or removed the user since the token was issued. */
export function isClaimStale(claimRole: unknown, userDoc: UserDoc | null): boolean {
  return !userDoc || !userDoc.active || userDoc.role !== claimRole
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
