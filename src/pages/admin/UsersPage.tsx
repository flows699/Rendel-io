import { PageHeader } from '@/components/shared/PageHeader'
import { CreateUserDialog, UserList } from '@/features/users'

export function UsersPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Felhasználók"
        description="Személyzet fiókjai és szerepkörei."
        actions={<CreateUserDialog />}
      />
      <UserList />
    </div>
  )
}
