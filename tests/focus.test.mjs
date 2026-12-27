import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { RegionLift } from '../src/components/atlas/focus.ts';

test('lifting a region preserves projected size and restores the picking matrix', () => {
  const lift = new RegionLift();
  const camera = new THREE.PerspectiveCamera(34, 1.5, 0.05, 100);
  camera.position.set(5, 2, 4);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  mesh.userData.code = 'surface';
  mesh.scale.setScalar(0.4);
  mesh.updateMatrixWorld();
  const rest = mesh.matrixWorld.clone();
  const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(0.036);
  const project = (x) => new THREE.Vector3(x, 0, 0).applyMatrix4(mesh.matrixWorld).project(camera);
  const start = project(-1);
  const width = project(1).x - start.x;
  lift.update('surface', null, 0.016, true);
  lift.render([mesh], up, null, camera, () => {
    assert.ok(project(-1).y > start.y);
    assert.ok(Math.abs(project(1).x - project(-1).x - width) < 1e-10);
  });
  assert.ok(mesh.matrixWorld.equals(rest));
  assert.ok(mesh.matrixWorldAutoUpdate);
});

test('selection stays raised while hover changes and settles on dismissal', () => {
  const lift = new RegionLift();
  lift.update('a', null, 0.016, false);
  assert.ok(lift.amount('a') > 0 && lift.amount('a') < 1);
  for (let i = 0; i < 30; i++) lift.update('b', 'a', 0.016, false);
  assert.equal(lift.amount('a'), 1);
  assert.equal(lift.amount('b'), 1);
  for (let i = 0; i < 30; i++) lift.update(null, 'a', 0.016, false);
  assert.equal(lift.amount('b'), 0);
  assert.equal(lift.amount('a'), 1);
  lift.update(null, null, 0, true);
  assert.equal(lift.amount('a'), 0);
});

test('cortical lift uses a shared shader offset without translating the picking surface', () => {
  const lift = new RegionLift();
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial());
  mesh.userData.code = 'cortex';
  mesh.userData.rise = new THREE.Vector3();
  const up = new THREE.Vector3(0, 0.02, 0);
  lift.update('cortex', null, 0.016, true);
  const rest = mesh.matrixWorld.clone();
  lift.render([mesh], up, null, null, () => {
    assert.ok(mesh.matrixWorld.equals(rest));
    assert.ok(mesh.userData.rise.equals(up));
  });
  assert.equal(mesh.userData.rise.length(), 0);
});
