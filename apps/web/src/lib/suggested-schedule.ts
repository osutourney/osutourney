const DAY = 86_400_000
const HOUR = 3_600_000

/**
 * Dates a first-time host can keep as they are: signups open at the next full hour and last two
 * weeks, and the tournament starts a week after they close.
 */
export function suggestedSchedule(now: Date = new Date()) {
  const opens = new Date(Math.ceil(now.getTime() / HOUR) * HOUR + HOUR)
  const closes = new Date(opens.getTime() + 14 * DAY)
  return { opens, closes, starts: new Date(closes.getTime() + 7 * DAY) }
}
