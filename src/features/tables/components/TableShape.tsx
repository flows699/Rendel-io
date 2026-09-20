import { ReadyCountBadge } from '@/components/shared/StatusBadge'
import {
  TABLE_STATUS_COLORS,
  TABLE_STATUS_LABELS,
} from '@/components/shared/status-colors'
import { cn } from '@/lib/utils'
import type { Table } from '@shared/types/firestore'

interface Props {
  table: Table
  readyCount?: number
  /** If true the element renders as a <div> (for Rnd), otherwise as a <button>. */
  asDiv?: boolean
  onClick?: () => void
  /** Stretch to fill parent container (used inside Rnd). */
  fill?: boolean
}

export function TableShape({ table, readyCount, asDiv, onClick, fill }: Props) {
  const isCircle = table.shape === 'circle'

  const inner = (
    <>
      <span className="text-lg font-bold tabular-nums leading-none">{table.number}</span>
      <span className="text-[10px] leading-none opacity-70">{table.capacity} fő</span>
      <span className="text-[10px] leading-none opacity-60">{TABLE_STATUS_LABELS[table.status]}</span>
      {/* Reservation indicator */}
      {table.reservation && (
        <span className="mt-0.5 truncate max-w-[70px] text-[9px] leading-none opacity-80">
          {table.reservation.guestName}
        </span>
      )}
      {/* Ready items badge */}
      <ReadyCountBadge count={readyCount ?? 0} className="absolute -top-1.5 -right-1.5" />
    </>
  )

  const sharedClass = cn(
    'relative flex flex-col items-center justify-center gap-0.5 border-2 transition-colors select-none',
    isCircle ? 'rounded-full' : 'rounded-xl',
    TABLE_STATUS_COLORS[table.status],
    fill ? 'w-full h-full' : 'w-[90px] h-[90px]',
  )

  if (asDiv) {
    return (
      <div className={cn(sharedClass, onClick && 'cursor-pointer')} onClick={onClick}>
        {inner}
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(sharedClass, 'active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring')}
    >
      {inner}
    </button>
  )
}
