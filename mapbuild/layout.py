"""Places Wikipedia articles in 2D from how readers click between them.

Input:  data/clickstream.tsv.gz (Wikimedia's monthly English clickstream)
Output: data/articles.parquet (title, views, x, y, region, group)
"""

import time
from pathlib import Path

import igraph as ig
import numpy as np
import polars as pl
import scipy.sparse as sp
from scipy.sparse.linalg import eigsh
from umap.umap_ import find_ab_params, simplicial_set_embedding

DATA = Path("data")
SEED = 7
REGION_RESOLUTION = 1.0
GROUP_RESOLUTION = 150.0
EPOCHS = 200
GROUP_NEIGHBORS = 15
GROUP_EPOCHS = 500

started = time.time()


def log(message: str) -> None:
    print(f"[{time.time() - started:6.0f}s] {message}", flush=True)


def read_clicks() -> tuple[pl.DataFrame, pl.DataFrame]:
    rows = pl.read_csv(
        DATA / "clickstream.tsv.gz",
        separator="\t",
        has_header=False,
        new_columns=["prev", "curr", "type", "n"],
        quote_char=None,
    ).filter(pl.col("curr") != "Main_Page")
    views = rows.group_by("curr").agg(pl.col("n").sum().alias("views")).rename({"curr": "title"})
    links = rows.filter(
        (pl.col("type") == "link") & (pl.col("prev") != pl.col("curr")) & (pl.col("prev") != "Main_Page")
    )
    return views, links


def click_graph(links: pl.DataFrame) -> tuple[pl.Series, sp.csr_matrix]:
    """Undirected graph of the largest connected part, weighted 0 to 1.

    Clicks are divided by the popularity of both articles, so that a popular
    article does not pull everything that links to it into one place.
    """
    titles = pl.concat([links["prev"], links["curr"]]).unique().sort()
    ids = pl.DataFrame({"title": titles, "id": np.arange(len(titles), dtype=np.int64)})
    pairs = links.join(ids, left_on="prev", right_on="title").join(ids, left_on="curr", right_on="title", suffix="_to")
    n = len(titles)
    clicks = sp.coo_matrix((pairs["n"].to_numpy().astype(np.float64), (pairs["id"], pairs["id_to"])), shape=(n, n))
    clicks = (clicks + clicks.T).tocsr()

    _, part = sp.csgraph.connected_components(clicks, directed=False)
    keep = np.flatnonzero(part == np.bincount(part).argmax())
    clicks = clicks[keep][:, keep]

    scale = sp.diags(1 / np.sqrt(np.asarray(clicks.sum(axis=1)).ravel()))
    similarity = (scale @ clicks @ scale).tocsr()
    strongest = np.asarray(similarity.max(axis=1).todense()).ravel()
    ratio = sp.diags(1 / strongest) @ similarity
    weights = (ratio + ratio.T - ratio.multiply(ratio.T)).tocsr()
    weights.eliminate_zeros()
    return titles[keep], weights


def communities(weights: sp.csr_matrix, resolution: float) -> np.ndarray:
    upper = sp.triu(weights, k=1).tocoo()
    graph = ig.Graph(n=weights.shape[0], edges=np.column_stack([upper.row, upper.col]))
    found = graph.community_leiden("modularity", weights=upper.data, resolution=resolution, n_iterations=3)
    labels = np.asarray(found.membership)
    order = np.argsort(-np.bincount(labels))
    rank = np.empty_like(order)
    rank[order] = np.arange(len(order))
    return rank[labels]


def embed(weights: sp.csr_matrix, init: np.ndarray, epochs: int) -> np.ndarray:
    a, b = find_ab_params(1.0, 0.05)
    position, _ = simplicial_set_embedding(
        data=init, graph=weights.tocoo(), n_components=2, initial_alpha=1.0, a=a, b=b, gamma=1.0,
        negative_sample_rate=5, n_epochs=epochs, init=init.astype(np.float32),
        random_state=np.random.RandomState(SEED), metric="euclidean", metric_kwds={}, densmap=False,
        densmap_kwds={}, output_dens=False, parallel=True, verbose=True,
    )
    return position


def strongest_neighbors(graph: sp.csr_matrix, count: int) -> sp.csr_matrix:
    """Keeps each row's largest weights, scaled 0 to 1, and makes the result symmetric."""
    rows, cols, values = [], [], []
    for row in range(graph.shape[0]):
        span = slice(graph.indptr[row], graph.indptr[row + 1])
        weight = graph.data[span]
        if not len(weight):
            continue
        top = np.argsort(-weight)[:count]
        rows.append(np.full(len(top), row))
        cols.append(graph.indices[span][top])
        values.append(weight[top] / weight[top[0]])
    kept = sp.csr_matrix(
        (np.concatenate(values), (np.concatenate(rows), np.concatenate(cols))), shape=graph.shape
    )
    return kept.maximum(kept.T).tocsr()


def initial_positions(weights: sp.csr_matrix, group: np.ndarray) -> np.ndarray:
    """Lays out the groups first, then starts every article near its group."""
    n_groups = group.max() + 1
    member = sp.csr_matrix((np.ones(len(group)), (np.arange(len(group)), group)), shape=(len(group), n_groups))
    between = (member.T @ weights @ member).tocsr()
    between.setdiag(0)
    between.eliminate_zeros()
    size = np.sqrt(np.maximum(np.asarray(between.sum(axis=1)).ravel(), 1e-9))
    between = (sp.diags(1 / size) @ between @ sp.diags(1 / size)).tocsr()

    # The two slowest-varying eigenvectors give the overall arrangement. Ranks
    # spread the groups evenly, because a few outliers dominate the raw values.
    _, vectors = eigsh(between, k=3, which="LA", v0=np.ones(n_groups))
    spread = np.argsort(np.argsort(vectors[:, :2], axis=0), axis=0) / n_groups
    start = embed(strongest_neighbors(between, GROUP_NEIGHBORS), 20 * (spread - 0.5), GROUP_EPOCHS)
    start = 10 * (start - start.mean(0)) / start.std(0)
    noise = np.random.default_rng(SEED).normal(scale=0.05, size=(len(group), 2))
    return start[group] + noise


def main() -> None:
    views, links = read_clicks()
    log(f"read {links.height:,} link pairs")
    titles, weights = click_graph(links)
    log(f"graph: {len(titles):,} articles, {weights.nnz // 2:,} links")
    region = communities(weights, REGION_RESOLUTION)
    log(f"regions: {region.max() + 1:,}, largest {np.bincount(region)[:40].tolist()}")
    group = communities(weights, GROUP_RESOLUTION)
    log(f"groups: {group.max() + 1:,}, largest {np.bincount(group)[:10].tolist()}")
    init = initial_positions(weights, group)
    log("placed groups")
    position = embed(weights, init, EPOCHS)
    log("placed articles")
    pl.DataFrame(
        {"title": titles, "x": position[:, 0], "y": position[:, 1], "region": region, "group": group}
    ).join(views, on="title", how="left").with_columns(pl.col("views").fill_null(0)).write_parquet(
        DATA / "articles.parquet"
    )
    log("done")


if __name__ == "__main__":
    main()
