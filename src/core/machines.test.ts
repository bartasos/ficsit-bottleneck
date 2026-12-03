import { describe, expect, it } from 'vitest'
import { boost, buildOf, groupPowerMW, planMachines, type MachineGroup } from './machines'
import type { Machine } from './pack'

const output = (groups: MachineGroup[], perMachine: number) =>
  groups.reduce((sum, g) => sum + g.count * g.clock * perMachine, 0)
const machineCount = (groups: MachineGroup[]) => groups.reduce((sum, g) => sum + g.count, 0)

describe('planMachines', () => {
  // [ratePerMin, perMachinePerMin, maxClock]
  const cases: [number, number, number][] = [
    [60, 30, 1], // divides evenly
    [45, 30, 1], // 1.5 machines
    [100, 30, 1], // 3.33 machines
    [75, 30, 2.5], // one machine at full overclock
    [100, 30, 2.5], // 1.33 overclocked machines
    [0.5, 30, 1], // tiny rate
  ]

  it.each(cases)('rate %d with %d/machine, max clock %d', (rate, perMachine, maxClock) => {
    const groups = planMachines(rate, perMachine, maxClock)

    expect(output(groups, perMachine)).toBeCloseTo(rate, 3)
    expect(machineCount(groups)).toBe(Math.ceil(rate / (perMachine * maxClock)))
    for (const g of groups) {
      expect(Number.isInteger(g.count) && g.count > 0).toBe(true)
      expect(g.clock).toBeGreaterThan(0)
      expect(g.clock).toBeLessThanOrEqual(maxClock)
    }
  })

  it('returns no machines for a zero rate', () => {
    expect(planMachines(0, 30)).toEqual([])
  })

  it('rejects invalid input', () => {
    expect(() => planMachines(-1, 30)).toThrow()
    expect(() => planMachines(60, 0)).toThrow()
    expect(() => planMachines(NaN, 30)).toThrow()
  })
})

describe('groupPowerMW', () => {
  it('scales each machine by clock to the power exponent', () => {
    const constructor = { powerMW: 4, powerExponent: 1.321928 }
    expect(groupPowerMW({ count: 3, clock: 1 }, constructor)).toBe(12)
    expect(groupPowerMW({ count: 1, clock: 2.5 }, constructor)).toBeCloseTo(4 * 3.3578, 3)
    expect(groupPowerMW({ count: 2, clock: 0.5 }, constructor)).toBeCloseTo(8 * 0.4, 3)
  })
})

describe('buildOf', () => {
  const machine: Machine = {
    id: 'm',
    name: 'Assembler',
    icon: null,
    clockMin: 0.01,
    clockMax: 2.5,
    powerMW: 15,
    powerExponent: 1,
    cost: [],
    amplifier: { slots: 2, multiplier: 2, powerExponent: 2 },
    mod: 'Test',
  }

  it('builds whole machines at 100 % without shards', () => {
    expect(buildOf(2.5, machine, 1, 0)).toEqual({
      count: 3,
      clock: 2.5 / 3,
      shards: 0,
      sloops: 0,
      powerMW: 37.5,
    })
  })

  it('takes a power shard per 50 % above 100 %', () => {
    expect(buildOf(2.5, machine, 2.5, 0)).toMatchObject({ count: 1, clock: 2.5, shards: 3 })
    expect(buildOf(3, machine, 2, 0)).toMatchObject({ count: 2, clock: 1.5, shards: 2 })
    expect(buildOf(2, machine, 2, 0)).toMatchObject({ count: 1, clock: 2, shards: 2 })
  })

  it('stays within the building’s own range', () => {
    expect(buildOf(2, { ...machine, clockMax: 1 }, 2.5, 0)).toMatchObject({
      count: 2,
      shards: 0,
    })
  })

  it('underclocks to a clock below 100 %, with more buildings', () => {
    expect(buildOf(2.5, machine, 0.5, 0)).toMatchObject({ count: 5, clock: 0.5, shards: 0 })
  })

  it('builds exactly a fixed count, clocked to share the work', () => {
    expect(buildOf(2, machine, 1, 0, 4)).toMatchObject({ count: 4, clock: 0.5, shards: 0 })
    expect(buildOf(3, machine, 2, 1, 2)).toMatchObject({
      count: 2,
      clock: 1.5,
      shards: 2,
      sloops: 2,
    })
  })

  it('counts somersloops and their power only where the building has slots', () => {
    expect(buildOf(2, machine, 1, 2)).toMatchObject({ count: 2, sloops: 4, powerMW: 120 })
    expect(buildOf(2, machine, 1, 9)).toMatchObject({ sloops: 4, powerMW: 120 })
    expect(buildOf(2, { ...machine, amplifier: null }, 1, 2)).toMatchObject({
      sloops: 0,
      powerMW: 30,
    })
  })

  it('fills slots partly: each one adds an equal share of the boost', () => {
    expect(boost(machine, 1)).toBe(1.5)
    expect(buildOf(2, machine, 1, 1)).toMatchObject({ sloops: 2, powerMW: 30 * 1.5 ** 2 })
  })
})
