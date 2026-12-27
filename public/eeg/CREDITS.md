# EEG showcase — data and method

This educational replay uses selected channels and intervals from two
[PhysioNet](https://physionet.org/) databases, both distributed under the
[Open Data Commons Attribution License 1.0](https://opendatacommons.org/licenses/by/1-0/).
The extracted data are available under the same license. Please retain this notice.

## Recordings

- Schalk G. [EEG Motor Movement/Imagery Dataset, version 1.0.0](https://doi.org/10.13026/C28G6P).
  PhysioNet, 2009, RRID SCR_007345.
- Schalk G, McFarland DJ, Hinterberger T, Birbaumer N, Wolpaw JR.
  [BCI2000, a general-purpose brain-computer interface system](https://pubmed.ncbi.nlm.nih.gov/15188875/).
  IEEE Transactions on Biomedical Engineering 51(6), 1034–1043, 2004.
- [EEG During Mental Arithmetic Tasks, version 1.0.0](https://physionet.org/content/eegmat/1.0.0/).
  Zyma I, Tukaev S, Seleznov I, Kiyono K, Popov A, Chernykh M, Shpenkov O.
  [Electroencephalograms during Mental Arithmetic Task Performance](https://doi.org/10.3390/data4010014).
  Data 4(1), 14, 2019.
- Pollard TJ et al. [PhysioNet as a global platform for biomedical research](https://doi.org/10.1038/s44360-026-00096-z).
  Nature Health, 2026.

Times below are in seconds from the start of each source EDF. The two
intervals in each row last four seconds each, with end times excluded.

| File | First interval | Second interval | Channels in order | Hz |
| --- | --- | --- | --- | --- |
| rest.bin | S001R01, 10–14, eyes open | S001R02, 10–14, eyes closed | O1 O2 C3 C4 | 160 |
| hand.bin | S001R03, 0.2–4.2, T0 | S001R03, 4.2–8.2, T2, right fist | C3 C4 O1 O2 | 160 |
| imagine.bin | S001R04, 8.5–12.5, T0 | S001R04, 12.5–16.5, T1, imagined left fist | C4 C3 O1 O2 | 160 |
| math.bin | Subject00_1, 10–14, baseline | Subject00_2, 10–14, arithmetic | Fz Cz P3 P4 | 500 |
| fists.bin | S001R05, 8.5–12.5, T0 | S001R05, 12.5–16.5, T1 | C3 C4 Fz Cz | 160 |
| feet.bin | S001R05, 0.2–4.2, T0 | S001R05, 4.2–8.2, T2 | Cz C3 C4 Fz | 160 |
| think-fists.bin | S001R06, 8.5–12.5, T0 | S001R06, 12.5–16.5, T1 | C3 C4 Fz Cz | 160 |
| think-feet.bin | S001R06, 0.2–4.2, T0 | S001R06, 4.2–8.2, T2 | Cz C3 C4 Fz | 160 |
| sides.bin | S001R03, 4.2–8.2, T2 | S001R03, 12.5–16.5, T1 | C4 C3 Fz Cz | 160 |
| mental-sides.bin | S001R04, 12.5–16.5, T1 | S001R04, 4.2–8.2, T2 | C3 C4 Fz Cz | 160 |
| execution.bin | S001R04, 4.2–8.2, T2 | S001R03, 4.2–8.2, T2 | C3 C4 Fz Cz | 160 |
| parietal.bin | Subject00_1, 20–24 | Subject00_2, 20–24 | P3 P4 Fz Cz | 500 |
| open.bin | S001R01, 5–9 | S001R01, 40–44 | O1 O2 C3 C4 | 160 |
| closed.bin | S001R02, 5–9 | S001R02, 40–44 | O2 O1 C3 C4 | 160 |
| repeat.bin | S001R03, 4.2–8.2, T2 | S001R07, 12.5–16.5, T2 | C3 C4 Fz Cz | 160 |
| sustained.bin | Subject00_2, 5–9 | Subject00_2, 48–52 | Fz Cz P3 P4 | 500 |

The gold divider marks the join. The clips may be nonconsecutive or
reordered. T0 is rest. R03 and R07 use actual fists (T1 left, T2 right),
R04 imagined fists, R05 actual bilateral movements (T1 fists, T2 feet)
and R06 imagined bilateral movements.
The extraction converts EDF digital samples to microvolts and stores little-endian
float32 values by interval, channel and time. No personal data are collected
from visitors. Signal processing already performed by the original investigators
is described in the respective database documentation.

For each channel, each interval is divided into four one-second windows.
We subtract the mean, apply a symmetric Hann window, sum one-sided squared
Fourier magnitudes across the labeled integer frequencies, normalize by
sample rate and window energy, then average over the four windows. Percent
change uses the first interval as the denominator. The comparison describes
these excerpts only. Individual trials can differ from average trends.

The cap, scalp contact exercise and highlighted areas are schematic. The
3D highlight follows task timing and does not estimate a source location or
a person's emotions from EEG. No individual diagnosis is made.

The optional sensitivity check removes the same one-second position from
each excerpt and averages the remaining three windows in each. It does not
detect artifacts, establish significance, or change the full-interval figures.
The arithmetic recordings were preprocessed by their authors. Possible
confounds discussed in the lessons are not annotations of observed artifacts.

## Background reading

- [Johns Hopkins Medicine — Electroencephalogram](https://www.hopkinsmedicine.org/health/treatment-tests-and-therapies/electroencephalogram-eeg)
- [EEG recording and electrode contact](https://pmc.ncbi.nlm.nih.gov/articles/PMC2817545/)
- [Clinical EEG terminology and alpha rhythm](https://pmc.ncbi.nlm.nih.gov/articles/PMC6123891/)
- [Movement and sensorimotor rhythms](https://pmc.ncbi.nlm.nih.gov/articles/PMC2248230/)
- [Theta and alpha activity during a numerical attention task](https://pmc.ncbi.nlm.nih.gov/articles/PMC6123881/)

## Clinical comparison viewer

These separate excerpts were prepared with scripts/references.py. Each file
contains two rows, each with P3-O1, F3-C3 and C3-P3 in that order. Each
channel contains 12 seconds of little-endian float32 microvolts. Display
windows are consecutive four-second intervals. No per-row scaling is used.

- memory.f32 — Miltiadous et al., [OpenNeuro ds004504](https://doi.org/10.18112/openneuro.ds004504.v1.0.9),
  CC0. [Methods](https://doi.org/10.3390/data8060095). Rest, eyes closed,
  derivatives at 500 Hz, [40,52) seconds in the processed files. Controls
  sub-039 (C) and Alzheimer's sub-003 (A), both male, age 70 according to
  participants.tsv. Electrode differences calculated after preprocessing.
  Cache derivatives/sub-XXX/eeg/sub-XXX_task-eyesclosed_eeg.set as XXX.set
  from https://s3.amazonaws.com/openneuro.org/ds004504/ for 039 and 003.
- seizure.f32 — Guttag J. [CHB-MIT Scalp EEG Database v1.0.0](https://doi.org/10.13026/C2K01R),
  PhysioNet, 2010. [Open Data Commons Attribution License 1.0](https://opendatacommons.org/licenses/by/1-0/).
  Cache [chb01_03.edf](https://physionet.org/files/chbmit/1.0.0/chb01/chb01_03.edf) as chb.edf.
  Original bipolar leads, 256 Hz, [2960,2972) and [3000,3012) seconds.
  [Annotated seizure](https://physionet.org/content/chbmit/1.0.0/chb01/chb01-summary.txt)
  2996–3036 seconds. Both excerpts are from the same participant. No
  seizure localization or specific epilepsy syndrome is inferred here.
