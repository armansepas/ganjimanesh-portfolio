import * as THREE from 'three';
import type { Piece } from './pieces';

// Apply each drag around axes in the viewer's plane, even after a vertical turn.
const orientation = new THREE.Euler();
const previous = new THREE.Quaternion();
const delta = new THREE.Quaternion();
const axis = new THREE.Vector3();
export function rotate(p: Piece, dx: number, dy: number) {
  const length = Math.hypot(dx, dy);
  if (!length) return;
  orientation.set(p.rx, p.ry, p.rz ?? 0);
  delta.setFromAxisAngle(axis.set(dy, dx, 0).normalize(), length * 0.012);
  orientation.setFromQuaternion(delta.multiply(previous.setFromEuler(orientation)));
  p.rx = orientation.x;
  p.ry = orientation.y;
  p.rz = orientation.z;
}
