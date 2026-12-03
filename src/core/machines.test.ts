import { describe, expect, it } from 'vitest'
import { planMachines, type MachineGroup } from './machines'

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
