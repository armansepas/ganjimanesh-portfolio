import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Crank } from '../src/components/atlas/crank.ts';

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
