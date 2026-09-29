import { HugeiconsIcon } from '@hugeicons/react'
import { AlertCircleIcon } from '@hugeicons/core-free-icons'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

interface Props {
  /** What failed, in Hungarian, e.g. "Az asztalok nem tölthetők be." */
  message?: string
  /** The underlying error; its text is shown in dev only. */
  error?: Error | null
  className?: string
}

/**
 * Shown where a live subscription failed. Before this existed the hooks swallowed
 * their errors and every list sat on "Betöltés…" indefinitely, which is
 * indistinguishable from a slow network.
 */
export function ErrorState({ message = 'Az adatok nem tölthetők be.', error, className }: Props) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-md border border-destructive/30 bg-destructive/5 p-6 text-center',
        className,
      )}
    >
      <HugeiconsIcon icon={AlertCircleIcon} className="size-8 text-destructive" />
      <p className="font-medium">{message}</p>
      <p className="max-w-sm text-sm text-muted-foreground">
        Ellenőrizd a hálózati kapcsolatot. Ha a hiba megmarad, jelezd az adminisztrátornak.
      </p>
      {import.meta.env.DEV && error && (
        <p className="max-w-full truncate text-xs text-muted-foreground">{error.message}</p>
      )}
      <Button variant="outline" className="h-11" onClick={() => window.location.reload()}>
        Újratöltés
      </Button>
    </div>
  )
}
