# Wikimap

A Chrome extension that shows a fixed map of Wikipedia and lights up the articles you read. It records English Wikipedia only, from the moment it is installed. Everything is stored in the browser on this computer.

## Use it

Load the `extension` folder at `chrome://extensions` with "Load unpacked". Click the toolbar icon to open the map. An article is dim when you open it and bright after 30 seconds on screen.

The extension sends requests only to Wikipedia: the title of each new article to get its topics, and the titles of redirects it links to.

## Tests

`pnpm install`, then `npm test` for the counting rules and `npm run test:e2e` to read real Wikipedia pages in Chromium.

## Rebuild the map

The map in `extension/map` comes from Wikimedia's monthly clickstream, which counts how often readers click from one article to another. Articles that readers move between are placed near each other.

1. Download `clickstream-enwiki-YYYY-MM.tsv.gz` from <https://dumps.wikimedia.org/other/clickstream/> to `mapbuild/data/clickstream.tsv.gz`.
2. In `mapbuild`, run `uv run python layout.py`, then `uv run python package_map.py`.
3. `region_names.json` names the largest regions by hand, in order of size. Check the names after a new layout with `uv run python describe_regions.py`, because the regions can change.

An article missing from the clickstream is placed near the articles it links to. If fewer than three of those are on the map, it is listed under "Not on the map".
