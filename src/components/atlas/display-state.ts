import type { BrainAtlas } from './brain-atlas';
import type { Layer } from './layers';

const key = 'atlas.display.v1';

export function saveDisplay(atlas: BrainAtlas) {
  if (atlas.root.classList.contains('has-lab')) return;
  const { sliceAxis, sliceValue, spread, surfaceOpacity, appearance, boneOpacity } = atlas;
  try {
    sessionStorage.setItem(
      key,
      JSON.stringify({
        sliceAxis,
        sliceValue,
        spread,
        surfaceOpacity,
        appearance,
        boneOpacity,
        light: atlas.tissue.light.value,
        open: atlas.sections.open,
        grayscale: atlas.sections.grayscale,
        layers: [...atlas.enabled],
        opacity: Object.fromEntries(atlas.overlays.opacity),
      }),
    );
  } catch {
    /* Private browsing may disable storage. */
  }
}

export function restoreDisplay(atlas: BrainAtlas, keys: Layer[]): Layer[] {
  try {
    const data = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (!data) return [];
    const valid = (v: number, min = 0, max = 1) => Number.isFinite(v) && v >= min && v <= max;
    if ([0, 1, 2].includes(data.sliceAxis)) atlas.sliceAxis = data.sliceAxis;
    if (valid(data.sliceValue, -0.95)) atlas.sliceValue = data.sliceValue;
    atlas.sections.open = data.open === true && atlas.sliceValue < 1;
    if (typeof data.grayscale === 'boolean') atlas.sections.grayscale = data.grayscale;
    if (valid(data.spread)) atlas.spread = data.spread;
    if (valid(data.surfaceOpacity)) atlas.surfaceOpacity = data.surfaceOpacity;
    if (valid(data.boneOpacity, 0.08)) atlas.boneOpacity = data.boneOpacity;
    if (valid(data.light, 0.55, 1.45)) atlas.tissue.light.value = data.light;
    if (['tissue', 'paper', 'regions'].includes(data.appearance))
      atlas.appearance = data.appearance;
    for (const layer of keys) {
      const opacity = data.opacity?.[layer];
      if (valid(opacity, 0.04)) atlas.overlays.opacity.set(layer, opacity);
    }
    return keys.filter((layer) => Array.isArray(data.layers) && data.layers.includes(layer));
  } catch {
    return [];
  }
}
