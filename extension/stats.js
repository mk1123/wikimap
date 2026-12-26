export const BRIGHT_SECONDS = 30;

/**
 * One entry per article, with its visits added up.
 * @returns {{title: string, topics: string[] | null, place: import("./db.js").Place | null, links: string[],
 *   seconds: number, visits: number, firstAt: number, lastAt: number}[]}
 */
export function summarize({ articles, visits }) {
  const byTitle = Map.groupBy(visits, (visit) => visit.title);
  return articles
    .filter((article) => byTitle.has(article.title))
    .map((article) => {
      const own = byTitle.get(article.title);
      const times = own.map((visit) => visit.startedAt);
      return {
        ...article,
        visits: own.length,
        seconds: own.reduce((sum, visit) => sum + visit.seconds, 0),
        firstAt: Math.min(...times),
        lastAt: Math.max(...times),
      };
    });
}

/** Pairs of read articles where one links to the other. `clicked` means the user followed that link. */
export function connections(articles, visits) {
  const read = new Set(articles.map((article) => article.title));
  const pairs = new Map();
  const add = (from, to, clicked) => {
    if (from === to || !read.has(from) || !read.has(to)) return;
    const key = [from, to].sort().join("\n");
    pairs.set(key, { from, to, clicked: clicked || (pairs.get(key)?.clicked ?? false) });
  };
  for (const article of articles) for (const target of article.links) add(article.title, target, false);
  for (const visit of visits) if (visit.from) add(visit.from, visit.title, true);
  return [...pairs.values()];
}

/** Article counts per topic, largest first. An article can have several topics. */
export function countTopics(articles) {
  const counts = new Map();
  for (const article of articles) {
    for (const topic of article.topics ?? []) {
      // Wikipedia marks its umbrella topics with "*", for example "Culture.Media.Media*".
      if (topic.endsWith("*")) continue;
      counts.set(topic, (counts.get(topic) ?? 0) + 1);
    }
  }
  return [...counts]
    .map(([topic, count]) => ({ topic, name: topic.split(".").at(-1).replaceAll("_", " "), count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Groups of read articles joined by links, largest first. Named after the best connected article. */
export function findClusters(articles, links, minSize = 3) {
  const neighbors = new Map(articles.map((article) => [article.title, new Set()]));
  for (const { from, to } of links) {
    neighbors.get(from).add(to);
    neighbors.get(to).add(from);
  }
  const seen = new Set();
  const clusters = [];
  for (const start of neighbors.keys()) {
    if (seen.has(start)) continue;
    seen.add(start);
    const titles = [start];
    for (const title of titles) {
      for (const next of neighbors.get(title)) {
        if (seen.has(next)) continue;
        seen.add(next);
        titles.push(next);
      }
    }
    if (titles.length < minSize) continue;
    titles.sort((a, b) => neighbors.get(b).size - neighbors.get(a).size || a.localeCompare(b));
    clusters.push({ name: titles[0], titles });
  }
  return clusters.sort((a, b) => b.titles.length - a.titles.length);
}
