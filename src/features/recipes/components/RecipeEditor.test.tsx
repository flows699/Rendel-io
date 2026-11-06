import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RecipeEditor } from './RecipeEditor'
import type { Ingredient, Product, Recipe } from '@shared/types/firestore'

// See src/test-firebase.ts: the real init module attaches emulator hosts at import.
vi.mock('@/lib/firebase/init', () => import('@/test-firebase'))

const mockUseRecipe = vi.fn()
const saveRecipe = vi.fn()
const deleteRecipe = vi.fn()
const toastError = vi.fn()

const rum: Ingredient = {
  id: 'rum',
  name: 'Rum',
  baseUnit: 'ml',
  currentAmount: 1000,
  lowStockThreshold: 100,
  active: true,
}

vi.mock('../hooks/useRecipe', () => ({ useRecipe: (id: string) => mockUseRecipe(id) }))
vi.mock('@/features/ingredients', () => ({ useIngredients: () => ({ ingredients: [rum] }) }))
vi.mock('../api', () => ({
  saveRecipe: (...a: unknown[]) => saveRecipe(...a),
  deleteRecipe: (...a: unknown[]) => deleteRecipe(...a),
}))
vi.mock('sonner', () => ({ toast: { error: (...a: unknown[]) => toastError(...a) } }))

const product: Product = { id: 'p1', name: 'Mojito', category: 'cocktail', priceHuf: 1500, active: true }

describe('RecipeEditor', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('shows an error and stays open when deleting fails', async () => {
    const recipe: Recipe = { id: 'p1', productId: 'p1', ingredients: [{ ingredientId: 'rum', amount: 40 }] }
    mockUseRecipe.mockReturnValue({ recipe, loading: false, error: null })
    deleteRecipe.mockRejectedValue(new Error('permission-denied'))
    const onClose = vi.fn()
    render(<RecipeEditor product={product} onClose={onClose} />)

    await userEvent.click(screen.getByRole('button', { name: 'Recept törlése' }))

    expect(toastError).toHaveBeenCalledWith('Hiba a receptúra törlésekor')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('rejects a zero amount without writing', async () => {
    mockUseRecipe.mockReturnValue({ recipe: null, loading: false, error: null })
    render(<RecipeEditor product={product} onClose={vi.fn()} />)

    await userEvent.click(screen.getByRole('button', { name: '+ Alapanyag hozzáadása' }))
    await userEvent.click(screen.getByRole('button', { name: 'Mentés' }))

    expect(toastError).toHaveBeenCalledWith('Minden mennyiség legyen pozitív egész szám')
    expect(saveRecipe).not.toHaveBeenCalled()
  })
})
