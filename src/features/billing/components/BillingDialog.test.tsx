import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BillingDialog } from './BillingDialog'
import { formatHuf } from '@/lib/format'
import type { Bill, OrderItem } from '@shared/types/firestore'

// See src/test-firebase.ts: the real init module attaches emulator hosts at import.
vi.mock('@/lib/firebase/init', () => import('@/test-firebase'))

const mockUseBills = vi.fn()
const mockUseSettings = vi.fn()
const createBill = vi.fn()
const releaseBill = vi.fn()
const settleBill = vi.fn()
const toastSuccess = vi.fn()
const toastError = vi.fn()

vi.mock('../hooks/useBills', () => ({ useBills: (orderId: string) => mockUseBills(orderId) }))
vi.mock('@/features/settings', () => ({ useSettings: () => mockUseSettings() }))
vi.mock('../api', () => ({
  createBill: (...a: unknown[]) => createBill(...a),
  releaseBill: (...a: unknown[]) => releaseBill(...a),
  settleBill: (...a: unknown[]) => settleBill(...a),
}))
vi.mock('sonner', () => ({
  toast: { success: (...a: unknown[]) => toastSuccess(...a), error: (...a: unknown[]) => toastError(...a) },
}))

// ../utils and @shared/lib/currency stay real on purpose: the arithmetic is
// already covered by billing.test.ts, and what this suite is about is whether the
// screen binds a selection to the right numbers and the right call.

function served(overrides: Partial<OrderItem> = {}): OrderItem {
  return {
    id: 'i1',
    productId: 'p1',
    productNameSnapshot: 'Mojito',
    priceHufSnapshot: 1500,
    quantity: 2,
    status: 'served',
    createdAt: null as never,
    completedAt: null,
    ...overrides,
  }
}

function bill(overrides: Partial<Bill> = {}): Bill {
  return {
    id: 'b1',
    tableId: 't1',
    orderId: 'o1',
    itemIds: ['i1'],
    totalHuf: 3000,
    tipHuf: 0,
    paid: false,
    paidAt: null,
    createdAt: null as never,
    ...overrides,
  }
}

const onOrderClosed = vi.fn()

function renderDialog({
  servedItems = [served()],
  bills = [] as Bill[],
  eurRateHuf = null as number | null,
} = {}) {
  mockUseBills.mockReturnValue({ bills })
  mockUseSettings.mockReturnValue({
    settings: eurRateHuf === null ? null : { id: 'general', eurRateHuf, updatedAt: null },
  })

  return render(
    <BillingDialog
      open
      onOpenChange={() => {}}
      orderId="o1"
      tableId="t1"
      servedItems={servedItems}
      onOrderClosed={onOrderClosed}
    />,
  )
}

/** The create button, whose label is the running selection total. */
function createButton() {
  return screen.getByRole('button', { name: /Új számla|Jelöljön ki tételeket|Létrehozás…/ })
}

beforeEach(() => {
  vi.clearAllMocks()
  createBill.mockResolvedValue('b-new')
  releaseBill.mockResolvedValue(undefined)
  settleBill.mockResolvedValue(undefined)
})

describe('BillingDialog — the selection', () => {
  it('opens with nothing selected and the button inert', () => {
    renderDialog()

    expect(screen.getByRole('heading', { name: 'Számlázás' })).toBeInTheDocument()
    expect(screen.getByText('0 / 2')).toBeInTheDocument()
    const button = screen.getByRole('button', { name: 'Jelöljön ki tételeket' })
    expect(button).toBeDisabled()
  })

  it('shows the served total in the header', () => {
    renderDialog({ servedItems: [served({ quantity: 2 }), served({ id: 'i2', productId: 'p2', productNameSnapshot: 'Espresso', priceHufSnapshot: 600, quantity: 1 })] })

    // 2 × 1500 + 1 × 600 = 3600
    expect(screen.getByText(formatHuf(3600))).toBeInTheDocument()
  })

  it('tracks the total as units are added', async () => {
    const user = userEvent.setup()
    renderDialog()

    await user.click(screen.getByRole('button', { name: 'Eggyel több' }))
    expect(createButton()).toHaveTextContent(`Új számla — ${formatHuf(1500)}`)

    await user.click(screen.getByRole('button', { name: 'Eggyel több' }))
    expect(createButton()).toHaveTextContent(`Új számla — ${formatHuf(3000)}`)
  })

  it('stops at the available quantity', async () => {
    const user = userEvent.setup()
    renderDialog()

    await user.click(screen.getByRole('button', { name: 'Eggyel több' }))
    await user.click(screen.getByRole('button', { name: 'Eggyel több' }))

    expect(screen.getByText('2 / 2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Eggyel több' })).toBeDisabled()
  })

  it('takes everything with "Összes"', async () => {
    const user = userEvent.setup()
    renderDialog({
      servedItems: [served(), served({ id: 'i2', productId: 'p2', productNameSnapshot: 'Espresso', priceHufSnapshot: 600, quantity: 1 })],
    })

    await user.click(screen.getByRole('button', { name: 'Összes' }))

    // 2 × 1500 + 1 × 600 = 3600
    expect(createButton()).toHaveTextContent(`Új számla — ${formatHuf(3600)}`)
  })

  it('"Törlés" appears only with a selection, and empties it', async () => {
    const user = userEvent.setup()
    renderDialog()

    expect(screen.queryByRole('button', { name: 'Törlés' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Összes' }))
    await user.click(screen.getByRole('button', { name: 'Törlés' }))

    expect(screen.getByRole('button', { name: 'Jelöljön ki tételeket' })).toBeDisabled()
  })

  it('a row toggles between none and all of its units', async () => {
    const user = userEvent.setup()
    renderDialog()

    await user.click(screen.getByRole('button', { name: 'Mojito' }))
    expect(screen.getByText('2 / 2')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Mojito' }))
    expect(screen.getByText('0 / 2')).toBeInTheDocument()
  })

  it('merges split docs of the same product into one row', () => {
    // Two docs, same product and snapshot price — a bill split leaves this shape.
    renderDialog({ servedItems: [served({ quantity: 2 }), served({ id: 'i2', quantity: 1 })] })

    expect(screen.getByText('0 / 3')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Mojito' })).toHaveLength(1)
  })
})

describe('BillingDialog — creating the bill', () => {
  it('sends the table, the order and the selected quantity', async () => {
    const user = userEvent.setup()
    renderDialog()

    await user.click(screen.getByRole('button', { name: 'Eggyel több' }))
    await user.click(createButton())

    expect(createBill).toHaveBeenCalledTimes(1)
    const [tableId, orderId, selections] = createBill.mock.calls[0]
    expect(tableId).toBe('t1')
    expect(orderId).toBe('o1')
    expect(selections).toHaveLength(1)
    expect(selections[0].quantity).toBe(1)
    expect(selections[0].group.key).toBe('p1:1500')
  })

  it('leaves unselected groups out of the call', async () => {
    const user = userEvent.setup()
    renderDialog({
      servedItems: [served(), served({ id: 'i2', productId: 'p2', productNameSnapshot: 'Espresso', priceHufSnapshot: 600, quantity: 1 })],
    })

    // Only the Espresso row.
    await user.click(screen.getByRole('button', { name: 'Espresso' }))
    await user.click(createButton())

    const selections = createBill.mock.calls[0][2]
    expect(selections).toHaveLength(1)
    expect(selections[0].group.productId).toBe('p2')
  })

  it('clears the selection after a successful create', async () => {
    const user = userEvent.setup()
    renderDialog()

    await user.click(screen.getByRole('button', { name: 'Összes' }))
    await user.click(createButton())

    expect(toastSuccess).toHaveBeenCalledWith('Számla létrehozva')
    expect(screen.getByRole('button', { name: 'Jelöljön ki tételeket' })).toBeDisabled()
  })

  it('keeps the selection when the create fails', async () => {
    const user = userEvent.setup()
    createBill.mockRejectedValue(new Error('offline'))
    renderDialog()

    await user.click(screen.getByRole('button', { name: 'Összes' }))
    await user.click(createButton())

    expect(toastError).toHaveBeenCalledWith('Hiba a számla létrehozásakor')
    expect(createButton()).toHaveTextContent(`Új számla — ${formatHuf(3000)}`)
  })
})

describe('BillingDialog — the bills list', () => {
  it('numbers the bills in the order the hook returns them', () => {
    renderDialog({ bills: [bill(), bill({ id: 'b2', totalHuf: 600 })] })

    expect(screen.getByText('1. számla')).toBeInTheDocument()
    expect(screen.getByText('2. számla')).toBeInTheDocument()
  })

  it('pays a bill with the tip that was picked', async () => {
    const user = userEvent.setup()
    renderDialog({ bills: [bill({ totalHuf: 3000 })] })

    await user.click(screen.getByRole('button', { name: '10%' }))
    await user.click(screen.getByRole('button', { name: /Fizetve —/ }))

    expect(settleBill).toHaveBeenCalledWith('b1', 300, {
      currency: 'HUF',
      paidAmountMinor: 3300,
      eurRateHuf: null,
    })
  })

  it('shows a settled bill as paid instead of payable', () => {
    renderDialog({ servedItems: [], bills: [bill({ paid: true })] })

    expect(screen.getByText('Fizetve ✓')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Fizetve —/ })).not.toBeInTheDocument()
  })

  it('names a stale total rather than blaming the payment', async () => {
    const user = userEvent.setup()
    settleBill.mockRejectedValue(new Error('BILL_TOTAL_MISMATCH'))
    renderDialog({ bills: [bill()] })

    await user.click(screen.getByRole('button', { name: /Fizetve —/ }))

    expect(toastError).toHaveBeenCalledWith(
      'A számla összege nem egyezik a tételeivel. Oldd fel és állítsd ki újra.',
    )
  })

  it('releases a bill behind a confirmation', async () => {
    const user = userEvent.setup()
    renderDialog({ bills: [bill()] })

    await user.click(screen.getByRole('button', { name: 'Feloldás' }))
    expect(releaseBill).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Igen, feloldás' }))
    expect(releaseBill).toHaveBeenCalledWith('b1')
  })
})

describe('BillingDialog — paying in euro', () => {
  it('refuses the currency until the admin sets a rate', () => {
    renderDialog({ bills: [bill()] })

    const euro = screen.getByRole('button', { name: 'Euró' })
    expect(euro).toBeDisabled()
    expect(euro).toHaveAttribute('title', 'Nincs beállított euró árfolyam')
    expect(screen.getByText(/Euró árfolyam nincs beállítva/)).toBeInTheDocument()
  })

  it('converts the gross total once the rate exists', async () => {
    const user = userEvent.setup()
    renderDialog({ bills: [bill({ totalHuf: 4000 })], eurRateHuf: 400 })

    await user.click(screen.getByRole('button', { name: 'Euró' }))
    await user.click(screen.getByRole('button', { name: /Fizetve —/ }))

    // 4000 Ft at 400 Ft/€ = 10.00 €, handed over as 1000 cents.
    expect(settleBill).toHaveBeenCalledWith('b1', 0, {
      currency: 'EUR',
      paidAmountMinor: 1000,
      eurRateHuf: 400,
    })
  })

  it('records the rate it used, not the rate at read time', async () => {
    const user = userEvent.setup()
    renderDialog({ bills: [bill({ totalHuf: 4000 })], eurRateHuf: 400 })

    await user.click(screen.getByRole('button', { name: 'Euró' }))
    await user.click(screen.getByRole('button', { name: /Fizetve —/ }))

    expect(settleBill.mock.calls[0][2].eurRateHuf).toBe(400)
  })
})

describe('BillingDialog — the empty and the finished state', () => {
  it('says there is nothing to bill yet', () => {
    renderDialog({ servedItems: [] })

    expect(screen.getByText('Még nincsenek kiszolgált tételek')).toBeInTheDocument()
  })

  it('closes the order when every item is billed and every bill is paid', () => {
    renderDialog({ servedItems: [], bills: [bill({ paid: true })] })

    expect(toastSuccess).toHaveBeenCalledWith('Minden számla fizetve — az asztal felszabadult')
    expect(onOrderClosed).toHaveBeenCalled()
  })

  it('does not close while an item is still unbilled', () => {
    renderDialog({ servedItems: [served()], bills: [bill({ paid: true })] })

    expect(onOrderClosed).not.toHaveBeenCalled()
  })

  it('does not close while a bill is still unpaid', () => {
    renderDialog({ servedItems: [], bills: [bill({ paid: false })] })

    expect(onOrderClosed).not.toHaveBeenCalled()
  })
})

describe('BillingDialog — the split that motivated all this', () => {
  it('takes a part of a line and leaves the rest for the next bill', async () => {
    const user = userEvent.setup()
    renderDialog({ servedItems: [served({ quantity: 3 })] })

    // Two of three Mojitos onto this bill.
    await user.click(screen.getByRole('button', { name: 'Eggyel több' }))
    await user.click(screen.getByRole('button', { name: 'Eggyel több' }))

    expect(screen.getByText('2 / 3')).toBeInTheDocument()
    expect(createButton()).toHaveTextContent(`Új számla — ${formatHuf(3000)}`)

    await user.click(createButton())

    const selections = createBill.mock.calls[0][2]
    expect(selections[0].quantity).toBe(2)
    expect(selections[0].group.totalQuantity).toBe(3)
  })

  it('a paid bill and an unbilled remainder coexist', () => {
    renderDialog({ servedItems: [served({ id: 'i2', quantity: 1 })], bills: [bill({ paid: true })] })

    // Still billable, so the order must stay open.
    expect(within(screen.getByRole('dialog')).getByText('0 / 1')).toBeInTheDocument()
    expect(screen.getByText('Fizetve ✓')).toBeInTheDocument()
    expect(onOrderClosed).not.toHaveBeenCalled()
  })
})
