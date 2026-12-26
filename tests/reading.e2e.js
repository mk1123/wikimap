// Reads real Wikipedia pages in Chromium with the extension loaded, then checks the map page.
import { chromium, expect, test } from "@playwright/test";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const EXTENSION = path.resolve("extension");
const WIKI = "https://en.wikipedia.org/wiki";

test("articles light up on the map as they are read", async ({}, info) => {
  const context = await chromium.launchPersistentContext(await mkdtemp(path.join(tmpdir(), "wikimap-")), {
    channel: "chromium",
    args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
    viewport: { width: 1400, height: 900 },
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  const errors = [];
  worker.on("console", (message) => message.type() === "warning" && errors.push(message.text()));

  const reader = await context.newPage();
  await reader.goto(`${WIKI}/Jazz`);
  await reader.waitForTimeout(31_000);
  await reader.locator("#mw-content-text p a[href$='/wiki/Blues']").first().click({ timeout: 10_000 });
  await reader.waitForURL("**/Blues");
  await reader.waitForTimeout(1500);
  for (const page of ["Miles_Davis", "USA", "Byzantine_Empire", "Main_Page", "Talk:Jazz"]) {
    await reader.goto(`${WIKI}/${page}`);
    await reader.waitForTimeout(1500);
  }

  const map = await context.newPage();
  map.on("pageerror", (error) => errors.push(error.message));
  await map.goto(`chrome-extension://${new URL(worker.url()).host}/map.html`);

  // USA is a redirect, and Main Page and Talk pages are not articles.
  await expect(map.locator("#totals")).toHaveText("5 articles opened, 1 read for 30+ seconds");
  await expect(map.locator("#recent button")).toHaveCount(5);
  await expect(map.locator("#recent")).toContainText("United States");
  await expect(map.locator("#topics")).toContainText("Music", { timeout: 30_000 });
  // Jazz, Blues, Miles Davis and United States link to each other. Byzantine Empire links to none of them.
  await expect(map.locator("#clusters button")).toHaveCount(1);
  await expect(map.locator("#clusters .count")).toHaveText("4");
  await map.screenshot({ path: info.outputPath("map.png") });

  const download = map.waitForEvent("download");
  await map.click("#export");
  const file = await (await download).path();
  const exported = JSON.parse(await readFile(file, "utf8"));
  const blues = exported.visits.find((visit) => visit.title === "Blues");
  expect(blues.from).toBe("Jazz");
  expect(exported.articles.every((article) => article.place?.source === "map")).toBe(true);

  await map.setInputFiles("#file", file);
  await expect(map.locator("#message")).toHaveText("Added 5 articles from the file.");
  await expect(map.locator("#totals")).toHaveText("5 articles opened, 1 read for 30+ seconds");
  expect(errors).toEqual([]);
  await context.close();
});
