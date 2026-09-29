import { Navigate, Outlet } from 'react-router-dom'
import { AppSplash } from '@/components/shared/AppSplash'
import { useAuth } from '../AuthContext'
import type { Role } from '@shared/types'

type Props = { roles: Role[] }

export function RequireRole({ roles }: Props) {
  const { user, role, loading } = useAuth()

  // A splash, not null: returning null painted a blank white page on every
  // cold load and on slow token refreshes.
  if (loading) return <AppSplash />

  if (!user) return <Navigate to="/login" replace />

  if (!role || !roles.includes(role)) return <Navigate to="/forbidden" replace />

  return <Outlet />
}
