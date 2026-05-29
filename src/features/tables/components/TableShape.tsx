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

const STATUS_COLORS: Record<Table['status'], string> = {
  free: 'border-green-500 bg-green-50 text-green-900 dark:bg-green-950/40 dark:text-green-200',
  occupied: 'border-red-400 bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-200',
  reserved: 'border-amber-400 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200',
}

const STATUS_LABELS: Record<Table['status'], string> = {
  free: 'Szabad',
  occupied: 'Foglalt',
  reserved: 'Előfoglalt',
}

export function TableShape({ table, readyCount, asDiv, onClick, fill }: Props) {
  const isCircle = table.shape === 'circle'

  const inner = (
    <>
      <span className="text-lg font-bold tabular-nums leading-none">{table.number}</span>
      <span className="text-[10px] leading-none opacity-70">{table.capacity} fő</span>
      <span className="text-[10px] leading-none opacity-60">{STATUS_LABELS[table.status]}</span>
      {/* Reservation indicator */}
      {table.reservation && (
        <span className="mt-0.5 truncate max-w-[70px] text-[9px] leading-none opacity-80">
          {table.reservation.guestName}
        </span>
      )}
      {/* Ready items badge */}
      {readyCount != null && readyCount > 0 && (
        <span className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-success text-[10px] font-bold text-white shadow">
          {readyCount}
        </span>
      )}
    </>
  )

  const sharedClass = cn(
    'relative flex flex-col items-center justify-center gap-0.5 border-2 transition-colors select-none',
    isCircle ? 'rounded-full' : 'rounded-xl',
    STATUS_COLORS[table.status],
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
