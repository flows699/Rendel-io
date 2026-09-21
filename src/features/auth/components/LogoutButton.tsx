import { signOut } from 'firebase/auth'
import { useNavigate } from 'react-router-dom'
import { HugeiconsIcon } from '@hugeicons/react'
import { Logout03Icon } from '@hugeicons/core-free-icons'
import { auth } from '@/lib/firebase/init'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export function LogoutButton({ className }: { className?: string }) {
  const navigate = useNavigate()

  async function handleLogout() {
    await signOut(auth)
    navigate('/login', { replace: true })
  }

  return (
    <Button variant="outline" onClick={handleLogout} className={cn('min-h-11', className)}>
      <HugeiconsIcon icon={Logout03Icon} strokeWidth={1.8} data-icon="inline-start" />
      Kijelentkezés
    </Button>
  )
}
