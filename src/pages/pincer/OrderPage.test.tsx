import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { OrderPage } from './OrderPage'
// Money assertions go through the formatter rather than a literal: Node's ICU
// gives "4800" where a browser gives "4 800", and the separator is not the subject.
import { formatHuf } from '@/lib/format'
import type { OrderItem, Product } from '@shared/types/firestore'

// See src/test-firebase.ts: the real init module attaches emulator hosts at import.
vi.mock('@/lib/firebase/init', () => import('@/test-firebase'))

// The feature barrels, not the Firestore SDK. Mocking the hooks is what keeps
// onSnapshot out of the test; mocking the mutations is what lets us assert on the
// arguments the screen sends, which is the actual contract of this page.
const mockUseProducts = vi.fn()
const mockUseOrderItems = vi.fn()
const addOrderItem = vi.fn()
const updateOrderItemQuantity = vi.fn()
const cancelOrderItem = vi.fn()
const serveOrderItem = vi.fn()
const cancelOrder = vi.fn()

vi.mock('@/features/products', () => ({ useProducts: () => mockUseProducts() }))
vi.mock('@/features/orders', () => ({
  useOrderItems: (orderId: string | null) => mockUseOrderItems(orderId),
  addOrderItem: (...args: unknown[]) => addOrderItem(...args),
  updateOrderItemQuantity: (...args: unknown[]) => updateOrderItemQuantity(...args),
  cancelOrderItem: (...args: unknown[]) => cancelOrderItem(...args),
  serveOrderItem: (...args: unknown[]) => serveOrderItem(...args),
  cancelOrder: (...args: unknown[]) => cancelOrder(...args),
}))
// Stubbed whole: BillingDialog subscribes to bills and settings of its own accord,
// and it has its own test.
vi.mock('@/features/billing', () => ({ BillingDialog: () => null }))
vi.mock('@/hooks/useFirestoreDoc', () => ({
  useFirestoreDoc: () => ({ data: { id: 't1', number: 4 }, loading: false, error: null }),
}))

const MOJITO: Product = {
  id: 'p1',
  name: 'Mojito',
  category: 'cocktail',
  priceHuf: 1500,
  active: true,
}
const ESPRESSO: Product = {
  id: 'p2',
  name: 'Espresso',
  category: 'coffee',
  priceHuf: 600,
  active: true,
}

function item(overrides: Partial<OrderItem> = {}): OrderItem {
  return {
    id: 'i1',
    productId: 'p1',
    productNameSnapshot: 'Mojito',
    priceHufSnapshot: 1500,
    quantity: 2,
    status: 'new',
    // The Timestamp type is irrelevant here and awkward to fake — same dodge the
    // logic suites use (src/features/bar/bar.test.ts).
    createdAt: null as never,
    completedAt: null,
    ...overrides,
  }
}

function renderOrderPage(items: OrderItem[] = [], products: Product[] = [MOJITO, ESPRESSO]) {
  mockUseProducts.mockReturnValue({ products, loading: false, error: null })
  mockUseOrderItems.mockReturnValue({ items, loading: false, error: null })

  return render(
    <MemoryRouter initialEntries={['/pincer/tables/t1/order/o1']}>
      <Routes>
        <Route path="/pincer/tables/:tableId/order/:orderId" element={<OrderPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

/**
 * The cart total, read from its own row. A bare getByText(formatHuf(n)) is
 * ambiguous: a single-line cart shows the same amount twice, once on the line and
 * once in the total.
 */
function cartTotal(): string {
  return screen.getByText('Összesen').parentElement!.textContent ?? ''
}

beforeEach(() => {
  vi.clearAllMocks()
  // Every mutation is called as a promise and `.catch`ed by the page.
  for (const fn of [addOrderItem, updateOrderItemQuantity, cancelOrderItem, serveOrderItem, cancelOrder]) {
    fn.mockResolvedValue(undefined)
  }
})

describe('OrderPage — adding an item', () => {
  it('sends the product, the quantity 1, and both ids', async () => {
    const user = userEvent.setup()
    renderOrderPage()

    await user.click(screen.getByRole('button', { name: /Mojito/ }))

    // The order of the arguments is the contract: a swapped orderId/tableId would
    // seat the wrong table and still look fine on screen.
    expect(addOrderItem).toHaveBeenCalledWith('o1', 't1', MOJITO, 1)
  })

  it('groups the menu by category and hides empty categories', () => {
    renderOrderPage()

    expect(screen.getByRole('heading', { name: 'Koktélok' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Kávék' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Sörök' })).not.toBeInTheDocument()
  })

  it('filters the menu by the search term', async () => {
    const user = userEvent.setup()
    renderOrderPage()

    await user.type(screen.getByPlaceholderText('Keresés a termékek között…'), 'espr')

    expect(screen.getByRole('button', { name: /Espresso/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Mojito/ })).not.toBeInTheDocument()
  })

  it('says so when nothing matches', async () => {
    const user = userEvent.setup()
    renderOrderPage()

    await user.type(screen.getByPlaceholderText('Keresés a termékek között…'), 'pálinka')

    expect(screen.getByText('Nincs találat')).toBeInTheDocument()
  })
})

describe('OrderPage — changing a quantity', () => {
  it('increments', async () => {
    const user = userEvent.setup()
    renderOrderPage([item({ quantity: 2 })])

    await user.click(screen.getByRole('button', { name: 'Mennyiség növelése' }))

    expect(updateOrderItemQuantity).toHaveBeenCalledWith('o1', 'i1', 3)
  })

  it('decrements', async () => {
    const user = userEvent.setup()
    renderOrderPage([item({ quantity: 2 })])

    await user.click(screen.getByRole('button', { name: 'Mennyiség csökkentése' }))

    expect(updateOrderItemQuantity).toHaveBeenCalledWith('o1', 'i1', 1)
  })

  it('offers the steppers only while the item is still new', () => {
    renderOrderPage([item({ status: 'in_progress' })])

    expect(screen.queryByRole('button', { name: 'Mennyiség növelése' })).not.toBeInTheDocument()
    expect(screen.getByText('×2')).toBeInTheDocument()
  })
})

describe('OrderPage — removing an item', () => {
  it('asks before dropping the last unit instead of writing quantity 0', async () => {
    const user = userEvent.setup()
    renderOrderPage([item({ quantity: 1 })])

    await user.click(screen.getByRole('button', { name: 'Mennyiség csökkentése' }))

    expect(screen.getByRole('heading', { name: 'Tétel lemondása' })).toBeInTheDocument()
    // The whole point of the prompt: no write has happened yet.
    expect(updateOrderItemQuantity).not.toHaveBeenCalled()
    expect(cancelOrderItem).not.toHaveBeenCalled()
  })

  it('cancels the item once confirmed', async () => {
    const user = userEvent.setup()
    renderOrderPage([item({ quantity: 1 })])

    await user.click(screen.getByRole('button', { name: 'Mennyiség csökkentése' }))
    await user.click(screen.getByRole('button', { name: 'Lemondás' }))

    expect(cancelOrderItem).toHaveBeenCalledWith('o1', 'i1')
  })

  it('writes nothing when the prompt is dismissed', async () => {
    const user = userEvent.setup()
    renderOrderPage([item({ quantity: 1 })])

    await user.click(screen.getByRole('button', { name: 'Mennyiség csökkentése' }))
    await user.click(screen.getByRole('button', { name: 'Mégse' }))

    expect(cancelOrderItem).not.toHaveBeenCalled()
  })

  it('leaves a cancelled item out of the cart and out of the total', () => {
    renderOrderPage([item(), item({ id: 'i2', quantity: 5, status: 'cancelled' })])

    expect(screen.getByRole('heading', { name: 'Rendelés — 1 tétel' })).toBeInTheDocument()
    // 2 × 1500, with the cancelled 5 × 1500 left out of both the list and the sum.
    expect(cartTotal()).toContain(formatHuf(3000))
    expect(screen.queryByText('×5')).not.toBeInTheDocument()
  })
})

describe('OrderPage — the cart total', () => {
  it('starts empty', () => {
    renderOrderPage()

    expect(screen.getByText('Még nincs tétel')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Rendelés — 0 tétel' })).toBeInTheDocument()
  })

  it('sums price × quantity across items', () => {
    renderOrderPage([item({ quantity: 2 }), item({ id: 'i2', priceHufSnapshot: 600, quantity: 3 })])

    // 2 × 1500 + 3 × 600 = 4800
    expect(cartTotal()).toContain(formatHuf(4800))
  })

  it('offers the bill only once something has been served', async () => {
    renderOrderPage([item({ status: 'new' })])
    expect(screen.queryByRole('button', { name: 'Számla kérése' })).not.toBeInTheDocument()

    renderOrderPage([item({ status: 'served' })])
    expect(await screen.findByRole('button', { name: 'Számla kérése' })).toBeInTheDocument()
  })

  it('serves a ready item', async () => {
    const user = userEvent.setup()
    renderOrderPage([item({ status: 'ready' })])

    await user.click(screen.getByRole('button', { name: 'Kihozva' }))

    expect(serveOrderItem).toHaveBeenCalledWith('o1', 'i1')
  })
})
