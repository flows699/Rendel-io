import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../AuthContext'
import type { Role } from '@shared/types'

type Props = { roles: Role[] }

export function RequireRole({ roles }: Props) {
  const { user, role, loading } = useAuth()

  if (loading) return null

  if (!user) return <Navigate to="/login" replace />

  if (!role || !roles.includes(role)) return <Navigate to="/forbidden" replace />

  return <Outlet />
}
