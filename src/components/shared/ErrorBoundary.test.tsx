import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ErrorBoundary } from './ErrorBoundary'

function Boom(): React.ReactNode {
  throw new Error('szándékos teszthiba')
}

// The flag lives outside the component on purpose: a state update made during a
// render that then throws is discarded by React, so it cannot drive this.
let shouldThrow = true

function MaybeBoom() {
  if (shouldThrow) throw new Error('egyszeri teszthiba')
  return <p>Helyreállt</p>
}

describe('ErrorBoundary', () => {
  beforeEach(() => {
    // React logs every caught error itself; the boundary adds its own line.
    // Both are expected here and would otherwise drown the test output.
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders its children when nothing throws', () => {
    render(
      <ErrorBoundary>
        <p>Minden rendben</p>
      </ErrorBoundary>,
    )

    expect(screen.getByText('Minden rendben')).toBeInTheDocument()
  })

  it('renders the fallback instead of unmounting the tree', () => {
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    )

    expect(screen.getByRole('heading', { name: 'Hiba történt' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Újrapróbálom' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Kezdőlap' })).toHaveAttribute('href', '/')
  })

  it('logs the caught error', () => {
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    )

    const logged = vi.mocked(console.error).mock.calls.flat()
    expect(logged).toContainEqual(expect.objectContaining({ message: 'szándékos teszthiba' }))
  })

  it('re-renders the children after Újrapróbálom', async () => {
    const user = userEvent.setup()
    shouldThrow = true
    render(
      <ErrorBoundary>
        <MaybeBoom />
      </ErrorBoundary>,
    )

    expect(screen.getByRole('heading', { name: 'Hiba történt' })).toBeInTheDocument()

    // Whatever made the render fail is gone; the retry must now get through.
    shouldThrow = false
    await user.click(screen.getByRole('button', { name: 'Újrapróbálom' }))

    expect(screen.getByText('Helyreállt')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Hiba történt' })).not.toBeInTheDocument()
  })
})
