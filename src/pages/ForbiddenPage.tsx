import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'

export function ForbiddenPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4">
      <h1 className="text-2xl font-medium">Nincs jogosultságod</h1>
      <p className="text-muted-foreground">
        Nincs jogosultságod ehhez az oldalhoz.
      </p>
      <Button asChild variant="outline">
        <Link to="/">Vissza a főoldalra</Link>
      </Button>
    </div>
  )
}
