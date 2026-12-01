/**
 * Coordinates keep the decimal point in every language: a comma next to the comma between
 * latitude and longitude would be ambiguous.
 */
export function formatCoord(n: number, digits = 4): string {
  return n.toFixed(digits)
}
