# Wikimap

A Chrome extension that shows a map of English Wikipedia and lights up the articles you read.

**The map is already included. You don't need to build anything to use the extension.**

## Install

1. Download this repository: click "Code", then "Download ZIP", and unzip it. Or clone it with git.
2. In Chrome, open `chrome://extensions` and turn on "Developer mode".
3. Click "Load unpacked" and choose the `extension` folder.
4. Reload any Wikipedia tabs that were already open.

Keep the folder where it is, because Chrome runs the extension from it.

## Use

Read Wikipedia as usual, then click the Wikimap icon in the toolbar to open your map.

- An article appears as a dim dot when you open it. It turns bright after 30 seconds on screen, added up over all your visits.
- Lines join articles you've opened that link to each other. A brighter line means you clicked that link.
- The sidebar counts your articles by topic and lists groups of connected articles.

Only articles you open after installing are recorded. The extension does not read your browser history.

## How it works

**The map is the same for everyone.** It was made once from Wikimedia's public counts of how often readers click from one article to another in a month. Articles that readers move between are placed near each other. The result, a position for each of about 3.2 million articles and a background image, is in `extension/map` (about 39 MB).

**Your reading is recorded on your computer.** When you open an article, the extension looks up its position in those files and saves the article, the time you spent on it and the article you came from in Chrome's storage.

An article that isn't in the map files is placed near the articles it links to. If fewer than three of those are on the map, it is listed under "Not on the map".

## Privacy

Your reading record stays in your browser. The extension sends requests only to Wikipedia: the title of each new article, to get its topics, and the titles of redirects that the article links to.

Removing the extension deletes your record. Click "Export" on the map page to save a copy first, and "Import" to load it again.

## For developers

### Tests

Run `pnpm install`, then `npm test` for the counting rules. `npm run test:e2e` reads real Wikipedia pages in Chromium; install that browser first with `npx playwright install chromium`.

### Rebuilding the map (optional)

Do this only to use newer click data or to change how articles are placed. It needs [uv](https://docs.astral.sh/uv/) and used about 12 GB of memory on the Mac it was built on.

1. Download `clickstream-enwiki-YYYY-MM.tsv.gz` from <https://dumps.wikimedia.org/other/clickstream/> to `mapbuild/data/clickstream.tsv.gz`.
2. In `mapbuild`, run `uv run python layout.py` to place the articles.
3. Run `uv run python describe_regions.py 45` to see what each region contains, and update the names in `region_names.json`. They are written by hand, in order of region size, and the regions can change with each layout.
4. Run `uv run python package_map.py` to write the new files to `extension/map`.

## License

[MIT](LICENSE)
