"""Fit a radial head surface from portrait.webp and the MediaPipe face_landmarker.task model.
Run with numpy, scipy, mediapipe and Pillow. Writes quantized xyz rings in atlas coordinates.
"""

import sys
import numpy as np
from scipy.interpolate import RBFInterpolator, PchipInterpolator
from scipy.ndimage import gaussian_filter
from pathlib import Path

out = Path("public/brain-atlas")


def landmarks():
    import mediapipe as mp
    from PIL import Image

    v = mp.tasks.vision
    options = v.FaceLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(model_asset_path=sys.argv[1])
    )
    image = mp.Image(
        image_format=mp.ImageFormat.SRGB,
        data=np.array(Image.open(out / "portrait.webp").convert("RGB")),
    )
    with v.FaceLandmarker.create_from_options(options) as detector:
        return (
            np.array(
                [[p.x, p.y, p.z] for p in detector.detect(image).face_landmarks[0]]
            )
            * 460
        )


def bake(pts):
    # Regularize the single-view depth estimate, then blend the cheeks
    # into an inferred vault, jaw and occiput outside the landmark hull.
    depth = RBFInterpolator(pts[:468, :2], pts[:468, 2], smoothing=14)
    rings = np.array(
        [
            [-16.9, 0.02, 8.9, 8.86],
            [-16.6, 2.2, 10.2, 5],
            [-16, 3.7, 10.9, 2.7],
            [-15, 5, 11.3, 1],
            [-13, 6.35, 11.5, -2],
            [-11, 7.1, 11.6, -5.8],
            [-9, 7.45, 11.6, -8.9],
            [-6, 7.9, 11.15, -11],
            [-3, 8.32, 11.1, -11.47],
            [0, 8.42, 11.05, -11.23],
            [2, 8.1, 10.5, -10.7],
            [4, 7.54, 9.4, -9.7],
            [6, 6.18, 7.5, -8.1],
            [7.5, 4.35, 5.3, -5.9],
            [8.4, 2.34, 3.1, -3.5],
            [8.75, 0.01, -0.2, -0.22],
        ]
    )
    t, y = np.meshgrid(
        np.linspace(-np.pi, np.pi, 240, endpoint=False), np.linspace(-16.9, 8.75, 209)
    )
    width, front, back = PchipInterpolator(rings[:, 0], rings[:, 1:])(y).transpose(
        2, 0, 1
    )
    x = width * np.sin(t)
    z = (front + back) / 2 + np.cos(t) * (front - back) / 2
    u, v = 232 + x * 18, 202 - (y + 4.75) * 18

    def smooth(a):
        a = np.clip(a, 0, 1)
        return a * a * (3 - 2 * a)

    mix = (
        smooth((np.cos(t) - 0.24) / 0.48)
        * smooth((y + 16.9) / 1.8)
        * smooth((3 - y) / 5.8)
    )
    mask = mix > 0
    target = 10.65 - depth(np.c_[u[mask], v[mask]]) * 0.05
    z[mask] += mix[mask] * (target - z[mask])
    z = gaussian_filter(z, 0.72, mode=["nearest", "wrap"])
    lower = smooth((abs(x) - 2.7) / 2.7) * smooth((-y - 6) / 4)
    z += lower * (gaussian_filter(z, 3.6, mode=["nearest", "wrap"]) - z)
    # The depth fit falls off abruptly at the mandible where landmarks end.
    # Relax the jaw contour without flattening the central chin or lips.
    angle = abs(t)
    jaw = smooth((-y - 10.5) / 4) * smooth((angle - 0.26) / 0.53)
    jaw *= smooth((y + 16.9) / 1.12)
    z += jaw * (gaussian_filter(z, (6.5, 4), mode=["nearest", "wrap"]) - z)

    # Fine relief along the upper eyelids, lip seam and nostril margins.
    # These coordinates follow the generated portrait, not clinical measurements.
    def bell(dist):
        return np.exp(-np.square(dist))

    lid = 195.8 + 0.013 * (abs(u - 232) - 61) ** 2
    lashes = bell((v - lid) / 2.15) * bell((abs(x) - 3.38) / 1.32)
    lips = bell(x / 2.28) * bell((v - 340 + 0.38 * x * x) / 1.94)
    ala = bell((abs(x) - 0.98) / 0.32) * bell((v - 290) / 2.45)
    z += mix * (0.066 * lashes - 0.085 * lips - 0.11 * ala)
    mesh = np.stack((x - 0.2, y, z), axis=-1)
    (mesh * 1000).round().astype("<i2").tofile(out / "portrait.bin")


if __name__ == "__main__":
    bake(landmarks())
