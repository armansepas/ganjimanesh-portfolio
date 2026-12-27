"""Bake the Colin 27 pial surface for the assembled atlas.
node scripts/surface.mjs | python scripts/cortex.py [surface_pial_both.mat]
Requires numpy, scipy, trimesh, PyMaxflow, embreex and gltfpack on PATH.
"""
import hashlib
import json
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import urllib.request

from cortex_edges import boundaries, round_rim
import numpy as np
from scipy.io import loadmat
from scipy.spatial import ConvexHull, cKDTree
from scipy.sparse import coo_matrix
import trimesh
from embreex.mesh_construction import TriangleMesh
from embreex.rtcore_scene import EmbreeScene

source = ('https://raw.githubusercontent.com/fieldtrip/fieldtrip/'
          'dbffa84eccae904d0410ed44f3d06ccf9dafee53/template/anatomy/surface_pial_both.mat')
with tempfile.TemporaryDirectory() as work:
    mat = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(work) / 'colin.mat'
    if not mat.exists():
        urllib.request.urlretrieve(source, mat)
    assert hashlib.sha256(mat.read_bytes()).hexdigest() == 'c83be08c943788d35042942d967cc64e8cffdb9090d85c47f53ed9590ba9e12d'
    data = loadmat(mat, simplify_cells=True)['mesh']

# MNI right, anterior, superior to the local atlas frame. The axis swap
# reverses handedness. Retain the original left/right asymmetry.
points = data['pos'][:, [0, 2, 1]] * [.093, .086, .096] + [-.18, -.55, .96]
faces = data['tri'][:, ::-1] - 1
parts = [json.loads(line) for line in sys.stdin]
patches = [p for p in parts if p['name'][:3] in ('111','112','113','114')
           and p['name'] not in ('11450','11451')]
# Fit the two envelopes on smooth radial samples. Keep local sulci intact
# while matching the existing skull, veins and cerebellum at the periphery.
center = np.array([-.18, .4, -.7])
samples = trimesh.creation.icosphere(subdivisions=4).vertices
def envelope(vertices):
    planes = ConvexHull(vertices - center).equations
    return 1 / (samples @ (planes[:, :3] / -planes[:, 3:]).T).max(axis=1)

atlas = np.concatenate([p['points'] for p in parts if p['name'].startswith('11')])
ratio = envelope(atlas) / envelope(points)
delta = points - center
radius = np.linalg.norm(delta, axis=1, keepdims=True)
distance, neighbour = cKDTree(samples).query(delta / radius, k=14)
weights = np.exp(-distance**2 / .007)
stretch = ((ratio[neighbour] - 1) * weights).sum(1) / weights.sum(1)
points += delta * stretch[:,None] * np.minimum(1, radius / 5)
cortex = trimesh.Trimesh(points, faces, process=False)

# Transfer atlas labels by neighbourhood voting. Smooth votes along the
# cortical sheet so nearby opposite banks can retain different labels.
samples = np.concatenate([p['points'] for p in patches])
labels = np.repeat(np.arange(len(patches)), [len(p['points']) for p in patches])
dist, ids = cKDTree(samples).query(points, k=9)
votes = np.zeros((len(points), len(patches)), dtype='f')
np.add.at(votes, (np.arange(len(points))[:,None], labels[ids]), 1 / (.015 + dist**2))
votes /= votes.sum(1)[:,None]
edges = cortex.edges
adj = coo_matrix((np.ones(len(edges), 'f'), edges.T), shape=(len(points),)*2).tocsr()
degree = adj.sum(1).A
for _ in range(18):
    votes = (votes + adj @ votes) / (1 + degree)
indices, lift = boundaries(points, faces, votes, data['sulc'], data['curv'])
normals = trimesh.Trimesh(points, faces, process=False).vertex_normals.astype('f')

# Soft shadows in the sulci, baked before splitting to avoid seams.
scene = EmbreeScene()
surface = TriangleMesh(scene, points.astype('f'), faces.astype('i'))
visibility = np.zeros(len(points))
for i in range(64):
    y = (i + .5) / 32 - 1
    r, a = np.sqrt(1 - y*y), i * 2.39996323
    direction = np.array([r*np.sin(a), y, r*np.cos(a)], 'f')
    cosine = normals @ direction
    mask = cosine > 0
    origins = (points[mask] + normals[mask] * .009).astype('f')
    rays = np.tile(direction, (len(origins), 1))
    hit = scene.run(origins, rays, query='DISTANCE')
    visibility[mask] += cosine[mask] * np.clip(hit / 1.1, 0, 1)
# Use FreeSurfer curvature and sulcal depth to retain smaller grooves
# after simplification. Positive values indicate inward folds.
depth = np.clip((data['sulc'] + .6) / 1.5, 0, 1)
concave = np.clip((data['curv'] + .04) / .25, 0, 1)
shade = np.clip(visibility / 16, 0, 1) * (1 - .24*depth - .21*concave)
shade = np.round(255 * shade).astype('uint8')
# Optional intermediate for the board's closed teaching pieces.
if len(sys.argv) > 2:
    np.savez(sys.argv[2], points=points, faces=faces, labels=indices,
             names=[p['name'] for p in patches], shade=shade)
    sys.exit(0)
result = trimesh.Scene()
for i, patch in enumerate(patches):
    vertices, tri = np.unique(faces[indices == i], return_inverse=True)
    if not len(vertices):
        raise ValueError(patch['name'])
    xyz, triangles, direction, ao = round_rim(
        points[vertices], tri.reshape(-1,3), normals[vertices], shade[vertices])
    flex = np.pad(lift[vertices], (0,len(xyz)-len(vertices)))
    mesh = trimesh.Trimesh(xyz, triangles, process=False, vertex_normals=direction,
                           vertex_colors=np.c_[ao,flex,ao])
    result.add_geometry(mesh, node_name=patch['name'])
with tempfile.TemporaryDirectory() as work:
    path = Path(work) / 'brain.glb'
    result.export(path)
    subprocess.run(['gltfpack','-i',path,'-o','public/brain-atlas/cortex.glb',
                    '-kn','-cc','-ce','ext','-slb','-si','0.43','-vp','14'], check=True)

# Carry the permission notice even if the GLB is copied by itself.
asset = Path('public/brain-atlas/cortex.glb')
raw = asset.read_bytes()
length = struct.unpack_from('<I', raw, 12)[0]
doc = json.loads(raw[20:20+length])
doc['asset']['copyright'] = asset.with_name('COLIN27-LICENSE.txt').read_text().strip()
header = json.dumps(doc, separators=(',', ':')).encode()
header += b' ' * (-len(header) % 4)
size = len(raw) + len(header) - length
asset.write_bytes(raw[:8] + struct.pack('<II', size, len(header)) + b'JSON' +
                  header + raw[20+length:])
