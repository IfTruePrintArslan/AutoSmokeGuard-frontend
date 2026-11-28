// Pure helpers for the dashboard greeting. Kept free of React and Date so the
// hour boundaries can be unit-tested directly.

/**
 * Time-of-day greeting for a local hour (0-23).
 * Morning: 00:00-11:59, afternoon: 12:00-17:59, evening: 18:00-23:59.
 * @param {number} hour
 * @returns {'Good morning'|'Good afternoon'|'Good evening'}
 */
export function timeOfDayGreeting(hour) {
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

/**
 * Full greeting line. An empty or missing name yields just the greeting,
 * with no dangling comma.
 * @param {number} hour
 * @param {string} [firstName]
 */
export function greetingLine(hour, firstName) {
  const name = typeof firstName === 'string' ? firstName.trim() : ''
  const greeting = timeOfDayGreeting(hour)
  return name ? `${greeting}, ${name}` : greeting
}
