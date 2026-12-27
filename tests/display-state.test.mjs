import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveDisplay, restoreDisplay } from '../src/components/atlas/display-state.ts';

function fixture() {
  return {
    root: { classList: { contains: () => false } },
    sliceAxis: 2,
    sliceValue: -0.42,
    surfaceOpacity: 0.32,
    spread: 0.24,
    sections: { open: true, grayscale: true },
    boneOpacity: 0.7,
    appearance: 'paper',
    tissue: { light: { value: 1.15 } },
    enabled: new Set(['cranium']),
    overlays: { opacity: new Map([['cranium', 0.29]]) },
  };
}

test('the entire display survives a guide visit without saving temporary EEG values', () => {
  let saved;
  const source = fixture();
  const target = fixture();
  Object.assign(target, {
    sliceAxis: 0,
    sliceValue: 1,
    spread: 0,
    surfaceOpacity: 1,
    appearance: 'tissue',
    boneOpacity: 0.08,
    sections: { open: false },
    tissue: { light: { value: 1 } },
    overlays: { opacity: new Map() },
  });
  globalThis.sessionStorage = {
    getItem: () => saved,
    setItem: (_, value) => {
      saved = value;
    },
  };
  saveDisplay(source);
  saveDisplay({ ...source, sliceValue: 1, root: { classList: { contains: () => true } } });
  target.enabled = new Set(restoreDisplay(target, ['cranium']));
  assert.deepEqual({ ...target, root: null }, { ...source, root: null });
});

test('damaged or unavailable session storage leaves a usable display', () => {
  const atlas = fixture();
  globalThis.sessionStorage = {
    getItem: () => JSON.stringify({ sliceAxis: 9, sliceValue: -2, light: 9, layers: ['unknown'] }),
  };
  assert.deepEqual(restoreDisplay(atlas, ['cranium']), []);
  assert.equal(atlas.sliceValue, -0.42);
  assert.equal(atlas.sliceAxis, 2);
  assert.equal(atlas.tissue.light.value, 1.15);
  globalThis.sessionStorage = {
    getItem: () => {
      throw new Error('disabled');
    },
  };
  assert.deepEqual(restoreDisplay(atlas, ['cranium']), []);
  assert.doesNotThrow(() => saveDisplay(atlas));
});
