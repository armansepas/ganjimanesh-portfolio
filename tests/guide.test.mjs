import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readings } from '../src/data/readings.ts';

test('each guide topic has a distinct Persian example and links to another topic', async () => {
  const atlas = JSON.parse(
    await readFile(new URL('../public/brain-atlas/atlas.json', import.meta.url)),
  );
  const ids = new Set(atlas.layers.map((layer) => layer.id));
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

test('every activity and MRI landmark resolves to an actual lesson, network or structure', async () => {
  const { activities, mriLandmarks } = await import('../src/data/readings.ts');
  const { networks } = await import('../src/data/networks.ts');
  const { cases } = await import('../src/components/atlas/eeg/recordings.ts');
  const atlas = JSON.parse(
    await readFile(new URL('../public/brain-atlas/atlas.json', import.meta.url)),
  );
  const modeled = new Set();
  function visit(r) {
    if (r.model) modeled.add(r.code);
    r.children.forEach(visit);
  }
  atlas.regions.forEach(visit);
  const ids = new Set(atlas.layers.map((layer) => layer.id));
  assert.deepEqual(new Set(Object.keys(activities)), ids);
  for (const [id, [label, href, prompt]] of Object.entries(activities)) {
    assert.match(label, /\p{Script=Arabic}/u);
    assert.match(prompt, /\p{Script=Arabic}/u);
    const url = new URL(href, 'https://atlas.example');
    assert.equal(url.origin, 'https://atlas.example');
    const part = url.searchParams.get('part');
    if (url.pathname === '/') assert.ok(modeled.has(url.hash.slice(1)), id);
    else if (url.pathname === '/networks/')
      assert.ok(
        networks.some((n) => n[0] === url.searchParams.get('net')),
        id,
      );
    else if (url.pathname === '/board/') assert.ok(!part || modeled.has(part), id);
    else if (url.pathname === '/encyclopedia/eeg/')
      assert.ok(
        cases.some((c) => c.id === url.hash.slice(1)),
        id,
      );
    else
      assert.ok(
        [...ids].some((slug) => href === '/encyclopedia/' + slug + '/'),
        id,
      );
  }
  for (const [code, [, href]] of Object.entries(mriLandmarks)) {
    assert.ok(modeled.has(code));
    const url = new URL(href, 'https://atlas.example');
    assert.equal(url.pathname, '/mri/');
    for (const [axis, min, max] of [
      ['x', -75, 75],
      ['y', -110, 77],
      ['z', -72, 83],
    ]) {
      assert.ok(url.searchParams.has(axis));
      const value = Number(url.searchParams.get(axis));
      assert.ok(Number.isInteger(value) && value >= min && value <= max);
    }
  }
});

test('handbook chapters have searchable, sourced Persian lessons and resolvable companions', async () => {
  const { chapters, handbook } = await import('../src/data/handbook.ts');
  const atlas = JSON.parse(
    await readFile(new URL('../public/brain-atlas/atlas.json', import.meta.url)),
  );
  const ids = [...atlas.layers.map((t) => t.id), ...handbook.map((t) => t.slug)];
  const routes = new Set(ids);
  assert.equal(routes.size, ids.length);
  assert.deepEqual(new Set(handbook.map((t) => t.group)), new Set(Object.keys(chapters)));
  assert.equal(new Set(handbook.map((t) => t.example)).size, handbook.length);
  for (const t of handbook) {
    assert.match(t.slug, /^[a-z-]+$/);
    assert.match(t.english, /[a-z]/i);
    for (const text of [t.title, t.description, t.explanation, t.example, t.question, t.answer])
      assert.match(text, /\p{Script=Arabic}/u, t.slug);
    assert.ok(t.sources.length);
    for (const link of t.sources) assert.equal(new URL(link).protocol, 'https:', t.slug);
    assert.ok(t.links.length >= 2);
    for (const id of t.links) assert.ok(id !== t.slug && routes.has(id), t.slug + ' → ' + id);
  }
  assert.ok(handbook.find((t) => t.slug === 'ptg').links.includes('ptsd'));
});

test('documentation search ranks titles and aliases ahead of body matches and preserves Persian excerpts', async () => {
  const { makeSearch, excerpt } = await import('../src/components/guide/search.ts');
  const body = 'پژوهش دربارهٔ هیپوکامپ و رشد پس از سانحه';
  const search = makeSearch([
    ['حافظه', '/memory', 'یادگیری', 'memory', body],
    ['هیپوکامپ', '/hip', 'مغز', 'Hippocampus', ''],
    ['رشد پس از سانحه (PTG)', '/ptg', 'تروما', 'Post-traumatic growth', ''],
  ]);
  assert.equal(search('هيپو كامپ')[0][1], '/hip');
  assert.equal(search('ptg')[0][1], '/ptg');
  assert.equal(search('post traumatic growth')[0][1], '/ptg');
  assert.equal(search('پژوهش سانحه')[0][1], '/memory');
  assert.match(excerpt('هيپوكامپ', 'حافظه', 'memory', body), /هیپوکامپ/);
  assert.equal(search('  ').length, 0);
});

test('handbook sections have unique destinations and citations from their own article', async () => {
  const { handbook } = await import('../src/data/handbook.ts');
  for (const { slug, reading, sources } of handbook) {
    assert.ok(reading.length >= 2, slug);
    assert.equal(new Set(reading.map((s) => s.id)).size, reading.length, slug);
    for (const section of reading) {
      assert.match(section.title, /\p{Script=Arabic}/u, slug);
      assert.ok(section.paragraphs.length, slug);
      for (const { text, source } of section.paragraphs) {
        assert.match(text, /\p{Script=Arabic}/u, slug);
        assert.ok(source && sources.includes(source), slug);
      }
    }
  }
});

test('all atlas topics have searchable Persian insights with distinct anchors', async () => {
  const { insights } = await import('../src/data/topic-insights.ts');
  const atlas = JSON.parse(await readFile(new URL('../public/brain-atlas/atlas.json', import.meta.url)));
  assert.deepEqual(new Set(Object.keys(insights)), new Set(atlas.layers.map(t => t.id)));
  for (const [slug, items] of Object.entries(insights)) {
    assert.ok(items.length, slug);
    assert.equal(new Set(items.map(item => item.id)).size, items.length);
    for (const item of items) {
      assert.match(item.title, /\p{Script=Arabic}/u);
      assert.match(item.text, /\p{Script=Arabic}/u);
      if (item.source) assert.equal(new URL(item.source).protocol, 'https:');
    }
  }
});
