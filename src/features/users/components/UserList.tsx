import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useAuth } from '@/features/auth'
import type { User } from '@shared/types/firestore'
import { deactivateUserFn, deleteUserFn, reactivateUserFn } from '../api'
import { useUsers } from '../hooks/useUsers'
import { EditUserDialog } from './EditUserDialog'

const ROLE_LABELS: Record<User['role'], string> = {
  admin: 'Admin',
  bartender: 'Bárpultos',
  waiter: 'Pincér',
}

const ROLE_VARIANTS: Record<User['role'], 'default' | 'secondary' | 'outline'> = {
  admin: 'default',
  bartender: 'secondary',
  waiter: 'outline',
}

export function UserList() {
  const { data: users, loading, error } = useUsers()
  const { user: currentUser } = useAuth()
  const [actionPending, setActionPending] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [editingUser, setEditingUser] = useState<User | null>(null)
  const [deletingUser, setDeletingUser] = useState<User | null>(null)

  async function handleToggleActive(u: User) {
    setActionError(null)
    setActionPending(u.uid)
    try {
      if (u.active) {
        await deactivateUserFn({ uid: u.uid })
      } else {
        await reactivateUserFn({ uid: u.uid })
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Ismeretlen hiba')
    } finally {
      setActionPending(null)
    }
  }

  async function handleDelete(u: User) {
    setActionError(null)
    setActionPending(u.uid)
    setDeletingUser(null)
    try {
      await deleteUserFn({ uid: u.uid })
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Ismeretlen hiba')
    } finally {
      setActionPending(null)
    }
  }

  if (loading) return <p className="text-muted-foreground">Betöltés...</p>
  if (error) return <p className="text-destructive">Hiba: {error.message}</p>

  return (
    <div className="space-y-2">
      {actionError && (
        <p className="text-sm text-destructive">{actionError}</p>
      )}
      {users.length === 0 && (
        <p className="text-muted-foreground">Nincs felhasználó.</p>
      )}
      {users.map((u) => (
        <div
          key={u.uid}
          className="flex items-center justify-between rounded-lg border bg-card px-4 py-3"
        >
          <div className="flex flex-col gap-0.5">
            <span className="font-medium">{u.displayName}</span>
            <span className="text-sm text-muted-foreground">{u.email}</span>
          </div>
          <div className="flex items-center gap-3">
            <Badge variant={ROLE_VARIANTS[u.role]}>{ROLE_LABELS[u.role]}</Badge>
            {!u.active && (
              <Badge variant="destructive">Inaktív</Badge>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditingUser(u)}
            >
              Szerkesztés
            </Button>
            {u.uid !== currentUser?.uid && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={actionPending === u.uid}
                  onClick={() => handleToggleActive(u)}
                >
                  {actionPending === u.uid
                    ? u.active ? 'Deaktiválás...' : 'Aktiválás...'
                    : u.active ? 'Deaktiválás' : 'Aktiválás'}
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={actionPending === u.uid}
                  onClick={() => setDeletingUser(u)}
                >
                  Törlés
                </Button>
              </>
            )}
          </div>
        </div>
      ))}
      {editingUser && (
        <EditUserDialog
          user={editingUser}
          open={editingUser !== null}
          onOpenChange={(open) => { if (!open) setEditingUser(null) }}
        />
      )}
      <Dialog open={deletingUser !== null} onOpenChange={(open) => { if (!open) setDeletingUser(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Felhasználó törlése</DialogTitle>
            <DialogDescription>
              Biztosan törölni szeretnéd <strong>{deletingUser?.displayName}</strong> felhasználót?
              Ez a művelet nem vonható vissza — a fiók és az összes hozzá tartozó adat véglegesen törlődik.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeletingUser(null)}>
              Mégse
            </Button>
            <Button
              variant="destructive"
              disabled={actionPending === deletingUser?.uid}
              onClick={() => deletingUser && handleDelete(deletingUser)}
            >
              {actionPending === deletingUser?.uid ? 'Törlés...' : 'Törlés'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
