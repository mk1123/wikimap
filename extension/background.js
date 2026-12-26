import { placeArticle } from "./atlas.js";
import { getArticle, putArticle, readAll, saveVisit } from "./db.js";
import { fetchTopics, resolveRedirects } from "./wikipedia.js";

const changes = new BroadcastChannel("wikimap");

async function recordArticle({ visit, links, redirectLinks }) {
  if (!(await getArticle(visit.title))) {
    // The article is stored before any request to Wikipedia, so it is kept when one fails.
    const article = { title: visit.title, links, topics: null, place: await placeArticle(visit.title, links) };
    await putArticle(article);
    changes.postMessage(visit.title);
    const targets = await resolveRedirects(redirectLinks);
    await putArticle({ ...article, links: [...new Set([...links, ...targets])] });
  }
  changes.postMessage(visit.title);
  await fillMissingTopics();
}

async function fillMissingTopics() {
  const { articles } = await readAll();
  for (const { title } of articles.filter((a) => a.topics === null)) {
    const topics = await fetchTopics(title);
    await putArticle({ ...(await getArticle(title)), topics });
    changes.postMessage(title);
  }
}

// One at a time, so two tabs opened together cannot overwrite each other's article.
let queue = Promise.resolve();
const enqueue = (work) => (queue = queue.then(work).catch((error) => console.warn("wikimap:", error.message)));

chrome.runtime.onMessage.addListener((message, _sender, respond) => {
  // Reading time is saved at once and never waits for a request to Wikipedia.
  const saved = saveVisit(message.visit).then(() => changes.postMessage(message.visit.title));
  const recorded = message.type === "open" ? enqueue(() => recordArticle(message)) : null;
  Promise.allSettled([saved, recorded]).then(() => respond());
  return true; // Keeps the worker alive until the work is stored.
});

chrome.action.onClicked.addListener(async () => {
  const url = chrome.runtime.getURL("map.html");
  const [open] = await chrome.runtime.getContexts({ contextTypes: ["TAB"], documentUrls: [url] });
  if (open) {
    await chrome.tabs.update(open.tabId, { active: true });
    await chrome.windows.update(open.windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url });
  }
});
