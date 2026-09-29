import { useEffect, useRef, useState } from 'react'
import { Rnd } from 'react-rnd'
import { ErrorState } from '@/components/shared/ErrorState'
import { updateTableLayout } from '../api'
import { useTables } from '../hooks/useTables'
import { TableShape } from './TableShape'
import type { Table } from '@shared/types/firestore'

// Logical canvas dimensions — all stored positions are in this coordinate space
export const CANVAS_W = 1000
export const CANVAS_H = 700

// Default size for newly placed / un-positioned tables
const DEFAULT_W = 90
const DEFAULT_H = 90

// Smallest allowed render scale — see the measure() comment below
const MIN_SCALE = 0.45

/**
 * Assign a default position for tables that have no x/y stored.
 * Simple left-to-right, top-to-bottom grid.
 */
function defaultPosition(index: number): { x: number; y: number } {
  const cols = Math.floor(CANVAS_W / (DEFAULT_W + 20))
  const col = index % cols
  const row = Math.floor(index / cols)
  return {
    x: 20 + col * (DEFAULT_W + 20),
    y: 20 + row * (DEFAULT_H + 20),
  }
}

interface Props {
  editable?: boolean
  readyCounts?: Record<string, number>
  onSelectTable?: (table: Table) => void
}

export function FloorPlan({ editable = false, readyCounts = {}, onSelectTable }: Props) {
  const { tables, loading, error } = useTables()
  const containerRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  // Track whether the current Rnd drag actually moved — prevents click firing after drag
  const didDragRef = useRef(false)

  // Scale the logical canvas to fill available width AND height
  useEffect(() => {
    function measure() {
      if (!containerRef.current) return
      const rect = containerRef.current.getBoundingClientRect()
      const availH = window.innerHeight - rect.top - 32
      const s = Math.min(rect.width / CANVAS_W, availH / CANVAS_H)
      // Floor of 0.45 keeps a default 90px table at ~40px — below that the
      // shapes stop being tappable on a tablet. Smaller viewports scroll the
      // canvas instead of shrinking it further.
      setScale(Math.max(MIN_SCALE, Math.min(s, 2)))
    }
    measure()
    const ro = new ResizeObserver(measure)
    if (containerRef.current) ro.observe(containerRef.current)
    window.addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])

  if (error) {
    return <ErrorState message="Az alaprajz nem tölthető be." error={error} />
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-xl border bg-muted/30 p-8 text-sm text-muted-foreground">
        Alaprajz betöltése…
      </div>
    )
  }

  if (tables.length === 0) {
    return (
      <div className="flex items-center justify-center rounded-xl border bg-muted/30 p-8 text-sm text-muted-foreground">
        Nincsenek asztalok.
      </div>
    )
  }

  const scaledW = CANVAS_W * scale
  const scaledH = CANVAS_H * scale

  return (
    // Outer div sizes exactly to the scaled canvas so there is no empty gap
    <div ref={containerRef} className="w-full rounded-xl border bg-muted/20 overflow-auto">
      <div style={{ width: scaledW, height: scaledH, position: 'relative' }}>
        {/* Logical canvas scaled inside */}
        <div
          style={{
            width: CANVAS_W,
            height: CANVAS_H,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            position: 'absolute',
            top: 0,
            left: 0,
          }}
        >
          {/* Room grid background */}
          <svg
            width={CANVAS_W}
            height={CANVAS_H}
            className="pointer-events-none absolute inset-0"
            aria-hidden
          >
            <defs>
              <pattern id="fp-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                <path d="M 40 0 L 0 0 0 40" fill="none" stroke="currentColor" strokeWidth="0.5" className="text-border" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#fp-grid)" />
          </svg>

          {tables.map((table, i) => {
            const pos = defaultPosition(i)
            const x = table.x ?? pos.x
            const y = table.y ?? pos.y
            const w = table.width ?? DEFAULT_W
            const h = table.height ?? DEFAULT_H

            if (editable) {
              return (
                <Rnd
                  key={table.id}
                  bounds="parent"
                  scale={scale}
                  position={{ x, y }}
                  size={{ width: w, height: h }}
                  minWidth={60}
                  minHeight={60}
                  onDragStart={() => { didDragRef.current = false }}
                  onDrag={() => { didDragRef.current = true }}
                  onDragStop={(_e, d) => {
                    void updateTableLayout(table.id, { x: d.x, y: d.y, width: w, height: h })
                  }}
                  onResizeStop={(_e, _dir, ref, _delta, pos2) => {
                    void updateTableLayout(table.id, {
                      x: pos2.x,
                      y: pos2.y,
                      width: parseInt(ref.style.width),
                      height: parseInt(ref.style.height),
                    })
                  }}
                  enableResizing={table.shape !== 'circle' ? undefined : {
                    // For circles keep aspect ratio by only allowing corner handles
                    top: false, right: false, bottom: false, left: false,
                    topRight: true, bottomRight: true, bottomLeft: true, topLeft: true,
                  }}
                >
                  <TableShape
                    table={table}
                    readyCount={readyCounts[table.id]}
                    asDiv
                    fill
                    onClick={() => {
                      // Suppress click when the user just finished dragging
                      if (didDragRef.current) {
                        didDragRef.current = false
                        return
                      }
                      onSelectTable?.(table)
                    }}
                  />
                </Rnd>
              )
            }

            // Read-only view: absolutely positioned divs
            return (
              <div
                key={table.id}
                style={{ position: 'absolute', left: x, top: y, width: w, height: h }}
              >
                <TableShape
                  table={table}
                  readyCount={readyCounts[table.id]}
                  asDiv={!onSelectTable}
                  fill
                  onClick={() => onSelectTable?.(table)}
                />
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
