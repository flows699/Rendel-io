import { cn } from '@/lib/utils'

/**
 * Rendel.io logo: a wine glass on an accent-colored tile. Drawn inline (not an
 * <img>) so the tile follows the active accent; public/favicon.svg is the
 * same drawing in the default wine color.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm',
        className,
      )}
    >
      <svg viewBox="0 0 32 32" className="size-[70%]" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M10.5 6.5h11l-.6 5.6a4.9 4.9 0 0 1-9.8 0z" />
        <path d="M16 17v7.5M12.5 25.5h7" />
      </svg>
    </span>
  )
}
