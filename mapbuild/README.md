# Rebuilding the map (optional)

Do this only to use newer click data or to change how articles are placed. It needs [uv](https://docs.astral.sh/uv/) and used about 12 GB of memory on the Mac it was built on.

1. Download `clickstream-enwiki-YYYY-MM.tsv.gz` from <https://dumps.wikimedia.org/other/clickstream/> to `data/clickstream.tsv.gz`.
2. Run `uv run python layout.py` to place the articles.
3. Run `uv run python describe_regions.py 45` to see what each region contains, and update the names in `region_names.json`. They are written by hand, in order of region size, and the regions can change with each layout.
4. Run `uv run python package_map.py` to write the new files to `../extension/map`.
