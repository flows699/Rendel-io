import { BrandMark } from '@/components/shared/BrandMark'

/**
 * Full-screen placeholder for the gap before the auth state is known.
 * RequireRole and RoleRedirect used to return null here, which rendered a blank
 * white page on every cold load and on slow token refreshes.
 */
export function AppSplash() {
  return (
    <div
      role="status"
      aria-label="Betöltés"
      className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background"
    >
      <BrandMark className="size-12 animate-pulse motion-reduce:animate-none" />
      <p className="text-sm text-muted-foreground">Betöltés…</p>
    </div>
  )
}
