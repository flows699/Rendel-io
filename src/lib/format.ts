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
