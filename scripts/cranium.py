"""Prepare the eight cranial bones from BodyParts3D v3.0. See ATTRIBUTION.md.
Requires trimesh, numpy, embreex and gltfpack. Optional argument: STL cache.
"""
from pathlib import Path
import subprocess
import sys
import tempfile
import urllib.request

import numpy as np
import trimesh
from embreex.mesh_construction import TriangleMesh
from embreex.rtcore_scene import EmbreeScene

source = ('https://raw.githubusercontent.com/Kevin-Mattheus-Moerman/BodyParts3D/'
          '2c83c698788cff57f6317bddcf712e7acfbea7d8/assets/BodyParts3D_data/stl/')
with tempfile.TemporaryDirectory() as work:
    cache = Path(sys.argv[1] if len(sys.argv) > 1 else work)
    bones = []
    for key in [52734, 52735, 52736, 52738, 52739, 52740, 52788, 52789]:
        file = cache / f'{key}.stl'
        if not file.exists():
            urllib.request.urlretrieve(source + f'FMA{key}.stl', file)
        bones.append(trimesh.load(file))
    skull = trimesh.util.concatenate(bones)
    x, y, z = skull.vertices.T.copy()
    # Fit the vault in the atlas frame with local clearance above the
    # frontal poles and behind the cerebellum. Keep the sutures together.
    points = np.column_stack(((-x - 1)*.11 - .16, (z-1571)*.112 - .29, (-y-91)*.113 - .17))
    forehead = np.exp(-np.sum(((points - [0,6,4]) / [6,4,4])**2, axis=1))
    points[:,1] += .86 * forehead
    points[:,2] += .38 * forehead
    points[:,1] -= .35 * np.exp(-np.sum(((points - [0,-6,-5]) / [6,4,4])**2, axis=1))
    skull.vertices = points
    skull.fix_normals(multibody=True)
    # Bake gentle contact shadows into the bone surface.
    scene = EmbreeScene()
    mesh = TriangleMesh(scene, points.astype('f'), skull.faces.astype('i'))
    n = skull.vertex_normals.astype('f')
    shade = np.zeros(len(n))
    for i in range(64):
        y = (i+.5)/32 - 1
        r, angle = np.sqrt(1-y*y), i*2.39996323
        d = np.array([r*np.sin(angle), y, r*np.cos(angle)], 'f')
        weight = n @ d
        mask = weight > 0
        hits = scene.run((points[mask]+.022*n[mask]).astype('f'),
                         np.tile(d, (mask.sum(),1)), query='DISTANCE')
        shade[mask] += weight[mask] * np.clip(hits/1.25, 0, 1)
    skull.visual.vertex_colors = np.outer(.48 + .52 * np.clip(shade/16,0,1), [248,230,197]).astype('uint8')
    temp = Path(work) / 'bones.glb'
    skull.export(temp)
    subprocess.run(['gltfpack','-i',temp,'-o','public/brain-atlas/cranium.glb','-cc','-ce','ext','-si','0.55'],check=True)
