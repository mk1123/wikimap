/**
 * @typedef {{title: string, links: string[], topics: string[] | null, place: Place | null}} Article
 *   topics is null until Wikipedia has answered; place is null when the map has no position.
 * @typedef {{x: number, y: number, region: number, source: "map" | "links"}} Place
 *   source "links" means the position is estimated from the articles it links to.
 * @typedef {{id: string, title: string, startedAt: number, seconds: number, from: string | null}} Visit
 */

const done = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const committed = (tx) =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error);
  });

let opening;
const database = () =>
  (opening ??= (() => {
    const request = indexedDB.open("wikimap", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("articles", { keyPath: "title" });
      request.result.createObjectStore("visits", { keyPath: "id" });
    };
    return done(request);
  })());

/** @returns {Promise<{articles: Article[], visits: Visit[]}>} */
export async function readAll() {
  const tx = (await database()).transaction(["articles", "visits"]);
  const [articles, visits] = await Promise.all([
    done(tx.objectStore("articles").getAll()),
    done(tx.objectStore("visits").getAll()),
  ]);
  return { articles, visits };
}

/** @returns {Promise<Article | undefined>} */
export async function getArticle(title) {
  return done((await database()).transaction("articles").objectStore("articles").get(title));
}

export async function putArticle(article) {
  const tx = (await database()).transaction("articles", "readwrite");
  tx.objectStore("articles").put(article);
  return committed(tx);
}

/** Reports can arrive out of order, so a visit keeps its longest time. */
export async function saveVisit(visit) {
  return merge({ articles: [], visits: [visit] });
}

/** Adds articles and visits to what is stored. Existing articles are kept. */
export async function merge({ articles, visits }) {
  const tx = (await database()).transaction(["articles", "visits"], "readwrite");
  const articleStore = tx.objectStore("articles");
  const visitStore = tx.objectStore("visits");
  for (const article of articles) {
    const get = articleStore.get(article.title);
    get.onsuccess = () => get.result ?? articleStore.put(article);
  }
  for (const visit of visits) {
    const get = visitStore.get(visit.id);
    get.onsuccess = () => {
      if (!get.result || get.result.seconds < visit.seconds) visitStore.put(visit);
    };
  }
  return committed(tx);
}
