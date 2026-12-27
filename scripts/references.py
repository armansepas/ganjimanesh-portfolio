"""Run python scripts/references.py CACHE_DIR with numpy, scipy and nibabel.
Sources, names and licenses in public/eeg/CREDITS.md and public/brain-atlas/ATTRIBUTION.md.
"""
import gzip
import hashlib
from pathlib import Path
import sys
import nibabel as nib
import numpy as np
from scipy.io import loadmat
from eeg import extract


def verified(name, digest):
    path = Path(sys.argv[1]) / name
    if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError(name)
    return path


root = Path('public/brain-atlas')
volume = nib.load(verified('colin27_t1_tal_lin.nii', '81a80619f6714c8a101847ce51c47e8e87e06324bad4188200e6aeb127511ace'))
mask = nib.load(verified('colin27_t1_tal_lin_mask.nii', 'b742f569eaee294e9ff2736c8160ee5e9f0782cf7a061bf0b15b1188e41571db'))
assert np.allclose(volume.affine, mask.affine)
assert np.allclose(volume.affine, [[1,0,0,-90],[0,1,0,-126],[0,0,1,-72],[0,0,0,1]])
brain = volume.get_fdata() * mask.get_fdata()
image = brain[15:166,16:204,:156] * (240 / np.percentile(brain[brain>0], 99.9))
notice = (root/'COLIN-LICENSE.txt').read_bytes()
(root/'colin.bin.gz').write_bytes(gzip.compress(notice+b'\0'+image.clip(0,255).round().astype('u1').tobytes(order='F'), mtime=0))

# Each file contains two recordings, three bipolar channels, 12 seconds, in µV.
pairs = ['P3-O1', 'F3-C3', 'C3-P3']
rows = []
for name, digest in [('039.set','5576afeb06073f77760f4803dc4333e2c77ddb25e40cf3af54343b665214e593'),
                     ('003.set','6689383d189c2469b9f9786d2e0487d92cc215ca1eb1f729a792ed51ad9a9f9c')]:
    a = loadmat(verified(name,digest), simplify_cells=True)
    assert a['srate'] == 500
    labels = [x['labels'] for x in a['chanlocs']]
    for pair in pairs:
        i,j = [labels.index(ch) for ch in pair.split('-')]
        rows.append(a['data'][i,20000:26000] - a['data'][j,20000:26000])
np.asarray(rows,dtype='<f4').tofile('public/eeg/memory.f32')
edf = verified('chb.edf','4c4a95a9b4331aeaadadd538763eb2e735950d9aa615b85ee6246c784be8ae90')
rows = [list(extract(edf,[ch],start+t,256)) for start in (2960,3000)
        for ch in pairs for t in (0,4,8)]
np.asarray(rows,dtype='<f4').tofile('public/eeg/seizure.f32')
