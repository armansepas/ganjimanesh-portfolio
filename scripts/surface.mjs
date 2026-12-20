// Export the registered surface in atlas coordinates for offline shading.
import { Vector3, Matrix3 } from 'three';
import { readFileSync } from 'node:fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const bytes = readFileSync('public/brain-atlas/surface.glb');
const { scene } = await new GLTFLoader()
  .setMeshoptDecoder(MeshoptDecoder)
  .parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
scene.updateMatrixWorld();
scene.traverse((node) => {
  if (!node.isMesh) return;
  const geo = node.geometry;
  const attr = (name) => {
    const a = geo.getAttribute(name);
    return Array.from({ length: a.count }, (_, i) => {
      const v = new Vector3().fromBufferAttribute(a, i);
      return (
        name === 'position'
          ? v.applyMatrix4(node.matrixWorld)
          : v.applyNormalMatrix(new Matrix3().getNormalMatrix(node.matrixWorld))
      ).toArray();
    });
  };
  console.log(
    JSON.stringify({
      name: node.parent.name,
      points: attr('position'),
      normals: attr('normal'),
      indices: [...geo.index.array],
    }),
  );
});
