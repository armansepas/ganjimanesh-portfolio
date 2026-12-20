"""Illustrative superior cerebral veins and dural sinuses.
Run node scripts/surface.mjs | python scripts/veins.py
Requires numpy, scipy, trimesh and gltfpack.
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import trimesh
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import ConvexHull

parts = [json.loads(line) for line in sys.stdin]
center = np.array([-.18,.4,-.7])
surface = np.concatenate([p['points'] for p in parts if p['name'].startswith('11')])
# Project guide paths onto an envelope spanning adjacent gyri.
planes = ConvexHull(surface - center).equations
rng = np.random.default_rng(310)
tubes = []


def vein(guide, start, end):
    steps = 20 * (len(guide)-1)
    t = np.linspace(0, 1, steps)
    axes = CubicSpline(np.linspace(0, 1, len(guide)), guide)(t)
    ripple = gaussian_filter1d(rng.normal(size=axes.shape), 2.3, axis=0)
    axes += ripple * .042 * np.sin(np.pi*t[:,None])
    directions = axes * [6.4,6.2,9]
    directions /= np.linalg.norm(directions,axis=1)[:,None]
    radii = 1 / np.max(directions @ (planes[:,:3]/-planes[:,3:]).T,axis=1)
    path = center + directions * (gaussian_filter1d(radii,1.4)[:,None] + .018)
    # Carry the frame along the path to avoid pinches at inflections.
    n = np.array([1.,0,0])
    vertices, faces = [], []
    sides = 9
    for i, tangent in enumerate(np.gradient(path,axis=0)):
        tangent /= np.linalg.norm(tangent)
        b = np.cross(tangent,n)
        b /= np.linalg.norm(b)
        n = np.cross(b,tangent)
        r = start + (end-start)*t[i]
        for j in range(sides):
            a = j*2*np.pi/sides
            vertices.append(path[i]+r*(np.cos(a)*n+np.sin(a)*b))
            if i:
                u = i*sides+j
                v = i*sides+(j+1)%sides
                faces.extend([[u-sides,v-sides,u],[u,v-sides,v]])
    tubes.append(trimesh.Trimesh(vertices,faces))


vein([[0,-.15,1],[0,.65,.8],[0,1,.2],[0,1,-.65],[0,.4,-1],[0,-.28,-1]],.06,.18)
for side in [-1,1]:
    def branch(coords, a, b):
        vein(np.array(coords)*[side,1,1],a,b)
    branch([[0,-.28,-1],[.45,-.38,-.95],[.8,-.53,-.72],[1,-.7,-.55]],.15,.095)
    branch([[.76,-.49,.58],[1,-.14,.32],[1,.05,.02],[1,.12,-.39]],.085,.045)
    branch([[1,.04,.02],[1,.44,-.1],[.73,.82,-.26],[.35,1,-.23],[0,1,-.32]],.055,.09)
    branch([[1,-.14,.32],[1,-.22,-.05],[1,-.56,-.37],[.8,-.53,-.72]],.04,.076)
    for i,z in enumerate([1.5,.84,.33,-.82,-1.42]):
        drift = rng.uniform(-.2,.2)
        join = [.68,.76,z*.82+drift]
        branch([[1,.06,z*.75],[.95,.38,z*.82+.1],join,[.34,.94,z*.95],[0,1,z]],.018,.069)
        branch([[.95,.16,z*.76-.26],[.85,.53,z*.76-.19],join],.009,.04)
        branch([[.89,.4,z+.18],[.56,.65,z+.2],[.34,.94,z*.95]],.009,.035)

with tempfile.TemporaryDirectory() as work:
    temp = Path(work) / 'veins.glb'
    trimesh.util.concatenate(tubes).export(temp, include_normals=True)
    subprocess.run(['gltfpack','-i',temp,'-o','public/brain-atlas/veins.glb','-cc','-ce','ext'],check=True)
