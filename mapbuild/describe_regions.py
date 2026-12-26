"""Prints the most viewed articles of each large region, for writing region_names.json."""

import sys

import polars as pl

count = int(sys.argv[1]) if len(sys.argv) > 1 else 40
articles = pl.read_parquet("data/articles.parquet")
for region in range(count):
    members = articles.filter(pl.col("region") == region)
    top = members.sort("views", descending=True)["title"].head(14).to_list()
    sample = members.sample(min(8, len(members)), seed=1)["title"].to_list()
    print(f"{region} ({len(members):,}): {', '.join(top)} | random: {', '.join(sample)}")
