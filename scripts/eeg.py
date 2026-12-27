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

if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as tmp:
        cache = Path(sys.argv[1]) if len(sys.argv)>1 else Path(tmp)
        def file(run):
            src = f'eegmmidb/1.0.0/S001/S001R{run:02}.edf' if isinstance(run, int) else f'eegmat/1.0.0/Subject00_{run}.edf'
            dest = cache / Path(src).name
            if not dest.exists():
                urllib.request.urlretrieve('https://physionet-open.s3.amazonaws.com/'+src,dest)
            return dest
        for key, channels, rate, before, after in [
            ('rest','O1 O2 C3 C4',160,(1,10,None),(2,10,None)),
            ('hand','C3 C4 O1 O2',160,(3,.2,'T0'),(3,4.2,'T2')),
            ('imagine','C4 C3 O1 O2',160,(4,8.5,'T0'),(4,12.5,'T1')),
            ('math','Fz Cz P3 P4',500,('1',10,None),('2',10,None)),
            ('fists','C3 C4 Fz Cz',160,(5,8.5,'T0'),(5,12.5,'T1')),
            ('feet','Cz C3 C4 Fz',160,(5,.2,'T0'),(5,4.2,'T2')),
            ('think-fists','C3 C4 Fz Cz',160,(6,8.5,'T0'),(6,12.5,'T1')),
            ('think-feet','Cz C3 C4 Fz',160,(6,.2,'T0'),(6,4.2,'T2')),
            ('sides','C4 C3 Fz Cz',160,(3,4.2,'T2'),(3,12.5,'T1')),
            ('mental-sides','C3 C4 Fz Cz',160,(4,12.5,'T1'),(4,4.2,'T2')),
            ('execution','C3 C4 Fz Cz',160,(4,4.2,'T2'),(3,4.2,'T2')),
            ('parietal','P3 P4 Fz Cz',500,('1',20,None),('2',20,None)),
            ('open','O1 O2 C3 C4',160,(1,5,None),(1,40,None)),
            ('closed','O2 O1 C3 C4',160,(2,5,None),(2,40,None)),
            ('repeat','C3 C4 Fz Cz',160,(3,4.2,'T2'),(7,12.5,'T2')),
            ('sustained','Fz Cz P3 P4',500,('2',5,None),('2',48,None)),
        ]:
            values = [v for run,t,tag in (before,after) for v in extract(file(run),channels.split(),t,rate,tag)]
            Path(f'public/eeg/{key}.bin').write_bytes(struct.pack(f'<{len(values)}f',*values))
