import assert from "node:assert/strict";
import { test } from "node:test";
import { estimatePlace } from "../extension/atlas.js";
import { connections, countTopics, findClusters, summarize } from "../extension/stats.js";

const article = (title, links = [], topics = []) => ({ title, links, topics, place: null });
const visit = (title, seconds, startedAt = 0, from = null) => ({ id: `${title}${startedAt}`, title, seconds, startedAt, from });

test("time on an article adds up across visits", () => {
  const [jazz] = summarize({ articles: [article("Jazz")], visits: [visit("Jazz", 20, 100), visit("Jazz", 15, 900)] });
  assert.deepEqual([jazz.seconds, jazz.visits, jazz.firstAt, jazz.lastAt], [35, 2, 100, 900]);
});

test("only links between articles that were read are connections", () => {
  const read = [article("Jazz", ["Miles Davis", "Blues"]), article("Miles Davis", ["Jazz"])];
  assert.deepEqual(connections(read, []), [{ from: "Miles Davis", to: "Jazz", clicked: false }]);
});

test("a followed link is marked as clicked", () => {
  const read = [article("Jazz", ["Miles Davis"]), article("Miles Davis", ["Jazz"])];
  const [pair] = connections(read, [visit("Miles Davis", 5, 0, "Jazz")]);
  assert.equal(pair.clicked, true);
});

test("topics are counted without Wikipedia's umbrella topics", () => {
  const read = [
    article("Jazz", [], ["Culture.Media.Music", "Culture.Media.Media*"]),
    article("Byzantine Empire", [], ["History_and_Society.History"]),
    article("Blues", [], ["Culture.Media.Music"]),
  ];
  assert.deepEqual(countTopics(read).map(({ name, count }) => [name, count]), [["Music", 2], ["History", 1]]);
});

test("connected articles form a group named after the best connected one", () => {
  const read = [
    article("Jazz", ["Miles Davis", "Blues"]),
    article("Miles Davis"),
    article("Blues"),
    article("Topology", ["Mathematics"]),
    article("Mathematics"),
  ];
  const clusters = findClusters(read, connections(read, []));
  assert.deepEqual(clusters.map((c) => [c.name, c.titles.length]), [["Jazz", 3]]);
});

test("an unmapped article is placed in the region most of its links share", () => {
  const music = [{ x: 10, y: 10, region: 1 }, { x: 12, y: 14, region: 1 }, { x: 11, y: 12, region: 1 }];
  assert.deepEqual(estimatePlace([...music, { x: 900, y: 900, region: 2 }]), { x: 11, y: 12, region: 1 });
  assert.equal(estimatePlace(music.slice(0, 2)), null);
});
