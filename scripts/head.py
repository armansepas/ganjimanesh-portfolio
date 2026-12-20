"""Build optional BodyParts3D head layers. Same dependencies and frame as cranium.py."""

from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import sys, subprocess
import numpy as np
import trimesh
from embreex.mesh_construction import TriangleMesh
from embreex.rtcore_scene import EmbreeScene

base = "https://raw.githubusercontent.com/Kevin-Mattheus-Moerman/BodyParts3D/2c83c698788cff57f6317bddcf712e7acfbea7d8/assets/BodyParts3D_data/stl/"
cache = Path(sys.argv[1])
cache.mkdir(exist_ok=True)
layers = {
    "facialBones": [
        9710,
        52892,
        52893,
        *range(53645, 53651),
        53655,
        53656,
        54737,
        54738,
    ],
    "jaw": [52748],
    "teeth": [
        *range(55680, 55684),
        *range(55686, 55696),
        *range(55697, 55701),
        *range(55703, 55707),
        55798,
        55799,
        *range(57140, 57144),
    ],
    "cervical": [*range(12519, 12526), 25058, *range(13896, 13900)],
    "faceMuscles": [
        46841,
        46759,
        46760,
        46782,
        46783,
        46785,
        46786,
        46803,
        46804,
        46806,
        46807,
        *range(46812, 46816),
        46823,
        46824,
        46826,
        46827,
        46829,
        46830,
        46835,
        46836,
        49001,
        49002,
        49004,
        49005,
        49007,
        49008,
    ],
    "neckMuscles": [
        13408,
        13409,
        22728,
        22729,
        13346,
        13347,
        *range(13388, 13394),
        *range(46304, 46308),
        46309,
        46310,
    ],
    "optic": [50875, 50878],
    "eyes": [12513],
}


def fetch(key):
    path = cache / f"{key}.stl"
    if not path.exists():
        subprocess.run(
            ["curl", "--retry", "3", "-fsSL", base + f"FMA{key}.stl", "-o", path],
            check=True,
        )
    return path


def part(key):
    m = trimesh.load(fetch(key))
    x, y, z = m.vertices.T.copy()
    # Fit the vault in the atlas frame with local clearance above the
    # frontal poles and behind the cerebellum. Keep the sutures together.
    points = np.column_stack(
        ((-x - 1) * 0.11 - 0.16, (z - 1571) * 0.112 - 0.29, (-y - 91) * 0.113 - 0.17)
    )
    forehead = np.exp(-np.sum(((points - [0, 6, 4]) / [6, 4, 4]) ** 2, axis=1))
    points[:, 1] += 0.86 * forehead
    points[:, 2] += 0.38 * forehead
    points[:, 1] -= 0.35 * np.exp(
        -np.sum(((points - [0, -6, -5]) / [6, 4, 4]) ** 2, axis=1)
    )
    m.vertices = points
    m.fix_normals(multibody=True)
    return m


if __name__ == "__main__":
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(fetch, sum(layers.values(), [])))
    for name, keys in layers.items():
        m = trimesh.util.concatenate([part(k) for k in keys])
        print(name, len(m.faces), m.bounds.round(2), flush=True)
        if name == "neckMuscles":
            m = m.slice_plane([0, -22, 0], [0, 1, 0])
        color = [248, 230, 197]
        if name.endswith("Muscles"):
            color = [182, 76, 62]
        if name == "optic":
            color = [255, 219, 157]
        if name == "teeth":
            color = [255, 248, 222]
        if name == "eyes":
            color = [246, 234, 224]
        points = m.vertices
        scene = EmbreeScene()
        geo = TriangleMesh(scene, points.astype("f"), m.faces.astype("i"))
        normal = m.vertex_normals.astype("f")
        shade = np.zeros(len(points))
        for i in range(24):
            y = (i + 0.5) / 12 - 1
            r, a = np.sqrt(1 - y * y), i * 2.39996323
            d = np.array([r * np.sin(a), y, r * np.cos(a)], "f")
            weight = normal @ d
            mask = weight > 0
            hits = scene.run(
                (points[mask] + 0.018 * normal[mask]).astype("f"),
                np.tile(d, (mask.sum(), 1)),
                query="DISTANCE",
            )
            shade[mask] += weight[mask] * np.clip(hits / 1.15, 0, 1)
        rgb = np.outer(0.47 + 0.53 * np.clip(shade / 6, 0, 1), color)
        if name == "eyes":
            x, y, z = points.T
            radius = np.hypot(abs(x + 0.2) - 3.1, y + 5.13)
            rgb[(radius < 0.69) & (z > 8.5)] = [94, 57, 33]
            rgb[(radius < 0.31) & (z > 8.5)] = [27, 18, 16]
        m.visual.vertex_colors = rgb.astype("uint8")
        tmp = cache / (name + ".glb")
        m.export(tmp)
        subprocess.run(
            [
                "gltfpack",
                "-i",
                tmp,
                "-o",
                f"public/brain-atlas/{name}.glb",
                "-cc",
                "-ce",
                "ext",
                "-si",
                str(min(1, 85000 / len(m.faces))),
            ],
            check=True,
        )
