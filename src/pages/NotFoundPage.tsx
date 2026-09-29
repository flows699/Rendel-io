import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'

/**
 * Used both as the top-level catch-all (rendered directly under Routes) and
 * inside each role area's own catch-all, so the container grows to fill its
 * parent rather than pinning itself to the viewport.
 */
export function NotFoundPage() {
  return (
    <div className="flex min-h-[60vh] flex-1 flex-col items-center justify-center gap-4 p-4 text-center">
      <p className="text-sm font-medium tracking-widest text-muted-foreground">404</p>
      <h1 className="text-2xl font-medium">Nincs ilyen oldal</h1>
      <p className="max-w-sm text-muted-foreground">
        A keresett oldal nem létezik, vagy időközben megszűnt.
      </p>
      <Button asChild variant="outline" className="h-11">
        <Link to="/">Vissza a főoldalra</Link>
      </Button>
    </div>
  )
}
