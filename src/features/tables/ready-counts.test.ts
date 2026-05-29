import { describe, expect, it } from 'vitest'
import { buildReadyCounts } from './hooks/useReadyItemsByTable'

describe('buildReadyCounts', () => {
  it('returns empty object when no ready items', () => {
    expect(buildReadyCounts([], {})).toEqual({})
  })

  it('counts one ready item per table', () => {
    const orderTableMap = { 'order-1': 'table-1', 'order-2': 'table-2' }
    const ordIds = ['order-1', 'order-2']
    expect(buildReadyCounts(ordIds, orderTableMap)).toEqual({
      'table-1': 1,
      'table-2': 1,
    })
  })

  it('accumulates multiple ready items for the same table', () => {
    const orderTableMap = { 'order-1': 'table-1' }
    // Three items from the same order → same table
    const ordIds = ['order-1', 'order-1', 'order-1']
    expect(buildReadyCounts(ordIds, orderTableMap)).toEqual({ 'table-1': 3 })
  })

  it('ignores items whose order is not in the map', () => {
    const orderTableMap = { 'order-1': 'table-1' }
    const ordIds = ['order-1', 'order-unknown']
    expect(buildReadyCounts(ordIds, orderTableMap)).toEqual({ 'table-1': 1 })
  })

  it('handles items from multiple orders mapping to the same table', () => {
    const orderTableMap = {
      'order-1': 'table-3',
      'order-2': 'table-3',
      'order-3': 'table-5',
    }
    const ordIds = ['order-1', 'order-1', 'order-2', 'order-3']
    expect(buildReadyCounts(ordIds, orderTableMap)).toEqual({
      'table-3': 3,
      'table-5': 1,
    })
  })
})
