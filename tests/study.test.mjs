import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { networks } from '../src/data/networks.ts';

const asset = (name) => readFile(new URL('../public/brain-atlas/' + name, import.meta.url));
const atlas = JSON.parse(await asset('atlas.json'));
test('all modeled parts have teaching notes and every topic has a sourced review question', () => {
  const notes = new Set();
  function check(r) {
    if (r.model) {
      assert.match(r.lesson, /\p{Script=Arabic}/u);
      assert.ok(!notes.has(r.lesson));
      notes.add(r.lesson);
      assert.equal(new URL(r.reference).protocol, 'https:');
    }
    r.children.forEach(check);
  }
  atlas.regions.forEach(check);
  assert.equal(notes.size, 132);
  for (const t of atlas.layers) {
    assert.match(t.question, /؟$/u);
    assert.match(t.answer, /\p{Script=Arabic}/u);
    assert.equal(new URL(t.source).protocol, 'https:');
  }
});
test('Schaefer parcels map to all seven networks on both fsaverage5 hemispheres', async () => {
  const ids = new Set();
  for (const side of ['left', 'right']) {
    const data = await asset(side + '.bin'),
      names = JSON.parse(await asset(side + '.json'));
    const offset = 6 * (10242 + 20480);
    assert.equal(data.length, offset + 10242);
    for (let i = 10242 * 6; i < offset; i += 2) assert.ok(data.readUInt16LE(i) < 10242);
    const labels = new Set(data.subarray(offset));
    assert.equal(labels.size, 51);
    labels.delete(0);
    const keys = new Set();
    for (const id of labels) {
      const name = names[id];
      assert.ok(name.startsWith('7Networks_' + (side === 'left' ? 'LH' : 'RH') + '_'));
      ids.add(name);
      keys.add(name.split('_')[2]);
    }
    assert.deepEqual(keys, new Set(networks.map((n) => n[0])));
  }
  assert.equal(ids.size, 100);
  for (const n of networks) assert.ok(atlas.layers.some((t) => t.id === n[5]));
});

test('board thumbnails cover every part once and match the 11-column sprite', async () => {
  const order = JSON.parse(await readFile('src/data/part-order.json', 'utf8'));
  const codes = [];
  function collect(region) {
    if (region.model) codes.push(region.code);
    region.children.forEach(collect);
  }
  atlas.regions.forEach(collect);
  assert.deepEqual(order.sort(), codes.sort());
  const webp = await asset('parts.webp');
  assert.equal(webp.toString('ascii', 8, 16), 'WEBPVP8X');
  assert.equal(webp.readUIntLE(24, 3) + 1, 11 * 144);
  assert.equal(webp.readUIntLE(27, 3) + 1, Math.ceil(order.length / 11) * 108);
});

test('Colin 27 retains distinct left and right voxels and embedded attribution', async () => {
  const { gunzipSync } = await import('node:zlib');
  const file = gunzipSync(await asset('colin.bin.gz'));
  assert.ok(file.subarray(0, file.indexOf(0)).equals(await asset('COLIN-LICENSE.txt')));
  const volume = file.subarray(file.indexOf(0) + 1);
  assert.equal(volume.length, 151 * 188 * 156);
  assert.ok(volume.some((v, i) => i % 151 === 50 && v !== volume[i + 50]));
});

test('clinical topics and study effect links resolve to atlas content', async () => {
  const { conditions, effects } = await import('../src/data/clinical.ts');
  const codes = JSON.parse(await readFile('src/data/part-order.json', 'utf8'));
  for (const condition of conditions) {
    assert.ok(atlas.layers.some((t) => t.id === condition.id));
    assert.ok(condition.sources.length >= 2);
    for (const [, url] of condition.sources) assert.equal(new URL(url).protocol, 'https:');
  }
  for (const [, code, d] of effects) {
    assert.ok(codes.includes(code));
    assert.ok(d < 0 && d > -0.2);
  }
});

test('clinical EEG channel windows are distinct and fit the shared scales', async () => {
  for (const [id, rate, limit] of [
    ['memory', 500, 50],
    ['seizure', 256, 400],
  ]) {
    const bytes = await readFile('public/eeg/' + id + '.f32');
    const values = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
    assert.equal(values.length, 2 * 3 * 12 * rate);
    assert.ok(values.every((v) => Math.abs(v) <= limit));
    const peaks = new Set();
    for (let i = 0; i < values.length; i += 4 * rate)
      peaks.add(Math.max(...values.subarray(i, i + 4 * rate)));
    assert.ok(peaks.size >= 15);
  }
});
