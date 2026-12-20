"""Prepare the symmetric T1 template. Run from the repo root with Python 3."""
import gzip
import hashlib
import pathlib
import sys
import urllib.request

# The Nilearn conversion is skull-stripped, RAS+, 1 mm, uint8 and exactly
# symmetric. Retain the midline and one hemisphere without resampling.
url = ('https://raw.githubusercontent.com/nilearn/nilearn/main/nilearn/datasets/data/'
       'mni_icbm152_t1_tal_nlin_sym_09a_converted.nii.gz')
source = pathlib.Path(sys.argv[1]).read_bytes() if len(sys.argv) > 1 else urllib.request.urlopen(url).read()
if hashlib.sha256(source).hexdigest() != '421a10e872fd6cadae7f61d358dffbcc1795a497d61ee76c5dda2503e1a1e9e6':
    raise ValueError('Unexpected source. Check template, dimensions and orientation.')
data = gzip.decompress(source)[352:]
voxels = bytearray()
for z in range(156):
    for y in range(24, 212):
        offset = (z * 233 + y) * 197 + 98
        voxels.extend(data[offset:offset + 76])

root = pathlib.Path('public/brain-atlas')
notice = (root / 'MNI-LICENSE.txt').read_bytes()
(root / 't1.bin.gz').write_bytes(gzip.compress(notice + b'\0' + voxels, mtime=0))
