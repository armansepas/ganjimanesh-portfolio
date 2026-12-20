// Illustrative relief in specimen space, shared by the surface and cut shaders.
// The MRI mask and the mesh boundaries remain independent of this shading.
export const histology = /* glsl */ `
  uniform highp sampler3D field;
  uniform float vesselStrength;
  float noiseAt(vec3 p) {
    return texture(field, p).r - .5;
  }

  uniform sampler2D vesselMap;

  // Blend the branching masks in three directions, including the deep
  // sides of folds where a radial surface projection would stretch.
  float branches(vec3 p, vec3 weights) {
    vec2 blood = texture(vesselMap, p.yz).rg * weights.x
               + texture(vesselMap, p.zx).rg * weights.y
               + texture(vesselMap, p.xy).rg * weights.z;
    return max(blood.r, blood.g);
  }

  vec3 tissueDetail(vec3 p, vec3 axis, float white, inout float relief) {
    float pixel = max(length(dFdx(p)),length(dFdy(p)));
    float close = 1. - smoothstep(.0008,.0032,pixel);
    vec3 tint = vec3(1.);
    if (close > 0.) {
      float warp = noiseAt(p * 1.17);
      vec3 bent = p + .0028 * vec3(warp, noiseAt(p.yzx * 1.36), noiseAt(p.zxy * 1.8));
      float cells = noiseAt(bent * 14.7);
      vec3 skew = p.zxy + .37 * p.xyz - .29 * p.yzx;
      float speck = noiseAt(skew * 54.3);
      float pores = noiseAt(skew.yzx * 147. + .19*cells);
      // Longer streaks in pale tissue. Orientation is illustrative, not DTI.
      vec3 strand = vec3(bent.x + .27*bent.z, bent.y - .32*bent.x, bent.z + .21*bent.y);
      float fibers = noiseAt(strand * vec3(24., 21., 1.8));
      float fine = mix(cells, fibers, white) + .62*speck + .48*pores;
      tint += close * (fine * vec3(.17,.24,.26) + .055*cells);
      relief += close * (.000095*fine + .000012*speck);
      if (vesselStrength > 0.) {
        vec3 weights = axis * axis;
        weights *= weights;
        weights /= max(dot(weights, vec3(1.)), .001);
        float small = branches(bent * 1.27 + .29, weights);
        float tiny = branches(bent * 5.12 + .53, weights);
        float blood = close * vesselStrength * (.61*small + .4*tiny);
        tint *= mix(vec3(1.),vec3(.54,.055,.08),blood);
        relief += close * vesselStrength * (.00022*small + .000052*tiny);
      }
    }
    return tint;
  }
`;
