// ICBM 152 nonlinear symmetric 2009a, see public/brain-atlas/MNI-LICENSE.txt.
// Rows start at MNI (0, -110, -72). The other hemisphere is mirrored in GLSL.
export async function loadVoxels(individual = false) {
  const response = await fetch(individual ? '/brain-atlas/colin.bin.gz' : '/brain-atlas/t1.bin.gz');
  if (!response.ok) throw new Error('MRI template unavailable');
  let bytes = new Uint8Array(await response.arrayBuffer());
  // Some static hosts already decode gzip at the HTTP layer.
  if (bytes[0] === 31 && bytes[1] === 139) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  const data = bytes.subarray(bytes.indexOf(0) + 1);
  if (data.length !== (individual ? 151 : 76) * 188 * 156)
    throw new Error('Invalid MRI dimensions');
  return data;
}
