import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readings } from '../src/data/readings.ts';

test('each guide topic has a distinct Persian example and links to another topic', async () => {
  const atlas = JSON.parse(await readFile(new URL('../public/brain-atlas/atlas.json', import.meta.url)));
  const ids = new Set(atlas.layers.map(layer => layer.id));
  assert.deepEqual(new Set(Object.keys(readings)), ids);
  const examples = new Set();
  for (const [id, [heading, text, next]] of Object.entries(readings)) {
    assert.match(heading, /\p{Script=Arabic}/u);
    assert.match(text, /\p{Script=Arabic}/u);
    assert.ok(ids.has(next) && next !== id, id);
    examples.add(text);
  }
  assert.equal(examples.size, ids.size);
});
