"""Bake fsaverage5 geometry and Schaefer parcel IDs. Requires nibabel and numpy."""
from pathlib import Path
import urllib.request
import tempfile
import json
import numpy as np
import nibabel as nib

out = Path('public/brain-atlas')
cbig = 'https://raw.githubusercontent.com/ThomasYeoLab/CBIG/master/'
nilearn = 'https://raw.githubusercontent.com/nilearn/nilearn/main/'
with tempfile.TemporaryDirectory() as temp:
    for side, hemi in [('left', 'lh'), ('right', 'rh')]:
        path = Path(temp) / 'surface.gii.gz'
        urllib.request.urlretrieve(nilearn + f'nilearn/datasets/data/fsaverage5/pial_{side}.gii.gz', path)
        vertices, faces = nib.load(path).agg_data()
        labels = Path(temp) / 'labels.annot'
        urllib.request.urlretrieve(cbig + 'stable_projects/brain_parcellation/Schaefer2018_LocalGlobal/'
            f'Parcellations/FreeSurfer5.3/fsaverage5/label/{hemi}.Schaefer2018_100Parcels_7Networks_order.annot', labels)
        ids, _, names = nib.freesurfer.read_annot(labels)
        assert vertices.shape == (10242,3) and faces.shape == (20480,3) and len(names) == 51
        data = np.rint(vertices * 100).astype('<i2').tobytes() + faces.astype('<u2').tobytes()
        (out / f'{side}.bin').write_bytes(data + ids.clip(0).astype('u1').tobytes())
        (out / f'{side}.json').write_text(json.dumps([n.decode() for n in names]))
    for url, name in [(cbig+'LICENSE.md','CBIG'), (nilearn+'LICENSE','NILEARN')]:
        urllib.request.urlretrieve(url, out / f'{name}-LICENSE.txt')
