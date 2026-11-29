import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { KanbanBoard } from './KanbanBoard'
import type { BarItem } from '../hooks/useBarItems'

// See src/test-firebase.ts: the real init module attaches emulator hosts at import.
// ../api needs it even when mocked — it calls httpsCallable at module scope.
vi.mock('@/lib/firebase/init', () => import('@/test-firebase'))

const mockUseBarItems = vi.fn()
const setItemStatusOptimistic = vi.fn()
const clearItemStatusOptimistic = vi.fn()
const moveItemToInProgress = vi.fn()
const moveItemToNew = vi.fn()
const completeOrderItemFn = vi.fn()
const reverseOrderItemFn = vi.fn()
const toastSuccess = vi.fn()
const toastError = vi.fn()

vi.mock('../hooks/useBarItems', () => ({ useBarItems: () => mockUseBarItems() }))
vi.mock('../api', () => ({
  moveItemToInProgress: (...a: unknown[]) => moveItemToInProgress(...a),
  moveItemToNew: (...a: unknown[]) => moveItemToNew(...a),
  completeOrderItemFn: (...a: unknown[]) => completeOrderItemFn(...a),
  reverseOrderItemFn: (...a: unknown[]) => reverseOrderItemFn(...a),
}))
vi.mock('sonner', () => ({
  toast: { success: (...a: unknown[]) => toastSuccess(...a), error: (...a: unknown[]) => toastError(...a) },
}))

function barItem(overrides: Partial<BarItem> = {}): BarItem {
  return {
    id: 'i1',
    orderId: 'o1',
    tableNumber: 4,
    productId: 'p1',
    productNameSnapshot: 'Mojito',
    priceHufSnapshot: 1500,
    quantity: 2,
    status: 'new',
    createdAt: null as never,
    ...overrides,
  }
}

function renderBoard(
  columns: {
    newItems?: BarItem[]
    inProgressItems?: BarItem[]
    readyItems?: BarItem[]
    loading?: boolean
    error?: Error | null
  } = {},
) {
  mockUseBarItems.mockReturnValue({
    newItems: [],
    inProgressItems: [],
    readyItems: [],
    loading: false,
    error: null,
    setItemStatusOptimistic,
    clearItemStatusOptimistic,
    ...columns,
  })
  return render(<KanbanBoard />)
}

beforeEach(() => {
  vi.clearAllMocks()
  moveItemToInProgress.mockResolvedValue(undefined)
  moveItemToNew.mockResolvedValue(undefined)
  completeOrderItemFn.mockResolvedValue({ data: { success: true } })
  reverseOrderItemFn.mockResolvedValue({ data: { success: true } })
})

describe('KanbanBoard — the board', () => {
  it('shows the three columns with their counts', () => {
    renderBoard({
      newItems: [barItem()],
      inProgressItems: [barItem({ id: 'i2' }), barItem({ id: 'i3' })],
    })

    expect(screen.getByRole('heading', { name: /Új/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Folyamatban/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Kész/ })).toBeInTheDocument()
  })

  it('groups a column by table', () => {
    renderBoard({ newItems: [barItem({ tableNumber: 7 }), barItem({ id: 'i2', tableNumber: 2 })] })

    expect(screen.getByText('2. asztal')).toBeInTheDocument()
    expect(screen.getByText('7. asztal')).toBeInTheDocument()
  })

  it('shows an error instead of an empty board', () => {
    renderBoard({ error: new Error('permission-denied') })

    expect(screen.getByText('A rendelések nem tölthetők be.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Folyamatban/ })).not.toBeInTheDocument()
  })

  it('shows the loading state', () => {
    renderBoard({ loading: true })

    expect(screen.getByText('Betöltés…')).toBeInTheDocument()
  })
})

describe('KanbanBoard — moving between columns', () => {
  it('starts an item, optimistically first', async () => {
    const user = userEvent.setup()
    renderBoard({ newItems: [barItem()] })

    await user.click(screen.getByRole('button', { name: 'Folyamatban →' }))

    expect(setItemStatusOptimistic).toHaveBeenCalledWith('o1', 'i1', 'in_progress')
    expect(moveItemToInProgress).toHaveBeenCalledWith('o1', 'i1')
  })

  it('puts a started item back in the queue', async () => {
    const user = userEvent.setup()
    renderBoard({ inProgressItems: [barItem({ status: 'in_progress' })] })

    await user.click(screen.getByRole('button', { name: '← Vissza az újakhoz' }))

    expect(setItemStatusOptimistic).toHaveBeenCalledWith('o1', 'i1', 'new')
    expect(moveItemToNew).toHaveBeenCalledWith('o1', 'i1')
  })

  it('reverts the optimistic move when the write fails', async () => {
    const user = userEvent.setup()
    moveItemToInProgress.mockRejectedValue(new Error('offline'))
    renderBoard({ newItems: [barItem()] })

    await user.click(screen.getByRole('button', { name: 'Folyamatban →' }))

    expect(clearItemStatusOptimistic).toHaveBeenCalledWith('o1', 'i1')
    expect(toastError).toHaveBeenCalledWith('Nem sikerült folyamatba tenni a tételt')
  })
})

describe('KanbanBoard — pressing "Kész"', () => {
  const started = () => ({ inProgressItems: [barItem({ status: 'in_progress' })] })

  it('calls completeOrderItem with the item it belongs to', async () => {
    const user = userEvent.setup()
    renderBoard(started())

    await user.click(screen.getByRole('button', { name: '✓ Kész' }))

    // The stock deduction hangs off these two ids; the card itself carries both.
    expect(completeOrderItemFn).toHaveBeenCalledWith({ orderId: 'o1', itemId: 'i1' })
    expect(toastSuccess).toHaveBeenCalledWith('Mojito elkészült')
  })

  it('moves the card before the callable answers, not after', async () => {
    const user = userEvent.setup()
    renderBoard(started())

    await user.click(screen.getByRole('button', { name: '✓ Kész' }))

    // The whole point of the optimistic update: a bartender on a slow connection
    // must not be able to press the button twice while waiting.
    expect(setItemStatusOptimistic.mock.invocationCallOrder[0]).toBeLessThan(
      completeOrderItemFn.mock.invocationCallOrder[0],
    )
  })

  it('names the missing ingredients when stock runs out', async () => {
    const user = userEvent.setup()
    completeOrderItemFn.mockRejectedValue(
      Object.assign(new Error('INSUFFICIENT_STOCK'), {
        details: { ingredientNames: ['fehér rum', 'lime'] },
      }),
    )
    renderBoard(started())

    await user.click(screen.getByRole('button', { name: '✓ Kész' }))

    expect(toastError).toHaveBeenCalledWith(
      'Nincs elég alapanyag: fehér rum, lime. Kérj feltöltést az admintól.',
    )
    expect(clearItemStatusOptimistic).toHaveBeenCalledWith('o1', 'i1')
  })

  it('falls back to a generic message when the error carries no details', async () => {
    const user = userEvent.setup()
    completeOrderItemFn.mockRejectedValue(new Error('internal'))
    renderBoard(started())

    await user.click(screen.getByRole('button', { name: '✓ Kész' }))

    expect(toastError).toHaveBeenCalledWith('Hiba történt a rendelés feldolgozásakor')
  })

  it('reports no success when the callable rejected', async () => {
    const user = userEvent.setup()
    completeOrderItemFn.mockRejectedValue(new Error('internal'))
    renderBoard(started())

    await user.click(screen.getByRole('button', { name: '✓ Kész' }))

    expect(toastSuccess).not.toHaveBeenCalled()
  })
})

describe('KanbanBoard — reversing a completed item', () => {
  const done = () => ({ readyItems: [barItem({ status: 'ready' })] })

  it('asks first and writes nothing yet', async () => {
    const user = userEvent.setup()
    renderBoard(done())

    await user.click(screen.getByRole('button', { name: 'Törlés' }))

    expect(screen.getByRole('heading', { name: 'Tétel törlése' })).toBeInTheDocument()
    expect(reverseOrderItemFn).not.toHaveBeenCalled()
  })

  it('cancels the item and restocks by default', async () => {
    const user = userEvent.setup()
    renderBoard(done())

    await user.click(screen.getByRole('button', { name: 'Törlés' }))
    // Scoped to the dialog: the card's own button carries the same label.
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Törlés' }))

    expect(reverseOrderItemFn).toHaveBeenCalledWith({
      orderId: 'o1',
      itemId: 'i1',
      target: 'cancelled',
      stock: 'restock',
    })
    expect(toastSuccess).toHaveBeenCalledWith('Mojito törölve, a készlet visszaírva')
  })

  it('logs a spilled drink as waste instead of restocking it', async () => {
    const user = userEvent.setup()
    renderBoard(done())

    await user.click(screen.getByRole('button', { name: 'Újrakészítés' }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('radio', { name: /Selejt/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Újrakészítés' }))

    expect(reverseOrderItemFn).toHaveBeenCalledWith({
      orderId: 'o1',
      itemId: 'i1',
      target: 'new',
      stock: 'waste',
    })
    expect(toastSuccess).toHaveBeenCalledWith('Mojito visszakerült a sorba, selejtként naplózva')
  })

  it('sends it back to the queue for a remake', async () => {
    const user = userEvent.setup()
    renderBoard(done())

    await user.click(screen.getByRole('button', { name: 'Újrakészítés' }))
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Újrakészítés' }),
    )

    expect(reverseOrderItemFn).toHaveBeenCalledWith({
      orderId: 'o1',
      itemId: 'i1',
      target: 'new',
      stock: 'restock',
    })
    expect(toastSuccess).toHaveBeenCalledWith(
      'Mojito visszakerült a sorba, a készlet visszaírva',
    )
  })

  it('does not move the card optimistically — useBarItems would never clear it', async () => {
    const user = userEvent.setup()
    renderBoard(done())

    await user.click(screen.getByRole('button', { name: 'Törlés' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Törlés' }))

    // A 'cancelled' item leaves the hook's result set entirely, so the reconcile
    // effect could never clear an overlay — the asymmetry with handleComplete is
    // deliberate and this pins it.
    expect(setItemStatusOptimistic).not.toHaveBeenCalled()
  })

  it('writes nothing when the prompt is dismissed', async () => {
    const user = userEvent.setup()
    renderBoard(done())

    await user.click(screen.getByRole('button', { name: 'Törlés' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Mégse' }))

    expect(reverseOrderItemFn).not.toHaveBeenCalled()
  })

  it('surfaces the reason when the reversal fails', async () => {
    const user = userEvent.setup()
    reverseOrderItemFn.mockRejectedValue(new Error('NOT_REVERSIBLE'))
    renderBoard(done())

    await user.click(screen.getByRole('button', { name: 'Törlés' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Törlés' }))

    expect(toastError).toHaveBeenCalledWith('A visszavezetés nem sikerült: NOT_REVERSIBLE')
  })
})
