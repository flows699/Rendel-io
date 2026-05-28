import { CreateUserDialog, UserList } from '@/features/users'

export function UsersPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold">Felhasználók</h2>
        <CreateUserDialog />
      </div>
      <UserList />
    </div>
  )
}
