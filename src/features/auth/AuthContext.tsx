import { createContext, useContext, useEffect, useState } from 'react'
import { type User, onIdTokenChanged } from 'firebase/auth'
import { auth } from '@/lib/firebase/init'
import { RoleSchema, type Role } from '@shared/types'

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

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
