import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BrainDetail, refineTissue } from '../src/components/atlas/detail.ts';

function patch() {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshMatcapMaterial());
  mesh.material.userData.tissue = true;
  mesh.geometry.setAttribute(
    'visibility',
    new THREE.BufferAttribute(new Uint8Array([0, 128, 64, 255]), 1, true),
  );
  mesh.position.z = -2;
  mesh.updateMatrixWorld();
  return mesh;
}

test('subdivision preserves landmarks and shares edge vertices for scalar and RGBA occlusion', () => {
  const source = patch().geometry;
  const detail = refineTissue(source);
  assert.equal(source.index.count, 6);
  assert.equal(detail.index.count, 24);
  assert.equal(detail.attributes.position.count, 9);
  assert.deepEqual(detail.attributes.position.array.slice(0, 12), source.attributes.position.array);
  const rgba = Array.from(source.attributes.visibility.array).flatMap((v) => [v, 0, 0, 255]);
  source.setAttribute('visibility', new THREE.BufferAttribute(new Uint8Array(rgba), 4, true));
  assert.deepEqual(
    refineTissue(source).attributes.visibility.array,
    detail.attributes.visibility.array,
  );
});

test('nearby tissue refines incrementally and releases the extra meshes on zoom-out', () => {
  const detail = new BrainDetail();
  const camera = new THREE.PerspectiveCamera();
  const meshes = Array.from({ length: 12 }, patch);
  const original = meshes.map((m) => m.geometry);
  meshes[0].material.visible = false;
  meshes[1].material.userData.tissue = false;
  meshes[2].position.x = 30;
  meshes[2].updateMatrixWorld();
  meshes[3].material.clippingPlanes = [new THREE.Plane(new THREE.Vector3(1, 0, 0), -1)];
  const refined = () => meshes.filter((m, i) => m.geometry !== original[i]);
  assert.ok(detail.update(camera, meshes, true));
  assert.equal(refined().length, 1);
  for (let i = 0; i < 10; i++) detail.update(camera, meshes, true);
  assert.deepEqual(refined(), meshes.slice(4));
  let disposed = 0;
  for (const mesh of refined()) mesh.geometry.addEventListener('dispose', () => disposed++);
  assert.equal(detail.update(camera, meshes, false), false);
  assert.equal(disposed, 8);
  assert.equal(refined().length, 0);
});

test('refinement keeps the cortical rim anchored and interpolates the lift across folds', () => {
  const geometry = patch().geometry;
  geometry.setAttribute(
    'liftWeight',
    new THREE.BufferAttribute(new Uint8Array([0, 0, 255, 255]), 1, true),
  );
  const refined = refineTissue(geometry);
  const weights = refined.getAttribute('liftWeight');
  assert.equal(weights.count, refined.attributes.position.count);
  for (let i = 0; i < weights.count; i++) {
    const expected = 0.5 - refined.attributes.position.getY(i);
    assert.ok(Math.abs(expected - weights.getX(i)) < 1 / 255);
  }
});
