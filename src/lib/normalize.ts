export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')      // drop urls
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')    // strip punctuation/emoji
    .replace(/\s+/g, ' ')
    .trim();
}

export interface Shingle {
  text: string;
  weight: number;
}

export function shingles(text: string): Shingle[] {
  const norm = normalize(text);
  const out: Shingle[] = [];
  
  // character 3-grams
  for (let i = 0; i + 3 <= norm.length; i++) {
    out.push({ text: norm.slice(i, i + 3), weight: 1.0 });
  }
  
  // character 4-grams
  for (let i = 0; i + 4 <= norm.length; i++) {
    out.push({ text: norm.slice(i, i + 4), weight: 2.0 });
  }
  
  return out;
}
