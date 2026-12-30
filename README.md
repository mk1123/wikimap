# Wikimap

A Chrome extension that lights up a map of Wikipedia as you read.

I wanted to build a personal knowledge graph, using Wikipedia articles as a proxy. You start with all the nodes in the graph as hidden/muted. As you read more articles, more of your personal knowledge graph gets illuminated, and you can see the pockets of your browsing history.

Why this project? Oh, it would be so much fun to build. I would love to see the knowledge graphs of people like Tyler Cowen, Noam Chomsky, Nassim Taleb. I'm imagining Tyler's heat map: dense pockets in history, economics, sociology, technology… what's that spot over there? Oh, [Spider-Man II](https://www.vox.com/2017/3/30/15122162/tyler-cowen-ezra-klein-interview-podcast).

## Install

The map is included, so no one needs to rebuild it.

1. Click "Code", then "Download ZIP", and unzip it somewhere it can stay.
2. In Chrome, open `chrome://extensions` and turn on "Developer mode".
3. Click "Load unpacked" and choose the `extension` folder.
4. Reload any Wikipedia tabs that were already open.

## Use

Read Wikipedia as usual, then click the Wikimap icon.

- An article is a dim dot when you open it and turns bright after 30 seconds of reading.
- Lines join articles you've opened that link to each other. A brighter line means you clicked that link.
- The sidebar has stats on how many articles of different topics you've seen.

It only works going forward; it doesn't import your Chrome history. It's fully local to your machine and only talks to Wikipedia. Removing the extension deletes your record, so click "Export" first if you want to keep it.

## How the map was made

It places about 3.2 million articles using Wikimedia's public counts of how often readers click from one article to another. To rebuild it, see [mapbuild](mapbuild/README.md).

## Tests

Run `pnpm install`, then `npm test` for the counting rules. `npm run test:e2e` reads real Wikipedia pages in Chromium; install that browser first with `npx playwright install chromium`.

[MIT](LICENSE)
