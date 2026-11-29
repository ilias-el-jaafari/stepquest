/**
 * Tests must not depend on the machine's time zone or on today's date. The map's lighting follows the sun at the
 * map's place and `setClockOverride(13 * 60)` means 13:00 on the local day, so a CI runner in UTC drew a different
 * sky (and different golden frames) than a laptop in Madrid, and the low winter sun makes the date matter too.
 *
 * Every test file runs in the Europe/Madrid zone (`test.env.TZ` in vite.config.ts) with the clock moved to a fixed late-November day (the season
 * the goldens were approved in). The clock still ticks, so timeouts and polling work. A test that needs another
 * moment sets its own (`vi.useFakeTimers`, `vi.setSystemTime`).
 */

const RealDate = Date
const shift = RealDate.parse('2026-11-27T12:00:00+01:00') - RealDate.now()
const shifted = () => RealDate.now() + shift

class ShiftedDate extends RealDate {
  constructor(...args: unknown[]) {
    // @ts-expect-error: the spread matches one of the overloads at run time
    super(...(args.length === 0 ? [shifted()] : args))
  }
  static override now(): number {
    return shifted()
  }
}

globalThis.Date = ShiftedDate as DateConstructor
