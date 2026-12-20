import * as THREE from 'three';

// Noise in object space keeps detail fixed to the model during rotation.
export const grain = `
float hash3(vec3 p){
 p=fract(p*.1031);
 p+=dot(p,p.yzx+33.33);
 return fract((p.x+p.y)*p.z);
}
float noise3(vec3 p){
 vec3 i=floor(p), f=fract(p);
 f=f*f*(3.-2.*f);
 return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),
 mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
 mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),
 mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1)),f.x),f.y),f.z);
}
`;

const iris = `
 vec2 eye=detailUV;
 float r=length(eye), angle=atan(eye.y,eye.x);
 float spokes=noise3(vec3(75.*angle,9.*r,2.))*.62+noise3(vec3(124.*angle,r*21.,1.))*.38;
 float pupil=.25+.006*sin(angle*21.);
 float band=smoothstep(.25,.37,r)*(1.-smoothstep(.48,.637,r));
 vec3 hazel=mix(vec3(.036,.012,.006),vec3(.36,.138,.044),spokes*band);
 hazel=mix(vec3(.004,.002,.002),hazel,smoothstep(pupil,pupil+.019,r));
 vec3 white=diffuseColor.rgb*mix(vec3(1.,.94,.92),vec3(1.,.67,.6),smoothstep(.9,1.48,r));
 float veins=abs(sin(31.*angle+6.*noise3(vec3(eye*9.,1.))));
 white*=1.-.16*(1.-smoothstep(.0,.13,veins))*smoothstep(.79,1.28,r);
 diffuseColor.rgb=mix(hazel,white,smoothstep(.636,.67,r));
 diffuseColor.rgb+=vec3(.9,.86,.8)*(1.-smoothstep(.026,.085,length(eye-vec2(-.19,.23))));
`;
const muscle = `
 float along=detailUV.y;
 float crosswise=detailUV.x+.032*sin(detailUV.x*4.+along*13.)+.014*sin(along*32.);
 float medium=noise3(vec3(crosswise*11.,along*5.,1.));
 float strand=noise3(vec3(crosswise*59.,along*9.,2.));
 float fine=1.-smoothstep(.4,1.3,fwidth(crosswise)*30.);
 float fibre=mix(.5,strand,fine);
 diffuseColor.rgb*=.62+medium*.39+fibre*.37;
 diffuseColor.rgb+=vec3(.13,.073,.046)*smoothstep(.72,.96,fibre);
 diffuseColor.rgb*=vec3(.97,.81,.83);
`;
const bone = `
 float mineral=noise3(detailPos*3.2);
 float pits=noise3(detailPos*32.);
 diffuseColor.rgb*=vec3(.95,.917,.868)*(.92+.14*mineral+.043*pits);
 diffuseColor.rgb*=1.-.23*smoothstep(.77,.91,pits)*(1.-smoothstep(.01,.06,fwidth(detailPos.y)));
`;
const nerve = `
 diffuseColor.rgb*=vec3(.96,.91,.85)*(.88+.24*noise3(detailPos*vec3(20.,17.,2.)));
`;

export function anatomyMaterial(name: string, mesh: THREE.Mesh) {
  const eyes = name === 'eyes',
    fibres = name.endsWith('Muscles'),
    enamel = name === 'teeth';
  const code = eyes
    ? iris
    : fibres
      ? muscle
      : name === 'optic'
        ? nerve
        : enamel
          ? 'diffuseColor.rgb*=vec3(.98,.966,.94);'
          : bone;
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: eyes ? 0.18 : enamel ? 0.29 : fibres ? 0.46 : 0.72,
  });
  // gltfpack quantizes both model coordinates and UVs. Decode them using
  // the original node and KHR_texture_transform from the GLB metadata.
  const { detailScale, detailOffset } = mesh.userData;
  const decode = new THREE.Matrix3();
  if (detailScale)
    decode.set(detailScale[0], 0, detailOffset[0], 0, detailScale[1], detailOffset[1], 0, 0, 1);
  mesh.updateMatrix();
  material.customProgramCacheKey = () => name;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.detailMatrix = { value: mesh.matrix.clone() };
    shader.uniforms.detailTransform = { value: decode };
    const vary = 'varying vec3 detailPos; varying vec2 detailUV;\n';
    shader.vertexShader =
      vary +
      'uniform mat4 detailMatrix; uniform mat3 detailTransform;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
 #include <begin_vertex>
 detailPos=(detailMatrix*vec4(position,1.)).xyz;
 detailUV=(detailTransform*vec3(uv,1.)).xy;
 detailUV.y=1.-detailUV.y;
 `,
      );
    shader.fragmentShader =
      vary +
      grain +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n' + code,
      );
  };
  return material;
}
