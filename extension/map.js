import { WORLD } from "./atlas.js";
import { merge, readAll } from "./db.js";
import { BRIGHT_SECONDS, connections, countTopics, findClusters, summarize } from "./stats.js";

const $ = (id) => document.getElementById(id);
const canvas = $("canvas");
const context = canvas.getContext("2d");
const MAX_ZOOM = 400;
const SIDEBAR_ROWS = 12;

const regions = await (await fetch("map/regions.json")).json();
const background = new Image();
background.src = "map/background.webp";
await background.decode();

let articles = [];
let links = [];
let placed = new Map();
let selected = null; // Titles to emphasize, or null for all.
let selectedKey = null;
let hovered = null;
// Screen position = world position * scale + offset. `fit` is the scale that shows the whole map.
const view = { scale: 1, x: 0, y: 0, fit: 1 };

const toScreen = (place) => [place.x * view.scale + view.x, place.y * view.scale + view.y];
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const plural = (count, word) => `${count.toLocaleString()} ${word}${count === 1 ? "" : "s"}`;

function show(places) {
  const { clientWidth: width, clientHeight: height } = canvas;
  view.fit = Math.min(width, height) / WORLD;
  const xs = places.map((p) => p.x);
  const ys = places.map((p) => p.y);
  const [left, right] = places.length ? [Math.min(...xs), Math.max(...xs)] : [0, WORLD];
  const [top, bottom] = places.length ? [Math.min(...ys), Math.max(...ys)] : [0, WORLD];
  const span = Math.max(right - left, bottom - top, WORLD / 40) * (places.length ? 1.25 : 1);
  view.scale = Math.min(width, height) / span;
  view.x = width / 2 - ((left + right) / 2) * view.scale;
  view.y = height / 2 - ((top + bottom) / 2) * view.scale;
  draw();
}

let frame = 0;
const draw = () => (frame ||= requestAnimationFrame(paint));

function paint() {
  frame = 0;
  const { clientWidth: width, clientHeight: height } = canvas;
  const ratio = devicePixelRatio;
  if (canvas.width !== width * ratio || canvas.height !== height * ratio) {
    canvas.width = width * ratio;
    canvas.height = height * ratio;
  }
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.fillStyle = "#0b0d12";
  context.fillRect(0, 0, width, height);
  context.globalAlpha = 0.75;
  context.drawImage(background, view.x, view.y, WORLD * view.scale, WORLD * view.scale);

  const zoom = view.scale / view.fit;
  const isSelected = (title) => !selected || selected.has(title);

  for (const { from, to, clicked } of links) {
    const a = placed.get(from);
    const b = placed.get(to);
    if (!a || !b) continue;
    context.globalAlpha = (clicked ? 0.6 : 0.2) * (isSelected(from) && isSelected(to) ? 1 : 0.15);
    context.strokeStyle = clicked ? "#ffe2a8" : "#ffffff";
    context.lineWidth = clicked ? 1.4 : 0.8;
    context.beginPath();
    context.moveTo(...toScreen(a.place));
    context.lineTo(...toScreen(b.place));
    context.stroke();
  }

  context.textAlign = "center";
  // A label is drawn only where it does not cover an earlier one.
  const labelBoxes = [];
  const drawLabel = (text, x, y, alpha) => {
    const half = context.measureText(text).width / 2 + 4;
    const box = [x - half, y - 13, x + half, y + 5];
    if (labelBoxes.some((b) => box[2] > b[0] && box[0] < b[2] && box[3] > b[1] && box[1] < b[3])) return;
    labelBoxes.push(box);
    context.globalAlpha = alpha;
    context.fillStyle = "#ffffff";
    context.fillText(text, x, y);
  };

  context.font = "12px system-ui";
  for (const article of [...placed.values()].sort((a, b) => b.seconds - a.seconds)) {
    const [x, y] = toScreen(article.place);
    if (x < -50 || y < -50 || x > width + 50 || y > height + 50) continue;
    const bright = article.seconds >= BRIGHT_SECONDS;
    const alpha = isSelected(article.title) ? 1 : 0.15;
    const radius = bright ? 4.5 : 3;
    const color = regions[article.place.region].color;
    if (bright) {
      const glow = context.createRadialGradient(x, y, 0, x, y, 20);
      glow.addColorStop(0, color);
      glow.addColorStop(1, "transparent");
      context.globalAlpha = 0.6 * alpha;
      context.fillStyle = glow;
      context.fillRect(x - 20, y - 20, 40, 40);
    }
    context.globalAlpha = (bright ? 1 : 0.6) * alpha;
    context.beginPath();
    context.arc(x, y, radius, 0, 2 * Math.PI);
    context.fillStyle = bright ? "#ffffff" : color;
    context.fill();
    if (article === hovered) {
      context.strokeStyle = "#ffffff";
      context.lineWidth = 2;
      context.stroke();
    }

    if (alpha === 1) drawLabel(article.title, x, y + 19, bright ? 0.95 : 0.65);
  }

  context.font = "600 14px system-ui";
  const regionAlpha = clamp(1.1 - zoom / 12, 0, 0.5);
  if (regionAlpha > 0) {
    for (const region of regions) if (region.name) drawLabel(region.name, ...toScreen(region), regionAlpha);
  }
  context.globalAlpha = 1;
}

function rows(listId, items, emptyText) {
  $(listId).replaceChildren(
    ...items.map(({ key, name, count, titles, onClick }) => {
      const button = document.createElement("button");
      const label = document.createElement("span");
      label.textContent = name;
      const value = document.createElement("span");
      value.className = "count";
      value.textContent = count;
      button.append(label, value);
      button.setAttribute("aria-pressed", String(key === selectedKey));
      button.onclick = onClick ?? (() => select(key, titles));
      const row = document.createElement("li");
      row.append(button);
      return row;
    }),
  );
  if (!items.length) {
    const row = document.createElement("li");
    row.className = "none";
    row.textContent = emptyText;
    $(listId).append(row);
  }
}

function select(key, titles) {
  const clear = key === selectedKey;
  selectedKey = clear ? null : key;
  selected = clear ? null : new Set(titles);
  renderSidebar();
  show([...placed.values()].filter((a) => !selected || selected.has(a.title)).map((a) => a.place));
}

const openArticle = (title) =>
  window.open(`https://en.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`);

function renderSidebar() {
  const bright = articles.filter((a) => a.seconds >= BRIGHT_SECONDS).length;
  $("totals").textContent = `${plural(articles.length, "article")} opened, ${bright.toLocaleString()} read for ${BRIGHT_SECONDS}+ seconds`;
  $("empty").hidden = articles.length > 0;
  $("empty").textContent = "Open an English Wikipedia article and it will light up here.";
  rows(
    "topics",
    countTopics(articles).slice(0, SIDEBAR_ROWS).map(({ topic, name, count }) => ({
      key: `topic:${topic}`,
      name,
      count,
      titles: articles.filter((a) => a.topics?.includes(topic)).map((a) => a.title),
    })),
    "Topics appear after your first article.",
  );
  rows(
    "clusters",
    findClusters(articles, links).slice(0, SIDEBAR_ROWS).map(({ name, titles }) => ({
      key: `cluster:${name}`,
      name,
      count: titles.length,
      titles,
    })),
    "A group appears once three articles you've opened link to each other.",
  );
  const byRecent = [...articles].sort((a, b) => b.lastAt - a.lastAt);
  rows(
    "recent",
    byRecent.filter((a) => a.place).slice(0, SIDEBAR_ROWS).map((a) => ({
      key: `article:${a.title}`,
      name: a.title,
      count: a.visits > 1 ? `${a.visits} visits` : "",
      titles: [a.title],
    })),
    "Nothing yet.",
  );
  const unplaced = byRecent.filter((a) => !a.place);
  $("unplaced-section").hidden = !unplaced.length;
  rows("unplaced", unplaced.map((a) => ({ name: a.title, count: "", onClick: () => openArticle(a.title) })), "");
  $("titles").replaceChildren(...articles.map((a) => new Option(a.title)));
}

async function refresh() {
  const stored = await readAll();
  articles = summarize(stored);
  links = connections(articles, stored.visits);
  placed = new Map(articles.filter((a) => a.place).map((a) => [a.title, a]));
  renderSidebar();
  draw();
}

function articleAt(x, y) {
  let best = null;
  let bestDistance = 12;
  for (const article of placed.values()) {
    const [ax, ay] = toScreen(article.place);
    const distance = Math.hypot(ax - x, ay - y);
    if (distance < bestDistance) [best, bestDistance] = [article, distance];
  }
  return best;
}

function hover(event) {
  hovered = articleAt(event.offsetX, event.offsetY);
  canvas.classList.toggle("pointing", hovered !== null);
  const card = $("card");
  card.hidden = !hovered;
  if (hovered) {
    const title = document.createElement("strong");
    title.textContent = hovered.title;
    const detail = document.createElement("span");
    const minutes = Math.floor(hovered.seconds / 60);
    const time = minutes ? `${minutes} min ${hovered.seconds % 60} s` : `${hovered.seconds} s`;
    const estimate = hovered.place.source === "links" ? " Position estimated from its links." : "";
    detail.textContent = `${plural(hovered.visits, "visit")}, ${time}, first opened ${new Date(hovered.firstAt).toLocaleDateString()}.${estimate}`;
    card.replaceChildren(title, detail);
    card.style.left = `${Math.min(event.offsetX + 14, canvas.clientWidth - 290)}px`;
    card.style.top = `${Math.min(event.offsetY + 14, canvas.clientHeight - 90)}px`;
  }
  draw();
}

let drag = null;
canvas.onpointerdown = (event) => {
  drag = { x: event.offsetX, y: event.offsetY, moved: false };
  canvas.setPointerCapture(event.pointerId);
};
canvas.onpointermove = (event) => {
  if (!drag) return hover(event);
  const [dx, dy] = [event.offsetX - drag.x, event.offsetY - drag.y];
  if (!drag.moved && Math.hypot(dx, dy) < 4) return;
  view.x += dx;
  view.y += dy;
  drag = { x: event.offsetX, y: event.offsetY, moved: true };
  canvas.classList.add("dragging");
  draw();
};
canvas.onpointerup = (event) => {
  const clicked = drag && !drag.moved && articleAt(event.offsetX, event.offsetY);
  drag = null;
  canvas.classList.remove("dragging");
  if (clicked) openArticle(clicked.title);
};
canvas.addEventListener(
  "wheel",
  (event) => {
    event.preventDefault();
    const scale = clamp(view.scale * Math.exp(-event.deltaY * 0.002), view.fit * 0.8, view.fit * MAX_ZOOM);
    view.x = event.offsetX - (event.offsetX - view.x) * (scale / view.scale);
    view.y = event.offsetY - (event.offsetY - view.y) * (scale / view.scale);
    view.scale = scale;
    draw();
  },
  { passive: false },
);

$("fit").onclick = () => {
  selected = selectedKey = null;
  renderSidebar();
  show([]);
};
$("search").onchange = (event) => {
  const wanted = event.target.value.trim().toLowerCase();
  const article = [...placed.values()].find((a) => a.title.toLowerCase() === wanted);
  if (article && selectedKey !== `article:${article.title}`) select(`article:${article.title}`, [article.title]);
};
$("export").onclick = async () => {
  const blob = new Blob([JSON.stringify({ format: "wikimap", version: 1, ...(await readAll()) })], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `wikimap-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
};
$("import").onclick = () => $("file").click();
$("file").onchange = async (event) => {
  try {
    const data = JSON.parse(await event.target.files[0].text());
    if (data.format !== "wikimap" || data.version !== 1) throw new Error("not a map export");
    await merge(data);
    $("message").textContent = `Added ${plural(data.articles.length, "article")} from the file.`;
    await refresh();
  } catch {
    $("message").textContent = "That file isn't a Wikipedia map export.";
  }
  event.target.value = "";
};

let pending = 0;
new BroadcastChannel("wikimap").onmessage = () => {
  pending ||= setTimeout(() => {
    pending = 0;
    refresh();
  }, 300);
};
new ResizeObserver(draw).observe(canvas);

await refresh();
show([]);
