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

The gold divider marks the join. Rest and arithmetic compare separate files.
The extraction converts EDF digital samples to microvolts and stores little-endian
float32 values by interval, channel and time. No personal data are collected
from visitors. Signal processing already performed by the original investigators
is described in the respective database documentation.

For the gold channel, each interval is divided into four one-second windows.
We subtract the mean, apply a symmetric Hann window, sum one-sided squared
Fourier magnitudes across the labeled integer frequencies, normalize by
sample rate and window energy, then average over the four windows. Percent
change uses the first interval as the denominator. The comparison describes
these excerpts only. Individual trials can differ from average trends.

The cap, scalp contact exercise and highlighted areas are schematic. The
3D highlight follows task timing and does not estimate a source location or
a person's emotions from EEG. No individual diagnosis is made.

## Background reading

- [Johns Hopkins Medicine — Electroencephalogram](https://www.hopkinsmedicine.org/health/treatment-tests-and-therapies/electroencephalogram-eeg)
- [EEG recording and electrode contact](https://pmc.ncbi.nlm.nih.gov/articles/PMC2817545/)
- [Clinical EEG terminology and alpha rhythm](https://pmc.ncbi.nlm.nih.gov/articles/PMC6123891/)
- [Movement and sensorimotor rhythms](https://pmc.ncbi.nlm.nih.gov/articles/PMC2248230/)
- [Theta and alpha activity during a numerical attention task](https://pmc.ncbi.nlm.nih.gov/articles/PMC6123881/)
