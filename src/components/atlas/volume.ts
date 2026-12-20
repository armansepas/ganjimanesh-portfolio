import * as THREE from 'three';

// ICBM 152 nonlinear symmetric 2009a, see public/brain-atlas/MNI-LICENSE.txt.
// Rows start at MNI (0, -110, -72). The other hemisphere is mirrored in GLSL.
export async function loadVolume() {
  const response = await fetch('/brain-atlas/t1.bin.gz');
  if (!response.ok) throw new Error('MRI template unavailable');
  let bytes = new Uint8Array(await response.arrayBuffer());
  // Some static hosts already decode gzip at the HTTP layer.
  if (bytes[0] === 31 && bytes[1] === 139) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  const data = bytes.subarray(bytes.indexOf(0) + 1);
  if (data.length !== 76 * 188 * 156) throw new Error('Invalid MRI dimensions');
  const texture = new THREE.Data3DTexture(data, 76, 188, 156);
  texture.format = THREE.RedFormat;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// Use the same voxel coordinates for cap hit testing and GPU sampling.
const scale = new THREE.Vector3(77, 70, 68);
const origin = new THREE.Vector3(0, 96.5, 75.5);
const maskThreshold = 0.18;

export function insideVolume(volume: THREE.Data3DTexture, point: THREE.Vector3) {
  const { data, width, height, depth } = volume.image;
  const coord = new THREE.Vector3(Math.abs(point.x), point.z, point.y).multiply(scale).add(origin);
  coord.clamp(new THREE.Vector3(), new THREE.Vector3(width - 1, height - 1, depth - 1));
  const { x, y, z } = coord.clone().floor();
  const index = x + width * (y + height * z);
  const dx = x + 1 < width ? 1 : 0;
  const dy = y + 1 < height ? width : 0;
  const dz = z + 1 < depth ? width * height : 0;
  const row = (i: number) => THREE.MathUtils.lerp(data[i], data[i + dx], coord.x - x);
  const slice = (i: number) => THREE.MathUtils.lerp(row(i), row(i + dy), coord.y - y);
  return THREE.MathUtils.lerp(slice(index), slice(index + dz), coord.z - z) >= maskThreshold * 255;
}

export function sectionMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
    stencilWrite: true,
    stencilFunc: THREE.NotEqualStencilFunc,
    stencilFail: THREE.ZeroStencilOp,
    stencilZFail: THREE.ZeroStencilOp,
    stencilZPass: THREE.ZeroStencilOp,
    uniforms: {
      lightLevel: { value: 1 },
      scaleMM: { value: scale },
      origin: { value: origin },
      base: { value: new THREE.Color() },
      volume: { value: null },
      useVolume: { value: false },
      highlight: { value: false },
      offset: { value: new THREE.Vector3() },
    },
    vertexShader: /* glsl */ `
      varying vec3 atlasPosition;
      uniform vec3 offset;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.);
        atlasPosition = world.xyz - offset;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform highp sampler3D volume;
      uniform vec3 base, scaleMM, origin;
      uniform float lightLevel;
      uniform bool useVolume, highlight;
      varying vec3 atlasPosition;

      // Align the template's left/right, anterior and superior extents to
      // the atlas at rest. The mesh axes are right, superior, anterior.
      vec4 specimen(vec3 point) {
        vec3 mm = point.xzy * scaleMM;
        mm.x = abs(mm.x);
        vec3 uv = (mm + origin + .5) / vec3(textureSize(volume, 0));
        float t = texture(volume, uv).r;
        // Recover local contrast in the averaged template at a fixed 2 mm
        // radius, independent of zoom and slice direction.
        vec3 stepUV = 2. / vec3(textureSize(volume, 0));
        float mean = (
          texture(volume, uv + vec3(stepUV.x,0.,0.)).r +
          texture(volume, uv - vec3(stepUV.x,0.,0.)).r +
          texture(volume, uv + vec3(0.,stepUV.y,0.)).r +
          texture(volume, uv - vec3(0.,stepUV.y,0.)).r +
          texture(volume, uv + vec3(0.,0.,stepUV.z)).r +
          texture(volume, uv - vec3(0.,0.,stepUV.z)).r
        ) / 6.;
        float signal = t + clamp((t-mean)*.85,-.06,.045);
        float edge = min(.16, length(vec2(dFdx(signal), dFdy(signal))));
        // False-color the T1 signal: fluid, cortex, then myelinated tissue.
        vec3 deep = vec3(.075,.018,.014);
        vec3 gray = vec3(.59,.215,.155);
        vec3 white = vec3(.99,.795,.6);
        vec3 tissue = mix(deep, gray, smoothstep(.22,.69,signal));
        tissue = mix(tissue, white, smoothstep(.67,.9,signal));

        vec3 q = fract(mm * vec3(.1031,.11369,.13787));
        q += dot(q, q.yzx + 19.19);
        float grain = fract((q.x+q.y)*q.z) - .5;
        return vec4(tissue * ( .98 + grain*.13 - edge*.95 ), t);
      }

      void main() {
        vec3 color = base;

        if (useVolume) {
          vec4 slice = specimen(atlasPosition);
          color = slice.rgb;
          if (slice.a < ${maskThreshold}) discard;
          if (highlight) color = mix(color, base, .53);
        }
        gl_FragColor = vec4(color * lightLevel, 1.);
        #include <colorspace_fragment>
      }
    `,
  });
}
