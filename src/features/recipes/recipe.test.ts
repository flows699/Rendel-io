import { describe, expect, it } from 'vitest'
import { calcIngredientUsage, findInsufficientIngredients } from './utils'

describe('calcIngredientUsage', () => {
  it('single ingredient, quantity 1', () => {
    const result = calcIngredientUsage([{ ingredientId: 'rum', amount: 40 }], 1)
    expect(result).toEqual([{ ingredientId: 'rum', needed: 40 }])
  })

  it('scales by quantity', () => {
    const result = calcIngredientUsage([{ ingredientId: 'rum', amount: 40 }], 3)
    expect(result).toEqual([{ ingredientId: 'rum', needed: 120 }])
  })

  it('multi-ingredient recipe', () => {
    const recipe = [
      { ingredientId: 'rum', amount: 40 },
      { ingredientId: 'mint', amount: 8 },
      { ingredientId: 'sugar', amount: 20 },
    ]
    const result = calcIngredientUsage(recipe, 2)
    expect(result).toEqual([
      { ingredientId: 'rum', needed: 80 },
      { ingredientId: 'mint', needed: 16 },
      { ingredientId: 'sugar', needed: 40 },
    ])
  })

  it('empty recipe returns empty', () => {
    expect(calcIngredientUsage([], 5)).toEqual([])
  })

  it('Mojito 4cl white rum stored as ml: 4 × 10 = 40ml in base unit', () => {
    // Matches M6 acceptance criterion: 4cl → 40ml stored in baseUnit
    const result = calcIngredientUsage([{ ingredientId: 'white-rum', amount: 40 }], 1)
    expect(result[0]!.needed).toBe(40)
  })
})

describe('findInsufficientIngredients', () => {
  it('returns empty when stock is sufficient', () => {
    const usage = [{ ingredientId: 'rum', needed: 40 }]
    expect(findInsufficientIngredients(usage, { rum: 100 })).toEqual([])
  })

  it('returns ingredient id when stock is too low', () => {
    const usage = [{ ingredientId: 'rum', needed: 40 }]
    expect(findInsufficientIngredients(usage, { rum: 30 })).toEqual(['rum'])
  })

  it('exact match is sufficient', () => {
    const usage = [{ ingredientId: 'rum', needed: 40 }]
    expect(findInsufficientIngredients(usage, { rum: 40 })).toEqual([])
  })

  it('missing ingredient treated as 0 stock', () => {
    const usage = [{ ingredientId: 'rum', needed: 40 }]
    expect(findInsufficientIngredients(usage, {})).toEqual(['rum'])
  })

  it('identifies only the insufficient ones from many', () => {
    const usage = [
      { ingredientId: 'rum', needed: 40 },
      { ingredientId: 'mint', needed: 8 },
      { ingredientId: 'sugar', needed: 20 },
    ]
    const stock = { rum: 100, mint: 5, sugar: 50 }
    expect(findInsufficientIngredients(usage, stock)).toEqual(['mint'])
  })
})
