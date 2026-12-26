const API = "https://en.wikipedia.org/w/api.php";
const TIMEOUT_MS = 15_000;
const TITLES_PER_REQUEST = 50;
const TOPIC_TAG = "classification.prediction.articletopic/";
// Wikipedia scores topics from 0 to 1000.
const MIN_TOPIC_SCORE = 500;

async function query(params) {
  const search = new URLSearchParams({ action: "query", format: "json", formatversion: "2", ...params });
  const response = await fetch(`${API}?${search}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`Wikipedia answered ${response.status}`);
  return (await response.json()).query;
}

/** @returns {Promise<string[]>} for example "History_and_Society.History" */
export async function fetchTopics(title) {
  const { pages } = await query({ prop: "cirrusdoc", cdincludes: "weighted_tags", titles: title });
  const tags = pages[0].cirrusdoc?.[0]?.source.weighted_tags ?? [];
  return tags
    .filter((tag) => tag.startsWith(TOPIC_TAG))
    .map((tag) => tag.slice(TOPIC_TAG.length).split("|"))
    .filter(([, score]) => Number(score) >= MIN_TOPIC_SCORE)
    .map(([topic]) => topic);
}

/** Replaces redirect titles with the titles of the articles they lead to. */
export async function resolveRedirects(titles) {
  const resolved = [];
  for (let i = 0; i < titles.length; i += TITLES_PER_REQUEST) {
    const { redirects = [] } = await query({
      titles: titles.slice(i, i + TITLES_PER_REQUEST).join("|"),
      redirects: "1",
    });
    resolved.push(...redirects.map((redirect) => redirect.to));
  }
  return resolved;
}
