import { describe, expect, it } from 'vitest'
import {
  UNITS_FOR_BASE,
  convertFromBaseUnit,
  convertToBaseUnit,
  defaultDisplayUnit,
} from './units'

describe('convertToBaseUnit', () => {
  it('cl → ml: 4 cl = 40 ml', () => expect(convertToBaseUnit(4, 'cl')).toBe(40))
  it('cl → ml: 0.5 cl = 5 ml', () => expect(convertToBaseUnit(0.5, 'cl')).toBe(5))
  it('dl → ml: 1.5 dl = 150 ml', () => expect(convertToBaseUnit(1.5, 'dl')).toBe(150))
  it('dl → ml: 3 dl = 300 ml', () => expect(convertToBaseUnit(3, 'dl')).toBe(300))
  it('ml stays ml', () => expect(convertToBaseUnit(30, 'ml')).toBe(30))
  it('g stays g', () => expect(convertToBaseUnit(50, 'g')).toBe(50))
  it('db stays piece', () => expect(convertToBaseUnit(3, 'db')).toBe(3))
  it('rounds fractional ml', () => expect(convertToBaseUnit(1.4, 'ml')).toBe(1))
})

describe('convertFromBaseUnit', () => {
  it('40 ml as cl = 4', () => expect(convertFromBaseUnit(40, 'cl')).toBe(4))
  it('150 ml as dl = 1.5', () => expect(convertFromBaseUnit(150, 'dl')).toBe(1.5))
  it('30 ml as ml = 30', () => expect(convertFromBaseUnit(30, 'ml')).toBe(30))
  it('50 g stays 50', () => expect(convertFromBaseUnit(50, 'g')).toBe(50))
  it('2 db stays 2', () => expect(convertFromBaseUnit(2, 'db')).toBe(2))
})

describe('UNITS_FOR_BASE', () => {
  it('ml base has cl, dl, ml', () => {
    expect(UNITS_FOR_BASE.ml).toContain('cl')
    expect(UNITS_FOR_BASE.ml).toContain('dl')
    expect(UNITS_FOR_BASE.ml).toContain('ml')
  })
  it('g base only has g', () => expect(UNITS_FOR_BASE.g).toEqual(['g']))
  it('piece base only has db', () => expect(UNITS_FOR_BASE.piece).toEqual(['db']))
})

describe('defaultDisplayUnit', () => {
  it('ml → cl', () => expect(defaultDisplayUnit('ml')).toBe('cl'))
  it('g → g', () => expect(defaultDisplayUnit('g')).toBe('g'))
  it('piece → db', () => expect(defaultDisplayUnit('piece')).toBe('db'))
})
