import { signOut } from 'firebase/auth'
import { useNavigate } from 'react-router-dom'
import { auth } from '@/lib/firebase/init'
import { Button } from '@/components/ui/button'

export function LogoutButton() {
  const navigate = useNavigate()

  async function handleLogout() {
    await signOut(auth)
    navigate('/login', { replace: true })
  }

  return (
    <Button variant="outline" onClick={handleLogout}>
      Kijelentkezés
    </Button>
  )
}
