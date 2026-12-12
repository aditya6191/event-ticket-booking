/**
 * Converts a bigint for a JSON response (D28). Throws instead of sending a rounded number; the
 * error middleware turns that into a logged 500.
 */
export function toSafeNumber(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new RangeError(`Value ${value} is outside the safe JSON number range.`);
  }
  return Number(value);
}
