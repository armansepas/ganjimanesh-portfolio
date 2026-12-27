"""Regularize the teaching labels on the connected pial mesh before packing."""

import maxflow
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components, dijkstra


def boundaries(points, faces, votes, depth, curvature):
    # Dual of the closed two-hemisphere surface. Each edge has two incident
    # triangles. Keep the original atlas votes as the unary data term.
    edges = np.sort(faces[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2), axis=1)
    order = np.argsort(edges[:, 0].astype("int64") * len(points) + edges[:, 1])
    assert np.array_equal(edges[order[::2]], edges[order[1::2]])
    u, v = edges[order[::2]].T
    a, b = (order.reshape(-1, 2) // 3).T
    score = sum(votes[col] for col in faces.T) / 3
    labels = score.argmax(1)
    # Prefer short cuts through recessed folds. Only reconsider faces close
    # to the registration boundary; don't redraw high-confidence anatomy.
    crease = np.clip((depth + 0.3) * 0.65 + curvature * 1.6, 0, 1)
    length = np.linalg.norm(points[u] - points[v], axis=1)
    penalty = length * (42 - 17 * (crease[u] + crease[v]))
    rows = np.arange(len(labels))
    best = score.max(1)
    for _ in range(2):
        for label in range(votes.shape[1]):
            free = (score[:, label] > 0.035) & (best < 0.86)
            pos = np.cumsum(free) - 1
            mask = free[a] | free[b]
            x, y, cost = a[mask], b[mask], penalty[mask]
            # Binary expansion move. Edges between different existing labels
            # pay half on each side until both faces switch to this label.
            unequal = labels[x] != labels[y]
            w = np.where(unequal, 0.5 * cost, cost)
            keep = np.zeros(len(labels))
            change = (score[rows, labels] - score[:, label]).astype(float)
            for i, j in ((x, y), (y, x)):
                np.add.at(keep, i, cost - w)
                fixed = ~free[j]
                np.add.at(keep, i[fixed], w[fixed] * (labels[j[fixed]] == label))
                np.add.at(change, i[fixed], w[fixed] * (labels[j[fixed]] != label))
            graph = maxflow.GraphFloat()
            nodes = graph.add_nodes(free.sum())
            both = free[x] & free[y]
            graph.add_edges(pos[x[both]], pos[y[both]], w[both], w[both])
            graph.add_grid_tedges(nodes, change[free], keep[free])
            graph.maxflow()
            labels[rows[free][graph.get_grid_segments(nodes)]] = label
    # Reassign small, disconnected flecks to their strongest neighbour.
    same = labels[a] == labels[b]
    _, component = connected_components(
        coo_matrix((np.ones(same.sum()), (a[same], b[same])), shape=(len(faces),) * 2),
        directed=False,
    )
    size = np.bincount(component)
    for c in np.argsort(size):
        if size[c] >= 180:
            break
        ids = component == c
        other = np.r_[labels[b[ids[a]]], labels[a[ids[b]]]]
        other = other[other != labels[ids][0]]
        if len(other):
            labels[ids] = np.bincount(other).argmax()

    # Fair the shared curves *once* in the common mesh. Relax the neighbouring
    # ring along with them and reject any move that turns a triangle over.
    seam = labels[a] != labels[b]
    i, j = u[seam], v[seam]
    curve = coo_matrix(
        (np.ones(2 * len(i)), (np.r_[i, j], np.r_[j, i])), shape=(len(points),) * 2
    ).tocsr()
    deg = curve.sum(1).A1
    active = deg == 2
    adj = coo_matrix(
        (np.ones(2 * len(u)), (np.r_[u, v], np.r_[v, u])), shape=curve.shape
    ).tocsr()
    ring = (adj @ (deg > 0)) > 0
    degree = adj.sum(1).A
    local = faces[(ring | active)[faces].any(1)]

    def area(p):
        x, y, z = p[local.T]
        return np.cross(y - x, z - x)

    base = area(points)
    threshold = 0.12 * (base * base).sum(1)
    for _ in range(7):
        shift = 0.18 * (adj @ points / degree - points)
        shift[~ring] = 0
        shift[active] = 0.48 * ((curve @ points)[active] * 0.5 - points[active])
        for attempt in range(6):
            invalid = (base * area(points + shift)).sum(1) < threshold
            if not invalid.any():
                break
            shift[local[invalid]] *= 0.35
        # Short triangles can become invalid as the previous correction
        # moves their neighbours. Freeze those vertices and recheck until
        # every adjacent face also meets the same area constraint.
        while True:
            invalid = (base * area(points + shift)).sum(1) < threshold
            if not invalid.any():
                break
            shift[local[invalid]] = 0
        assert ((base * area(points + shift)).sum(1) > 0).all()
        points += shift
    # Distance along the sheet, not through a fold. The lift stays anchored
    # along shared edges, then reaches full strength inside the region.
    graph = coo_matrix((length, (u, v)), shape=curve.shape).tocsr()
    dist = dijkstra(
        graph, directed=False, indices=np.flatnonzero(deg), min_only=True, limit=0.48
    )
    t = np.minimum(dist / 0.48, 1)
    return labels, np.rint(255 * t * t * (3 - 2 * t)).astype("uint8")


def round_rim(points, tri, normal, shade):
    # A narrow return on the exposed edge of a separated teaching piece.
    # Generate the same shared outer line for both banks, then turn inward
    # under each patch. These are display bevels, not cortical thickness.
    edges = tri[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2)
    _, first, count = np.unique(
        np.sort(edges, axis=1), axis=0, return_index=True, return_counts=True
    )
    rim, pair = np.unique(edges[first[count == 1]], return_inverse=True)
    a, b = pair.reshape(-1, 2).T
    if not len(rim):
        return points, tri, normal, shade
    n = normal[rim]

    def unit(x):
        return x / np.maximum(np.linalg.norm(x, axis=1, keepdims=True), 1e-8)

    edge = points[rim[b]] - points[rim[a]]
    tangent = np.zeros_like(n)
    for index in (a, b):
        np.add.at(tangent, index, unit(edge))
    outward = unit(np.cross(tangent, n))
    p = points[rim]
    ring = np.arange(len(rim)) + len(points)
    extra = []
    prev = rim
    for offset in (0, len(rim)):
        curr = ring + offset
        extra.extend(
            [np.c_[prev[b], prev[a], curr[a]], np.c_[prev[b], curr[a], curr[b]]]
        )
        prev = curr
    return (
        np.vstack(
            [points, p - 0.044 * n + 0.012 * outward, p - 0.124 * n - 0.017 * outward]
        ),
        np.vstack([tri, *extra]),
        np.vstack([normal, unit(0.22 * n + outward), unit(outward - 0.45 * n)]),
        np.r_[shade, shade[rim] * 0.81, shade[rim] * 0.54].astype("uint8"),
    )
