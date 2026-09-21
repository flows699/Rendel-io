import type { PaymentCurrency } from '@shared/types/firestore'

/**
 * HUF is the canonical currency: every price, bill total and tip is an integer
 * forint. EUR exists only as a way to *settle* a bill, so conversion happens
 * once, on the final payable amount — converting per line would round several
 * times and drift away from the forint total the guest was shown.
 */

/** Converts a forint amount to euro cents at the given rate (1 EUR = rate Ft). */
export function hufToEurCents(huf: number, eurRateHuf: number): number {
  if (!isValidEurRate(eurRateHuf)) {
    throw new Error('Invalid EUR rate')
  }
  return Math.round((huf * 100) / eurRateHuf)
}

/** A rate is usable only if it is a positive, finite number of forint. */
export function isValidEurRate(eurRateHuf: number | null | undefined): eurRateHuf is number {
  return typeof eurRateHuf === 'number' && Number.isFinite(eurRateHuf) && eurRateHuf > 0
}

/**
 * The amount actually handed over, in the minor unit of `currency`:
 * forint for HUF, cent for EUR. Stored on the Bill as `paidAmountMinor`.
 */
export function payableMinor(
  totalHuf: number,
  tipHuf: number,
  currency: PaymentCurrency,
  eurRateHuf: number | null,
): number {
  const grossHuf = totalHuf + tipHuf
  if (currency === 'HUF') return grossHuf
  if (!isValidEurRate(eurRateHuf)) {
    throw new Error('EUR payment requires a valid exchange rate')
  }
  return hufToEurCents(grossHuf, eurRateHuf)
}
