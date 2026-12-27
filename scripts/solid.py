"""Closed board pieces, derived from the same registered pial sheet as cortex.glb.

node scripts/surface.mjs | python scripts/cortex.py colin.mat /tmp/solid.npz
python scripts/solid.py /tmp/solid.npz
Requires cortex.py dependencies, scikit-image and manifold3d.
Interior partitions and shading are teaching aids, not measured segmentations.
"""
import json
from pathlib import Path
import struct
import subprocess
import sys
import tempfile

from embreex.mesh_construction import TriangleMesh
from embreex.rtcore_scene import EmbreeScene
import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes
import trimesh
import manifold3d as md

data = np.load(sys.argv[1])
points, faces, names = data['points'], data['faces'], data['names']
pitch = .065
origin = points.min(0) - 5 * pitch
shape = np.ceil((points.max(0) - origin) / pitch + 6).astype(int)
scene = EmbreeScene()
surface = TriangleMesh(scene, points.astype('f'), faces.astype('i'))
normals = trimesh.Trimesh(points, faces, process=False).face_normals
# A ray starting inside the oriented sheet exits through a front-facing normal.
# Take a majority to reject ambiguous hits near the deepest folds.
inside = np.zeros(shape, 'uint8')
for direction in [[1,.07,.22],[-.3,1,.1],[.17,.41,-1]]:
    outward = normals @ direction > 0
    for start in range(0, shape[0], 12):
        block = inside[start:start+12]
        xyz = np.indices(block.shape).reshape(3,-1).T + [start,0,0]
        origins = (origin + xyz * pitch).astype('f')
        hit = scene.run(origins, np.tile(np.array(direction,'f'), (len(xyz),1)))
        block += ((hit >= 0) & outward[hit]).reshape(block.shape)
mask = inside >= 2
tree = cKDTree(points[faces].mean(1))
voxels = np.argwhere(mask)
dist, ids = tree.query(origin + pitch * voxels, workers=6)
print('interior samples',len(ids),flush=True)
# Diffuse label votes at two scales. Recessed cuts are broader and smoother
# than the small gyri on the exterior. Each voxel belongs to just one piece.
raw = np.full(shape, -1, 'int8')
raw[mask] = data['labels'][ids]
best = np.zeros(len(ids),'f')
winner = np.zeros(len(ids),'int8')
weight = np.clip((dist - .05) / .45, 0, 1).astype('f')
for i in range(len(names)):
    samples = (raw == i).astype('f')
    local = nd.gaussian_filter(samples, 1.75)[mask]
    deep = nd.gaussian_filter(samples, 5)[mask]
    score = local * (1-weight) + deep * weight
    winner[score > best] = i
    np.maximum(best,score,out=best)
raw[mask] = winner
result = trimesh.Scene()
vertex_tree = cKDTree(points)
for i, name in enumerate(names):
    labels, count = nd.label(raw == i)
    sizes = np.bincount(labels.ravel())
    keep = sizes >= max(120, sizes[1:].max() * .012)
    keep[0] = False
    field = nd.gaussian_filter(keep[labels].astype('f'), .87)
    xyz, triangles, _, _ = marching_cubes(field, .442, allow_degenerate=False)
    mesh = trimesh.Trimesh(origin + xyz * pitch, triangles[:,::-1])
    trimesh.smoothing.filter_taubin(mesh, lamb=.54, nu=.51, iterations=6)
    source = md.Mesh(np.array(mesh.vertices, 'f'), np.array(mesh.faces, 'uint32'))
    reduced = md.Manifold(source).simplify(.014).to_mesh()
    mesh = trimesh.Trimesh(reduced.vert_properties[:, :3], reduced.tri_verts, process=False)
    assert len(mesh.faces)
    if mesh.volume < 0:
        mesh.invert()
    assert mesh.is_watertight, name
    depth, near = vertex_tree.query(mesh.vertices, k=4)
    # Red stores fold occlusion and green a soft transition into the pale core.
    mix = np.clip((depth[:,0] - .095) / .17, 0, 1)
    shade = data['shade'][near].mean(1) * (1-mix) + 218*mix
    core = np.clip((depth[:,0] - .21) / .16, 0, 1)
    mesh.visual.vertex_colors = np.c_[shade, 255*core, shade].astype('uint8')
    mesh.vertex_normals = mesh.vertex_normals
    result.add_geometry(mesh,node_name=str(name))
    print(name,len(mesh.faces),round(mesh.volume),flush=True)

asset = Path('public/brain-atlas/solid.glb')
with tempfile.TemporaryDirectory() as work:
    path = Path(work) / 'solid.glb'
    result.export(path)
    subprocess.run(['gltfpack','-i',path,'-o',asset,'-kn','-cc','-ce','ext','-vp','14'],check=True)
raw = asset.read_bytes()
length = struct.unpack_from('<I', raw, 12)[0]
doc = json.loads(raw[20:20+length])
doc['asset']['copyright'] = asset.with_name('COLIN27-LICENSE.txt').read_text().strip()
header = json.dumps(doc, separators=(',', ':')).encode()
header += b' ' * (-len(header) % 4)
size = len(raw) + len(header) - length
asset.write_bytes(raw[:8] + struct.pack('<II', size, len(header)) + b'JSON' +
                  header + raw[20+length:])
