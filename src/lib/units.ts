import type { Ingredient } from '@shared/types/firestore'

export type DisplayUnit = 'ml' | 'cl' | 'dl' | 'g' | 'db'

export const UNITS_FOR_BASE: Record<Ingredient['baseUnit'], DisplayUnit[]> = {
  ml: ['cl', 'dl', 'ml'],
  g: ['g'],
  piece: ['db'],
}

export function defaultDisplayUnit(baseUnit: Ingredient['baseUnit']): DisplayUnit {
  if (baseUnit === 'ml') return 'cl'
  if (baseUnit === 'g') return 'g'
  return 'db'
}

export function convertToBaseUnit(amount: number, unit: DisplayUnit): number {
  switch (unit) {
    case 'cl': return Math.round(amount * 10)
    case 'dl': return Math.round(amount * 100)
    case 'ml': return Math.round(amount)
    case 'g':  return Math.round(amount)
    case 'db': return Math.round(amount)
  }
}

export function convertFromBaseUnit(amount: number, unit: DisplayUnit): number {
  switch (unit) {
    case 'cl': return amount / 10
    case 'dl': return amount / 100
    case 'ml': return amount
    case 'g':  return amount
    case 'db': return amount
  }
}
