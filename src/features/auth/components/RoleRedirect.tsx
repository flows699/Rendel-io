import { Navigate } from 'react-router-dom'
import { useAuth } from '../AuthContext'

const roleHome: Record<string, string> = {
  admin: '/admin',
  bartender: '/bar',
  waiter: '/pincer',
}

export function RoleRedirect() {
  const { user, role, loading } = useAuth()

  if (loading) return null

  if (!user || !role) return <Navigate to="/login" replace />

  return <Navigate to={roleHome[role]} replace />
}
