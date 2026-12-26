import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Crank, Flywheel } from '../src/components/atlas/crank.ts';

for (const sign of [1, -1]) {
  test('five full turns finish the grinder with direction ' + sign, () => {
    const crank = new Crank();
    const angle = (i) => {
      const a = (sign * i * Math.PI) / 8;
      return Math.atan2(Math.sin(a), Math.cos(a));
    };
    for (let i = 0; i < 80; i++) {
      assert.ok(crank.progress < 1);
      crank.drag(angle(i), angle(i + 1));
    }
    assert.equal(crank.clockwise, sign === -1);
    assert.equal(crank.progress, 1);
    const finalAngle = crank.angle;
    crank.step();
    assert.equal(crank.angle, finalAngle);
  });
}

test('reversing and retracing a turn keeps the previous progress', () => {
  const crank = new Crank();
  crank.drag(0, Math.PI / 2);
  const progress = crank.progress;
  assert.equal(progress, 0.05);
  for (let i = 0; i < 10; i++) {
    crank.drag(Math.PI / 2, 0);
    assert.equal(crank.progress, progress);
    crank.drag(0, Math.PI / 2);
    assert.equal(crank.progress, progress);
  }
  crank.step();
  assert.equal(crank.progress, 0.1);
});

test('keyboard and new game start independently', () => {
  const crank = new Crank();
  for (let i = 0; i < 20; i++) crank.step();
  assert.equal(crank.progress, 1);
  assert.equal(new Crank().progress, 0);
});

test('a single tap rolls to a stop without instant jumps', () => {
  const wheel = new Flywheel();
  wheel.tap();
  const samples = Array.from({ length: 120 }, () => wheel.tick(1 / 60));
  assert.ok(samples[0] > 0 && samples[0] < samples[3]);
  assert.ok(Math.max(...samples) <= Math.PI / 15);
  assert.ok(Math.abs(samples.reduce((a, b) => a + b, 0) - 1.1 * Math.PI) < 0.002);
  assert.equal(wheel.moving, false);
});

test('holding Space finishes at a similar time across frame rates without key repeat', () => {
  for (const fps of [24, 60, 120]) {
    const wheel = new Flywheel();
    const crank = new Crank();
    wheel.held = true;
    for (let i = 0; i < fps * 3; i++) {
      crank.step(wheel.tick(1 / fps));
      if (i === fps) assert.ok(crank.progress > 0.34 && crank.progress < 0.42);
    }
    assert.equal(crank.progress, 1);
    wheel.stop();
    assert.equal(wheel.tick(1 / fps), 0);
  }
});

test('quick taps queue enough momentum to finish and cancellation clears the queue', () => {
  const wheel = new Flywheel();
  const crank = new Crank();
  for (let i = 0; i < 10; i++) wheel.tap();
  for (let i = 0; i < 240; i++) crank.step(wheel.tick(1 / 60));
  assert.equal(crank.progress, 1);
  wheel.tap();
  wheel.stop();
  assert.equal(wheel.moving, false);
});
