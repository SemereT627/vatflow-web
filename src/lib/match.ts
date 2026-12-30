/** Finds which product a name on a receipt means, allowing for misspellings. */

export type NameDecision = { name: string; product_id: string | null; is_same: boolean };
export type Named = { id: string; name: string };
export type Match<P> = { product: P; certain: boolean };

/** Above this, two names are worth asking the admin about ("Adhesive" and "Adesive" score 0.88). */
const LOOKS_ALIKE = 0.75;

/** Same rule as name_key() in the database. */
export const nameKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

/** Amharic letters that sound the same are used interchangeably; each row is 7-8 characters long. */
const SAME_SOUND: [from: number, to: number][] = [
  [0x1210, 0x1200], // ሐ, ሀ
  [0x1280, 0x1200], // ኀ, ሀ
  [0x1220, 0x1230], // ሠ, ሰ
  [0x12d0, 0x12a0], // ዐ, አ
  [0x1340, 0x1338], // ፀ, ጸ
];

function plain(name: string): string {
  return nameKey(name)
    .replace(/[\u1200-\u137f]/g, (char) => {
      const code = char.charCodeAt(0);
      const row = SAME_SOUND.find(([from]) => code >= from && code < from + 7);
      return row ? String.fromCharCode(code - row[0] + row[1]) : char;
    })
    .replace(/[^\p{L}\p{N}.]+/gu, " ")
    .trim();
}

/** Letters to insert, remove or change to turn a into b (Levenshtein). */
function edits(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

function closeness(a: string, b: string): number {
  const longest = Math.max(a.length, b.length);
  // Too different in length to pass: skip the slow part.
  if (longest === 0 || 1 - Math.abs(a.length - b.length) / longest <= LOOKS_ALIKE) return 0;
  return 1 - edits(a, b) / longest;
}

/** 0 (unrelated) to 1 (same). Word order and spacing don't matter. */
export function similarity(first: string, second: string): number {
  const a = plain(first);
  const b = plain(second);
  // "Pipe 20mm" and "Pipe 25mm" are one character apart but never the same item.
  const numbers = (s: string) => (s.match(/\d+(\.\d+)?/g) ?? []).sort().join(" ");
  if (numbers(a) && numbers(b) && numbers(a) !== numbers(b)) return 0;
  const words = (s: string) => s.split(" ").sort().join(" ");
  return Math.max(closeness(words(a), words(b)), closeness(a.replaceAll(" ", ""), b.replaceAll(" ", "")));
}

/**
 * certain: the admin decided it before, or the name is exactly the product's.
 * Otherwise the best look-alike, which is only ever a suggestion.
 */
export function findMatch<P extends Named>(name: string, products: P[], decisions: NameDecision[]): Match<P> | null {
  const key = nameKey(name);
  if (!key) return null;
  const decided = decisions.filter((d) => nameKey(d.name) === key);
  const same = decided.find((d) => d.is_same);
  const known = products.find((p) => p.id === same?.product_id) ?? products.find((p) => nameKey(p.name) === key);
  if (known) return { product: known, certain: true };

  const rejected = new Set(decided.map((d) => d.product_id));
  let best: P | null = null;
  let bestScore = LOOKS_ALIKE;
  for (const p of products) {
    if (rejected.has(p.id)) continue;
    const score = similarity(name, p.name);
    if (score > bestScore) [best, bestScore] = [p, score];
  }
  return best && { product: best, certain: false };
}

/** Products that may be one item entered twice, most alike first. */
// ponytail: compares every pair, fine to about 1000 products; index by first letters if it gets slow.
export function findDuplicates<P extends Named & { unit_of_measure: string }>(
  products: P[],
  decisions: NameDecision[],
): [P, P][] {
  const apart = new Set(decisions.filter((d) => !d.is_same).map((d) => `${nameKey(d.name)}|${d.product_id}`));
  const pairs: { pair: [P, P]; score: number }[] = [];
  products.forEach((a, i) => {
    for (const b of products.slice(i + 1)) {
      if (a.unit_of_measure !== b.unit_of_measure) continue;
      if (apart.has(`${nameKey(a.name)}|${b.id}`) || apart.has(`${nameKey(b.name)}|${a.id}`)) continue;
      const score = similarity(a.name, b.name);
      if (score > LOOKS_ALIKE) pairs.push({ pair: [a, b], score });
    }
  });
  return pairs.sort((x, y) => y.score - x.score).map((p) => p.pair);
}
