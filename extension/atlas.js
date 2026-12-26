// Position lookup. The map ships as 256 files, chosen by the title's hash, so
// looking up one article reads about 100 KB instead of the whole map.
//
// File: [n u32][h1 u32 x n, ascending][h2 u16 x n][x u16 x n][y u16 x n][region u16 x n]

export const WORLD = 65535;
export const SHARDS = 256;
const MIN_LINKS_TO_ESTIMATE = 3;

/** Two independent FNV-1a hashes of the title's UTF-8 bytes. */
export function hashTitle(title) {
  let a = 0x811c9dc5;
  let b = 0x9747b28c;
  for (const byte of new TextEncoder().encode(title)) {
    a = Math.imul(a ^ byte, 0x01000193);
    b = Math.imul(b ^ byte, 0x5bd1e995);
    b ^= b >>> 15;
  }
  a ^= a >>> 16;
  a = Math.imul(a, 0x85ebca6b);
  a ^= a >>> 13;
  return { h1: a >>> 0, h2: (b >>> 8) & 0xffff };
}

export const shardOf = (h1) => h1 >>> 24;

export function findInShard(buffer, { h1, h2 }) {
  const n = new DataView(buffer).getUint32(0, true);
  const keys = new Uint32Array(buffer, 4, n);
  const column = (i) => new Uint16Array(buffer, 4 + 4 * n + 2 * n * i, n);
  let low = 0;
  let high = n;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (keys[middle] < h1) low = middle + 1;
    else high = middle;
  }
  for (const checks = column(0); low < n && keys[low] === h1; low++) {
    if (checks[low] === h2) return { x: column(1)[low], y: column(2)[low], region: column(3)[low] };
  }
  return null;
}

async function lookUp(title) {
  const hash = hashTitle(title);
  const response = await fetch(chrome.runtime.getURL(`map/${shardOf(hash.h1)}.bin`));
  return findInShard(await response.arrayBuffer(), hash);
}

const median = (values) => values.sort((a, b) => a - b)[values.length >> 1];

/** Estimates a position inside the region that most of the linked articles share. */
export function estimatePlace(neighbors) {
  if (neighbors.length < MIN_LINKS_TO_ESTIMATE) return null;
  const byRegion = Map.groupBy(neighbors, (p) => p.region);
  const [region, members] = [...byRegion].reduce((best, next) => (next[1].length > best[1].length ? next : best));
  return { x: median(members.map((p) => p.x)), y: median(members.map((p) => p.y)), region };
}

/** @returns {Promise<import("./db.js").Place | null>} */
export async function placeArticle(title, links) {
  const exact = await lookUp(title);
  if (exact) return { ...exact, source: "map" };
  const neighbors = (await Promise.all(links.map(lookUp))).filter(Boolean);
  const estimate = estimatePlace(neighbors);
  return estimate && { ...estimate, source: "links" };
}
