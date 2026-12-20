import type { Machine } from './pack'

/** Identical machines running one recipe at the same clock speed. */
export type MachineGroup = { count: number; clock: number }

/**
 * Splits a target output rate across machines running one recipe, using as few
 * machines as `maxClock` allows, all at the same clock. Clock is a fraction:
 * 1 = 100 %, 2.5 = 250 %. Returns [] for a zero rate.
 *
 * Even underclocking draws less power than "all at 100 % plus one remainder":
 * power grows faster than linearly with clock.
 *
 * @param ratePerMin target output, items/min
 * @param perMachinePerMin output of one machine at 100 % clock, items/min
 * @param maxClock highest clock allowed (1 without power shards, up to 2.5 with)
 */
export function planMachines(
  ratePerMin: number,
  perMachinePerMin: number,
  maxClock = 1,
): MachineGroup[] {
  if (!(ratePerMin >= 0)) throw new Error(`Invalid target rate ${ratePerMin}`)
  if (!(perMachinePerMin > 0)) throw new Error(`Invalid machine rate ${perMachinePerMin}`)
  if (!(maxClock > 0)) throw new Error(`Invalid max clock ${maxClock}`)
  if (ratePerMin === 0) return []

  // the epsilon keeps a rate a hair over a whole count (the solver's tolerance: 1.000001
  // machines) from taking one more building
  const count = Math.max(1, Math.ceil(ratePerMin / (perMachinePerMin * maxClock) - 1e-5))
  return [{ count, clock: ratePerMin / (count * perMachinePerMin) }]
}

/**
 * Average power of a machine group, MW. A machine's draw grows with clock to the
 * power of its exponent (about 1.32 for production buildings).
 */
export const groupPowerMW = (
  group: MachineGroup,
  machine: { powerMW: number; powerExponent: number },
) => group.count * machine.powerMW * group.clock ** machine.powerExponent

/** One recipe's machines as built: count and clock, the power shards and somersloops in them, their draw in MW. */
export type Build = MachineGroup & { shards: number; sloops: number; powerMW: number }

/** A power shard per 50 % of clock above 100 %: three reach the game's 250 %. */
const SHARD_STEP = 0.5

/** How many of a building's somersloop slots `sloops` fill: whole ones, at most all. */
export const filled = (machine: Machine | undefined, sloops: number) =>
  Math.min(Math.max(0, Math.floor(sloops)), machine?.amplifier?.slots ?? 0)

/**
 * A building's output multiplier with `sloops` somersloops in it. Each slot adds an
 * equal share of the full boost, as in vanilla (1 of 2 slots: 1.5×); not checked for
 * SF+ buildings.
 */
export function boost(machine: Machine | undefined, sloops: number): number {
  const amp = machine?.amplifier
  const n = filled(machine, sloops)
  return amp && n ? 1 + ((amp.multiplier - 1) * n) / amp.slots : 1
}

/** `maxClock` within the building's own clock range. */
export const clockOf = (machine: Machine | undefined, maxClock: number) =>
  Math.max(machine?.clockMin ?? 0.01, Math.min(maxClock, machine?.clockMax ?? 1))

/**
 * Lays out `machines` (fractional, at 100 % clock) as buildings: as few as `maxClock`
 * allows, within the building's own range, or exactly `count` of them, clocked to
 * share the work. `sloops` go in each building; the extra output must already be in
 * the recipe's rates.
 */
export function buildOf(
  machines: number,
  machine: Machine | undefined,
  maxClock: number,
  sloops: number,
  count?: number,
): Build {
  const group =
    count && machines > 0
      ? { count, clock: machines / count }
      : planMachines(machines, 1, clockOf(machine, maxClock))[0]
  if (!group) return { count: 0, clock: 0, shards: 0, sloops: 0, powerMW: 0 }
  const n = filled(machine, sloops)
  // the epsilon keeps a clock a hair above a step (a fixed count runs right at its max)
  // from solver tolerance off the shard count
  const shards = Math.max(0, Math.ceil((group.clock - 1) / SHARD_STEP - 1e-6))
  const draw = machine && machine.powerMW > 0 ? groupPowerMW(group, machine) : 0
  return {
    ...group,
    shards: group.count * shards,
    sloops: group.count * n,
    // power grows with the boost to the amplifier's exponent: 2× output draws 4× (vanilla)
    powerMW: draw * boost(machine, n) ** (machine?.amplifier?.powerExponent ?? 1),
  }
}
