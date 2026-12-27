# Attribution and use

## 3D meshes and base hierarchy

The region meshes in `surface.glb` and `internal.glb`, and the hierarchy in
`atlas.json`, were extracted from the **Neurotorium 3D Brain Atlas**:

- https://neurotorium.org/tool/brain-atlas/
- Neurotorium is an educational platform from the Lundbeck Foundation.

They are included here as a **research / portfolio prototype**. They are not
claimed as original work. Before using this site commercially or redistributing
the models, obtain permission from the rights holder or replace the meshes with
an openly licensed atlas (for example, an Allen Human Brain Atlas-derived mesh
or a FreeSurfer/MNI surface released under a compatible licence).

The atlas applies local fold smoothing, precomputed ambient visibility and
procedural tissue shading.

## Assembled cortical surface

[`cortex.glb`](cortex.glb) adapts the [FieldTrip pial surface](https://www.fieldtriptoolbox.org/template/anatomy/)
reconstructed with FreeSurfer from the [Colin 27 MRI template](https://nist.mni.mcgill.ca/colin-27-average-brain/).
See [Holmes et al. (1998)](https://doi.org/10.1097/00004728-199803000-00032)
and the [copyright and permission notice](COLIN27-LICENSE.txt) included in the GLB.
The surface is fitted to the atlas envelope, shaded, simplified and split
using approximate labels transferred from the base meshes. Those labels
are illustrative and subject to the base atlas restrictions above.
The offline bake regularizes low-confidence label edges along nearby folds.
The narrow rounded returns are illustrative, not measured cortical thickness.
Red vertex values encode occlusion and green values encode distance-based
lift weights. Neither channel encodes measured brain activity.
The cerebellum and brainstem retain their atlas geometry. Tissue colouring,
fine texture, highlights and cerebellar folia are simulated.

## Cranial bones

[cranium.glb](cranium.glb) adapts **BodyParts3D, © The Database Center for
Life Science**, licensed under [CC Attribution-ShareAlike 2.1 Japan](https://creativecommons.org/licenses/by-sa/2.1/jp/).
The adapted GLB is distributed under that same license. Eight cranial bones
from the [BodyParts3D v3.0 STL mirror](https://github.com/Kevin-Mattheus-Moerman/BodyParts3D/tree/2c83c698788cff57f6317bddcf712e7acfbea7d8)
were fitted approximately to the atlas, shaded, simplified and compressed.
See the [original archive](https://doi.org/10.18908/lsdba.nbdc00837-000)
and [Mitsuhashi et al.](https://doi.org/10.1093/nar/gkn613).

## Surface veins

The paths in [veins.glb](veins.glb) are a schematic illustration projected onto
the cortical envelope. They do not represent a measured vascular map.
See [Cerebral circulation, part 1](https://pmc.ncbi.nlm.nih.gov/articles/PMC8446242/).

## Specimen reference

[`risd-brain.jpg`](risd-brain.jpg) is the unmodified preview of
[Human Brain by RISD Nature Lab](https://sketchfab.com/3d-models/human-brain-06dd00c44ebd4b4c86475c6c5c33d500)
under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The optional Sketchfab embed displays the original scan separately.

## Persian content

The Persian overviews, expanded notes and examples in `atlas.json` are
educational summaries. References for further reading include

- [Purves et al., Neuroscience](https://www.ncbi.nlm.nih.gov/books/NBK10799/)
- [Grupe and Nitschke, Uncertainty and Anticipation in Anxiety](https://pmc.ncbi.nlm.nih.gov/articles/PMC4276319/)
- StatPearls on [cranial nerves](https://www.ncbi.nlm.nih.gov/books/NBK470353/),
  [brain arteries](https://www.ncbi.nlm.nih.gov/books/NBK549894/),
  [thalamus](https://www.ncbi.nlm.nih.gov/books/NBK542184/) and
  [cerebellum](https://www.ncbi.nlm.nih.gov/books/NBK538167/)

Additional references for the expanded readings include
[the cerebral hemispheres](https://www.ncbi.nlm.nih.gov/books/NBK549789/),
[ventricular system](https://www.ncbi.nlm.nih.gov/books/NBK532932/),
[brainstem](https://www.ncbi.nlm.nih.gov/books/NBK544297/),
[basal ganglia](https://www.ncbi.nlm.nih.gov/books/NBK27905/) and
[central nervous system](https://www.ncbi.nlm.nih.gov/books/NBK542179/).

## Topic readings

The expandable Persian readings link to their sources. The highlighted regions
are examples of networks discussed in research. They cannot establish a
diagnosis or show an individual’s brain activity. Additional reading covers
[ADHD and inhibitory control](https://pmc.ncbi.nlm.nih.gov/articles/PMC3196255/),
[cortical and striatal circuits](https://pmc.ncbi.nlm.nih.gov/articles/PMC9918667/),
[attention and sleep loss](https://pmc.ncbi.nlm.nih.gov/articles/PMC4288604/)
and [executive functions](https://pmc.ncbi.nlm.nih.gov/articles/PMC10008902/).

## Software

- three.js — MIT
- gltfpack / meshoptimizer — MIT
- Astro — MIT
- Fonts: Vazirmatn via Fontsource (SIL Open Font License)

## Cross-section volume

The tissue cut uses a cropped, compressed hemisphere of the symmetric
[ICBM 152 nonlinear 2009a T1 template](https://nist.mni.mcgill.ca/icbm-152-nonlinear-atlases-2009/),
from the [Nilearn conversion](https://github.com/nilearn/nilearn/blob/main/nilearn/datasets/data/mni_icbm152_t1_tal_nlin_sym_09a_converted.nii.gz).
See [McGill copyright and permission notice](MNI-LICENSE.txt), also included
in the compressed volume. The warm palette is illustrative. The average MRI
and the selectable meshes are different sources with approximate alignment.

## Head and neck

The additional facialBones, jaw, teeth, cervical, eyes, optic, faceMuscles
and neckMuscles GLBs adapt **BodyParts3D, © The Database Center for Life
Science** from the [same v3.0 mirror](https://github.com/Kevin-Mattheus-Moerman/BodyParts3D/tree/2c83c698788cff57f6317bddcf712e7acfbea7d8).
Each of these adapted GLBs is distributed under
[CC Attribution-ShareAlike 2.1 Japan](https://creativecommons.org/licenses/by-sa/2.1/jp/).
The selected FMA identifiers are listed in scripts/head.py. Meshes were
transformed, combined, shaded, simplified and compressed. Neck muscles
were trimmed at the lower edge of the display. The visible teeth are a
selection of permanent teeth. Iris, pupil and scleral detail is illustrative.
Muscle fibre directions are inferred from mesh axes and radial distance
around the eyes and mouth. They are intended for surface shading only.

The portrait uses synthetic front and profile textures based on two supplied photographs,
with facial relief estimated from the front texture using MediaPipe Face
Landmarker. The hair uses layered curves, a generated strand texture and procedural fibres. Profile depth, ears, scalp, hair and neck are approximations.
The cervical cord, roots, carotid and jugular paths are schematic.
Internal anatomy and EEG recordings do not describe the person portrayed.
The face and neck are surface models. Only the brain uses MRI slice data.

## Functional networks

left.bin and right.bin contain quantized fsaverage5 pial vertices and faces from
[Nilearn](https://github.com/nilearn/nilearn/tree/main/nilearn/datasets/data/fsaverage5)
([license](NILEARN-LICENSE.txt)), with the 100-parcel, 7-network annotations
and original identifiers in left.json and right.json from
[CBIG](https://github.com/ThomasYeoLab/CBIG/tree/master/stable_projects/brain_parcellation/Schaefer2018_LocalGlobal)
([license](CBIG-LICENSE.txt)). See [Schaefer et al.](https://doi.org/10.1093/cercor/bhx179)
and [Yeo et al.](https://doi.org/10.1152/jn.00338.2011).
Colours are adapted for this interface. These functional groupings do not map individual axons.

## Individual MRI reference and teaching-board thumbnails

[Colin 27 Average Brain 1998](https://nist.mni.mcgill.ca/colin-27-average-brain/),
Holmes et al., McGill MNI. See COLIN-LICENSE.txt (also embedded in colin.bin.gz).
For scripts/references.py, extract colin27_t1_tal_lin.nii and its _mask.nii
from [the NIfTI release](https://packages.bic.mni.mcgill.ca/mni-models/colin27/mni_colin27_1998_nifti.zip).
The display averages 27 scans of one volunteer. Masked, cropped in RAS+
to the viewer grid and quantized to 8 bits, retaining both hemispheres.
This reference and the symmetric group template have different registrations
and intensity scales. Neither represents a participant from the EEG lessons.

parts.webp is rendered from the board's existing meshes (see mesh credits and
restrictions above) by scripts/part-previews.cjs. The normalized sizes and
oblique view are intended for shape recognition only.

medial-temporal.jpg — McKeith IG, Boeve BF, Dickson DW, et al.
[Diagnosis and management of dementia with Lewy bodies: Fourth consensus
report of the DLB Consortium](https://doi.org/10.1212/WNL.0000000000004058).
Neurology 2017;89:88–100. [Edited by Lukelahood on Wikimedia Commons](https://commons.wikimedia.org/wiki/File:MRI_Alzheimer_Disease_and_Dementia_with_Lewy_Bodies.jpg),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). No further changes.

## Solid teaching pieces

[solid.glb](solid.glb) derives from the registered Colin 27 pial surface and
transferred atlas labels described above, with the same [Colin 27 permission
notice](COLIN27-LICENSE.txt) embedded in the file. The board interpolates the
surface labels inward and rounds the resulting cuts. The pale interior and
the partition boundaries are illustrative. They do not measure white matter
or cortical thickness. The separately movable deep structures use the base
atlas meshes.
