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

  const count = Math.ceil(ratePerMin / (perMachinePerMin * maxClock))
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
