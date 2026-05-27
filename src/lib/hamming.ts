export function popcount64(x: bigint): number {
  let c = 0;
  let temp = x;
  while (temp > 0n) { 
    temp &= temp - 1n; 
    c++; 
  }
  return c;
}

export function hamming(a: bigint, b: bigint): number {
  return popcount64(a ^ b);
}

export function similarityPct(distance: number, bits = 64): number {
  return Math.round((100 * (bits - distance)) / bits);
}
