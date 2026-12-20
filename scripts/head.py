"""Build optional BodyParts3D head layers. Same dependencies and frame as cranium.py."""

from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import sys, subprocess, json, struct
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
        46796,
        46797,
        46817,
        46818,
        46839,
        46840,
        *range(55606, 55612),
        49012,
        49013,
        *range(49022, 49026),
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
        *range(13348, 13354),
        22876,
        22877,
        22754,
        22756,
        *range(32534, 32538),
        46321,
        46322,
        46326,
        46327,
        45826,
        45827,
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


def store_coordinates(path):
    """Keep gltfpack's UV decode transform without a placeholder texture."""
    data = path.read_bytes()
    end = 20 + struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:end])
    texture = doc["materials"][0]["pbrMetallicRoughness"].pop("baseColorTexture")
    transform = texture["extensions"]["KHR_texture_transform"]
    doc["meshes"][0]["extras"] = {
        "detailOffset": transform["offset"],
        "detailScale": transform["scale"],
    }
    for key in ("textures", "samplers", "images"):
        doc.pop(key, None)
    for key in ("extensionsUsed", "extensionsRequired"):
        if "KHR_texture_transform" in doc.get(key, []):
            doc[key].remove("KHR_texture_transform")
    block = json.dumps(doc, separators=(",", ":")).encode()
    block += b" " * (-len(block) % 4)
    path.write_bytes(
        data[:8]
        + struct.pack("<II", len(block) + 20 + len(data) - end, len(block))
        + b"JSON"
        + block
        + data[end:]
    )


if __name__ == "__main__":
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(fetch, sum(layers.values(), [])))
    for name, keys in layers.items():
        parts = [part(k) for k in keys]
        if name == "neckMuscles":
            parts = [m.slice_plane([0, -22, 0], [0, 1, 0]) for m in parts]
        m = trimesh.util.concatenate(parts)
        print(name, len(m.faces), m.bounds.round(2), flush=True)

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
        for i in range(64):
            y = (i + 0.5) / 32 - 1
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
        rgb = np.outer(0.38 + 0.62 * np.clip(shade / 16, 0, 1), color)
        if name.endswith("Muscles"):
            # Approximate fibre direction from each component's principal axes,
            # with circular flow around the eyes and mouth.
            coords = []
            blend = []
            for key, piece in zip(keys, parts):
                v = piece.vertices
                local = v - v.mean(0)
                _, axes = np.linalg.eigh(local.T @ local)
                _, cross, along = (local @ axes).T
                if key in [46782, 46783, 46785, 46786, 46841]:
                    cross = np.hypot(local[:, 0], local[:, 1] * 1.36)
                along = along / max(np.ptp(along), 0.01)
                coords.append(np.c_[cross, along])
                blend.append(np.clip((abs(along) - 0.33) * 3.7, 0, 0.66))
            tendon = np.concatenate(blend)[:, None]
            rgb = rgb * (1 - tendon) + tendon * rgb * [1.23, 2.48, 2.67]
            uv = np.vstack(coords)
        elif name == "eyes":
            x, y, z = points.T
            uv = np.c_[x + 0.2 - np.sign(x + 0.2) * 3.1, y + 5.13]
            uv[z < 7.6, 0] += 6
        else:
            uv = None
        if name == "cervical":
            offset = 0
            for key, piece in zip(keys, parts):
                if key > 12525:
                    rgb[offset : offset + len(piece.vertices)] *= [0.62, 0.69, 0.76]
                offset += len(piece.vertices)
        colors = np.clip(rgb, 0, 255).astype("uint8")
        if uv is None:
            m.visual.vertex_colors = colors
        else:
            m.visual = trimesh.visual.TextureVisuals(uv=uv)
            m.visual.vertex_attributes["color"] = np.column_stack(
                (colors, np.full(len(colors), 255, dtype="uint8"))
            )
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
                str(min(1, 185000 / len(m.faces))),
            ],
            check=True,
        )
        if uv is not None:
            store_coordinates(Path(f"public/brain-atlas/{name}.glb"))
