"""Extract 2 x 4 seconds of four EEG channels per lesson from PhysioNet.
Run python scripts/eeg.py [EDF cache directory]. See public/eeg/CREDITS.md.
"""
from pathlib import Path
import re
import struct
import sys
import tempfile
import urllib.request

def extract(path, channels, start, rate, event=None):
    data = path.read_bytes()
    count, header = int(data[252:256]), int(data[184:192])
    assert float(data[244:252]) == 1
    def field(pos, size=8):
        offset = 256 + pos*count
        return [data[i:i+size].decode().strip() for i in range(offset, offset+size*count, size)]
    names = [s.removeprefix('EEG ').rstrip('.').upper() for s in field(0,16)]
    sizes = list(map(int,field(216)))
    stride = sum(sizes)*2
    assert len(data) == header + stride*int(data[236:244])
    if event:
        marks = b''.join(data[i+stride-sizes[-1]*2:i+stride] for i in range(header,len(data),stride))
        spans = [(float(t),float(d),code.decode()) for t,d,code in re.findall(rb'\+([.\d]+)\x15([.\d]+)\x14(T.)',marks)]
        assert any(t <= start and t+d >= start+4 and code == event for t,d,code in spans)
    for channel in channels:
        n = names.index(channel.upper())
        assert sizes[n] == rate and field(96)[n] == 'uV'
        low,high,lo,hi = [float(field(k)[n]) for k in (104,112,120,128)]
        for i in range(round(start*rate),round(start*rate)+rate*4):
            offset = header + stride*(i//rate) + 2*(sum(sizes[:n])+i%rate)
            raw, = struct.unpack_from('<h',data,offset)
            yield low + (raw-lo)*(high-low)/(hi-lo)

with tempfile.TemporaryDirectory() as tmp:
    cache = Path(sys.argv[1]) if len(sys.argv)>1 else Path(tmp)
    def file(run):
        src = f'eegmmidb/1.0.0/S001/S001R0{run}.edf' if run<5 else f'eegmat/1.0.0/Subject00_{run-4}.edf'
        dest = cache / Path(src).name
        if not dest.exists():
            urllib.request.urlretrieve('https://physionet-open.s3.amazonaws.com/'+src,dest)
        return dest
    for key, channels, rate, before, after in [
        ('rest','O1 O2 C3 C4',160,(1,10,None),(2,10,None)),
        ('hand','C3 C4 O1 O2',160,(3,.2,'T0'),(3,4.2,'T2')),
        ('imagine','C4 C3 O1 O2',160,(4,8.5,'T0'),(4,12.5,'T1')),
        ('math','Fz Cz P3 P4',500,(5,10,None),(6,10,None)),
    ]:
        values = [v for run,t,tag in (before,after) for v in extract(file(run),channels.split(),t,rate,tag)]
        Path(f'public/eeg/{key}.bin').write_bytes(struct.pack(f'<{len(values)}f',*values))
