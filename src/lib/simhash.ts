import { shingles } from './normalize.js';

const MASK64 = (1n << 64n) - 1n;
const FNV_OFFSET = 14695981039346656037n;
const FNV_PRIME = 1099511628211n;

function fnv1a64(s: string): bigint {
  let h = FNV_OFFSET;
  for (let i = 0; i < s.length; i++) {
    h ^= BigInt(s.charCodeAt(i));
    h = (h * FNV_PRIME) & MASK64;
  }
  return h;
}

export function simhash(text: string): bigint {
  const weights = new Map<string, number>();
  for (const s of shingles(text)) {
    weights.set(s.text, (weights.get(s.text) ?? 0) + s.weight);
  }

  const v = new Array<number>(64).fill(0);
  for (const [s, w] of weights) {
    const h = fnv1a64(s);
    for (let i = 0; i < 64; i++) {
      if ((h >> BigInt(i)) & 1n) v[i] += w;
      else v[i] -= w;
    }
  }
  let out = 0n;
  for (let i = 0; i < 64; i++) if (v[i] > 0) out |= (1n << BigInt(i));
  return out;
}
