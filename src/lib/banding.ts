export const BANDS = 8;
export const BAND_BITS = 8;
const BAND_MASK = (1n << BigInt(BAND_BITS)) - 1n;

export function bandKeys(hash: bigint): string[] {
  const keys: string[] = [];
  for (let b = 0; b < BANDS; b++) {
    const val = (hash >> BigInt(b * BAND_BITS)) & BAND_MASK;
    keys.push(`${b}:${val.toString()}`);
  }
  return keys;
}
