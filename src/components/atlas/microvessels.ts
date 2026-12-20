import * as THREE from 'three';

// Two masks in one texture. Grow tapered tributaries from a shared midline,
// then interleave smaller, warmer branches. These are illustrative paths.
export function microvessels() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 2048;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  ctx.lineCap = 'round';
  let vein = true;
  let seed = 34913;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

  function grow(
    x: number,
    y: number,
    angle: number,
    length: number,
    width: number,
    depth: number,
    root = true,
  ) {
    const steps = Math.ceil(length / Math.max(4, width * 1.65));
    const stride = length / steps;
    let turn = 0;
    let fork = 0.09 + random() * 0.15;
    let side = random() < 0.5 ? 1 : -1;
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const taper = root ? Math.min(1, (t + 0.015) * 6) : 1;
      const diameter = width * (1 - 0.91 * t) * taper;
      turn = turn * 0.62 + (random() - 0.5) * 0.32;
      angle += turn;
      ctx.beginPath();
      ctx.moveTo(x, y);
      x += stride * Math.cos(angle);
      y += stride * Math.sin(angle);
      ctx.lineTo(x, y);
      ctx.lineWidth = Math.max(0.55, diameter);
      const tone = Math.round(211 * Math.min(1, diameter * 0.72, (1 - t) * 6));
      ctx.strokeStyle = vein ? `rgb(0,${tone},0)` : `rgb(${tone},0,0)`;
      ctx.stroke();
      if (x < 0 || x > canvas.width || y < 0 || y > canvas.height) break;
      if (depth && t >= fork) {
        grow(
          x,
          y,
          angle + side * (0.42 + random() * 0.76),
          length * (0.22 + random() * 0.24),
          diameter * 0.66,
          depth - 1,
          false,
        );
        side *= -1;
        fork += 0.16 + random() * 0.17;
      }
    }
  }

  for (const side of [-1, 1]) {
    for (let i = -6; i <= 6; i++) {
      const y = i * 118 + random() * 65;
      const angle = (side < 0 ? Math.PI : 0) + side * (y / 1100 + random() * 0.55 - 0.25);
      grow(1024 + side * 12, 1024 + y, angle, 590 + random() * 440, 4.2 + random() * 3.5, 3);
    }
  }
  for (let i = 0; i < 90; i++) {
    grow(
      random() * 2048,
      random() * 2048,
      random() * Math.PI * 2,
      240 + random() * 320,
      2.4 + random() * 2.5,
      3,
    );
  }
  vein = false;
  for (let i = 0; i < 950; i++) {
    grow(
      random() * 2048,
      random() * 2048,
      random() * Math.PI * 2,
      90 + random() * 250,
      1.1 + random() * 1.8,
      2,
    );
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}
