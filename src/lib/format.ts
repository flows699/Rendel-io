export function formatHuf(amount: number): string {
  return `${amount.toLocaleString('hu-HU')} Ft`
}

/** Formats euro cents as "12,34 €" — the amount is stored as an integer cent. */
export function formatEur(cents: number): string {
  return `${(cents / 100).toLocaleString('hu-HU', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} €`
}

/** Formats an elapsed duration: "12 perc" under an hour, "1 ó 05 p" above. */
export function formatMinutes(minutes: number): string {
  const total = Math.max(0, Math.floor(minutes))
  if (total < 60) return `${total} perc`
  const m = total % 60
  return `${Math.floor(total / 60)} ó ${String(m).padStart(2, '0')} p`
}
