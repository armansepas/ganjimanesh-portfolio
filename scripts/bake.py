"""Run node scripts/surface.mjs | python scripts/bake.py with numpy and embreex."""
import json
import sys

import numpy as np
from embreex.mesh_construction import TriangleMesh
from embreex.rtcore_scene import EmbreeScene

parts = [json.loads(line) for line in sys.stdin]
points = np.concatenate([p['points'] for p in parts]).astype('f')
normals = np.concatenate([p['normals'] for p in parts]).astype('f')
scene = EmbreeScene()
meshes = [TriangleMesh(scene, np.array(p['points'], 'f'),
                       np.array(p['indices'], 'i').reshape(-1, 3)) for p in parts]

# Cosine-weighted visibility from uniformly distributed directions on the sphere.
visibility = np.zeros(len(points))
weights = np.zeros(len(points))
for i in range(128):
    y = (i + 0.5) / 64 - 1
    r = np.sqrt(1 - y*y)
    angle = i * 2.39996323
    direction = np.array([r*np.sin(angle), y, r*np.cos(angle)], 'f')
    cosine = normals @ direction
    mask = cosine > 0
    origins = points[mask] + normals[mask] * 0.03
    rays = np.tile(direction, (len(origins), 1))
    hit = scene.run(origins, rays, query='DISTANCE')
    visibility[mask] += cosine[mask] * np.clip(hit / 1.4, 0, 1)
    weights[mask] += cosine[mask]

ao = visibility / np.maximum(weights, 1)
np.round(255 * ao).astype('uint8').tofile('public/brain-atlas/folds.bin')
