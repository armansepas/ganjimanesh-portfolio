import { test } from 'node:test';
import assert from 'node:assert/strict';
import { waitForFrame } from '../src/components/atlas/first-frame.ts';

function fakeContext(statuses) {
  const fence = {};
  return {
    TIMEOUT_EXPIRED: 1, CONDITION_SATISFIED: 2, WAIT_FAILED: 3,
    fenceSync: () => fence,
    flush() { this.flushed = true; },
    clientWaitSync(sync, flags, timeout) {
      assert.equal(sync, fence);
      assert.equal(this.flushed, true);
      assert.equal(timeout, 0);
      assert.ok(statuses.length);
      return statuses.shift();
    },
    isContextLost: () => false,
    deleteSync(sync) { assert.equal(sync, fence); this.deleted = true; },
  };
}

test('the loader waits for the GPU across paints without blocking', async () => {
  const gl = fakeContext([1, 1, 2]);
  const paints = [];
  globalThis.requestAnimationFrame = callback => paints.push(callback);
  try {
    const ready = waitForFrame(gl);
    for (let i = 0; i < 3; i++) {
      assert.equal(gl.deleted, undefined);
      assert.equal(paints.length, 1);
      paints.shift()();
      await Promise.resolve();
    }
    await ready;
    assert.equal(gl.deleted, true);
    assert.equal(paints.length, 0);
  } finally {
    delete globalThis.requestAnimationFrame;
  }
});

test('failed GPU waits release the fence and report the failure', async () => {
  const gl = fakeContext([3]);
  globalThis.requestAnimationFrame = callback => callback();
  try {
    await assert.rejects(waitForFrame(gl), /WebGL frame failed/);
    assert.equal(gl.deleted, true);
  } finally {
    delete globalThis.requestAnimationFrame;
  }
});
