import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { sites } from '../src/components/atlas/eeg/cap.ts';
import {
  cases,
  bandPower,
  compare,
  decodeRecording,
  sampleAt,
} from '../src/components/atlas/eeg/recordings.ts';

test('band power rejects DC and recovers the mean square of a 10 Hz waveform', () => {
  const signal = Float32Array.from(
    { length: 640 },
    (_, i) => 75 + 10 * Math.sin((2 * Math.PI * i) / 16),
  );
  assert.ok(Math.abs(bandPower(signal, 160, 8, 13) - 50) < 0.01);
  assert.ok(bandPower(signal, 160, 4, 7) < 0.001);
});

// Independent NumPy rFFT results from the original EDF excerpts, in µV².
const expected = {
  rest: [231.75, 1631.37],
  hand: [247.46, 124.41],
  imagine: [145.05, 175.47],
  math: [83.99, 30.04],
  closed: [1560.7, 6202.08],
  execution: [180.18, 202.31],
  feet: [231.49, 243.1],
  fists: [270.08, 143.46],
  'mental-sides': [198.17, 190.55],
  open: [172.8, 231.28],
  parietal: [60.78, 46.75],
  repeat: [202.31, 260.6],
  sides: [61.08, 87.92],
  sustained: [25.22, 18.53],
  'think-feet': [190.38, 206.47],
  'think-fists': [249.62, 197.66],
};
for (const lesson of cases) {
  test('EEG sample counts and power for ' + lesson.id, async () => {
    const bytes = await readFile(new URL('../public/eeg/' + lesson.id + '.bin', import.meta.url));
    const data = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
    assert.equal(data.length, 8 * lesson.rate * lesson.channels.length);
    assert.ok(data.every(Number.isFinite));
    const result = compare(decodeRecording(lesson, data).windows);
    for (const i of [0, 1]) {
      assert.ok(Math.abs(result.power[i] - expected[lesson.id][i]) < 0.005);
      const start = (i * data.length) / 2;
      const power = bandPower(
        data.subarray(start, start + lesson.rate * 4),
        lesson.rate,
        lesson.low,
        lesson.high,
      );
      assert.ok(Math.abs(power - expected[lesson.id][i]) < 0.005);
    }
  });
}

test('removing a paired second can reverse the lead channel without changing the original comparison', () => {
  const windows = [
    [
      [1, 2, 2, 2],
      [1, 1, 1, 1],
    ],
    [
      [8, 1, 1, 1],
      [2, 2, 2, 2],
    ],
  ];
  assert.deepEqual(compare(windows, 0).changes, [-50, 100]);
  assert.deepEqual(compare(windows).power, [1.75, 2.75]);
});

test('the replay and setup use valid, correctly lateralized scalp sites', () => {
  assert.equal(Object.keys(sites).length, 19);
  for (const lesson of cases) {
    assert.equal(new Set(lesson.channels).size, 4);
    for (const channel of lesson.channels) assert.ok(channel in sites);
  }
  for (const [name, [x, z]] of Object.entries(sites)) {
    if (name.endsWith('z')) assert.equal(x, 0);
    else assert.equal(Math.sign(x), Number(name.at(-1)) % 2 ? -1 : 1);
    if (name.startsWith('O')) assert.ok(z < 0);
    if (name.startsWith('F')) assert.ok(z > 0);
  }
});

test('cursor reads the correct channel and never interpolates across the join', () => {
  const recording = {
    halves: [
      [
        [0, 1, 2, 3],
        [4, 5, 6, 7],
      ],
      [
        [9, 8, 7, 6],
        [3, 2, 1, 0],
      ],
    ],
  };
  assert.equal(sampleAt(recording, 1, -1), 4);
  assert.equal(sampleAt(recording, 0, 3.999), 3);
  assert.equal(sampleAt(recording, 0, 4), 9);
  assert.equal(sampleAt(recording, 1, 4.999), 3);
  assert.equal(sampleAt(recording, 1, 8), 0);
});
