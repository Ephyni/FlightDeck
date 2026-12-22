// Full-screen backgrounds, drawn at reduced resolution and then shown behind
// the cockpit: a ray-marched cloudscape at dusk, and open space with a planet.
import * as THREE from 'three';

const vertex = /* glsl */`
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const common = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  uniform mat3 uView;
  uniform vec2 uTan;
  uniform float uTime;
  uniform float uTravel;
  uniform sampler2D uNoise;

  vec3 rayDir() { return normalize(uView * vec3((vUv * 2.0 - 1.0) * uTan, -1.0)); }

  float noise(vec3 x) {
    vec3 p = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    vec2 uv = (p.xy + vec2(37.0, 239.0) * p.z) + f.xy;
    vec2 rg = textureLod(uNoise, (uv + 0.5) / 256.0, 0.0).yx;
    return mix(rg.x, rg.y, f.z);
  }
  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1); p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  vec3 stars(vec3 rd, float scale, float amount) {
    vec3 q = rd * scale, id = floor(q), f = fract(q) - 0.5;
    float h = hash(id);
    float s = step(1.0 - amount, h) * smoothstep(0.32, 0.0, length(f));
    float tw = 0.7 + 0.3 * sin(uTime * 2.0 + h * 900.0);
    return s * tw * mix(vec3(1.0, 0.78, 0.6), vec3(0.65, 0.82, 1.0), fract(h * 91.0));
  }
`;

const duskFragment = common + /* glsl */`
  const vec3 SUN = normalize(vec3(0.16, 0.075, -1.0));

  vec3 skyColor(vec3 rd) {
    float y = max(rd.y, -0.08);
    float s = max(dot(rd, SUN), 0.0);
    vec3 c = mix(vec3(1.05, 0.36, 0.15), vec3(0.52, 0.12, 0.32), smoothstep(-0.03, 0.17, y));
    c = mix(c, vec3(0.075, 0.045, 0.2), smoothstep(0.12, 0.5, y));
    c = mix(c, vec3(0.012, 0.014, 0.06), smoothstep(0.42, 0.95, y));
    c += vec3(1.0, 0.42, 0.12) * pow(s, 7.0) * 0.5;
    c += vec3(1.0, 0.62, 0.28) * pow(s, 90.0) * 0.9;
    c += vec3(1.0, 0.8, 0.5) * smoothstep(0.99925, 0.9996, s) * 9.0;
    return c;
  }

  float density(vec3 p, int oct) {
    vec3 q = p * 0.23 + vec3(0.0, 0.0, -uTravel * 0.23);
    float f = 0.5 * noise(q);
    f += 0.25 * noise(q * 2.03 + 3.1);
    if (oct > 2) f += 0.13 * noise(q * 4.1 + 7.7);
    if (oct > 3) f += 0.07 * noise(q * 8.3 + 1.3);
    float big = noise(vec3(q.x * 0.28, 4.0, q.z * 0.28));
    float top = mix(-5.6, -1.0, big * big);
    return clamp((f - 0.34) * 2.4 - smoothstep(top - 2.6, top, p.y) * 1.5 + 0.18, 0.0, 1.0);
  }

  void main() {
    vec3 rd = rayDir();
    vec3 col = skyColor(rd);
    col += stars(rd, 170.0, 0.006) * smoothstep(0.2, 0.6, rd.y) * 1.4;

    // Thin high cloud, lit from below.
    if (rd.y > 0.02) {
      vec2 h = rd.xz / (rd.y + 0.12);
      float c = noise(vec3(h.x * 1.1, h.y * 3.4 - uTravel * 0.012, 2.0)) * 0.6
              + noise(vec3(h.x * 2.9, h.y * 9.0 - uTravel * 0.03, 5.0)) * 0.4;
      c = smoothstep(0.5, 0.95, c) * smoothstep(0.02, 0.2, rd.y) * smoothstep(0.85, 0.35, rd.y);
      col = mix(col, vec3(1.25, 0.4, 0.33), c * 0.55);
    }

    if (rd.y < -0.004) {
      float t = 1.0 / -rd.y;
      float tEnd = min(9.0 / -rd.y, 150.0);
      t += hash(vec3(gl_FragCoord.xy, fract(uTime) * 61.0)) * max(0.14, 0.035 * t);
      vec4 sum = vec4(0.0);
      float s = max(dot(rd, SUN), 0.0);
      for (int i = 0; i < STEPS; i++) {
        if (t > tEnd || sum.a > 0.985) break;
        vec3 p = rd * t;
        float d = density(p, t < 30.0 ? 4 : 3);
        float dt = max(0.14, 0.04 * t);
        if (d > 0.01) {
          float lit = clamp((d - density(p + SUN * 0.7 + vec3(0.0, 0.45, 0.0), 2)) * 1.7 + 0.12, 0.0, 1.0);
          float high = smoothstep(-7.0, -1.4, p.y);
          vec3 c = mix(vec3(0.085, 0.045, 0.17), vec3(0.42, 0.13, 0.27), high);
          c += lit * mix(vec3(1.05, 0.33, 0.2), vec3(1.9, 0.86, 0.36), pow(s, 3.0));
          c = mix(c, skyColor(vec3(rd.x, 0.004, rd.z)), 1.0 - exp(-t * 0.02));
          float a = clamp(d * dt * 1.15, 0.0, 1.0);
          sum += vec4(c * a, a) * (1.0 - sum.a);
        }
        t += dt;
      }
      vec3 below = mix(vec3(0.06, 0.03, 0.13), skyColor(vec3(rd.x, 0.004, rd.z)), exp(rd.y * 9.0));
      col = sum.rgb + below * (1.0 - sum.a);
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

const spaceFragment = common + /* glsl */`
  float fbm(vec3 p) {
    float a = 0.5, s = 0.0;
    for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.07 + 4.3; a *= 0.5; }
    return s;
  }
  void main() {
    vec3 rd = rayDir();
    vec3 col = vec3(0.003, 0.006, 0.014);
    float n = fbm(rd * 2.6 + 9.0);
    col += pow(n, 3.0) * mix(vec3(0.02, 0.16, 0.2), vec3(0.4, 0.12, 0.05), smoothstep(0.35, 0.7, fbm(rd * 1.5 + 2.0))) * 1.5;
    col += stars(rd, 130.0, 0.012) * 1.5 + stars(rd, 260.0, 0.012) * 0.6;

    // Planet below the open end of the hangar.
    vec3 C = vec3(18.0, -62.0, -92.0);
    float R = 62.0;
    vec3 L = normalize(vec3(-0.75, 0.62, 0.1));
    float b = dot(C, rd), c = dot(C, C) - R * R, h = b * b - c;
    float miss = sqrt(max(dot(C, C) - b * b, 0.0));
    if (h > 0.0 && b > 0.0) {
      vec3 N = normalize(rd * (b - sqrt(h)) - C);
      vec3 q = N * 5.0 + vec3(uTime * 0.006, 0.0, 0.0);
      float land = smoothstep(0.47, 0.56, fbm(q));
      float cloud = smoothstep(0.5, 0.72, fbm(q * vec3(1.6, 3.4, 1.6) + 11.0));
      vec3 g = mix(vec3(0.012, 0.09, 0.15), vec3(0.2, 0.13, 0.07), land);
      g = mix(g, vec3(0.8, 0.85, 0.88), cloud * 0.8);
      float day = smoothstep(-0.12, 0.5, dot(N, L));
      float city = land * step(0.62, noise(N * 95.0)) * (1.0 - day);
      col = g * day * 1.25 + city * vec3(1.3, 0.62, 0.2) * 0.8;
      float rim = pow(1.0 - max(dot(N, -rd), 0.0), 3.5);
      col += rim * vec3(0.2, 0.62, 0.95) * (0.15 + day);
    } else if (b > 0.0) {
      col += exp(-(miss - R) * 0.55) * vec3(0.12, 0.45, 0.8) * 0.75;
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

function noiseTexture() {
  const S = 256;
  const r = new Uint8Array(S * S);
  let seed = 1337;
  for (let i = 0; i < r.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    r[i] = seed >>> 24;
  }
  const d = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      d[i * 4] = r[i];
      d[i * 4 + 1] = r[((y - 239 + S) % S) * S + ((x - 37 + S) % S)];
      d[i * 4 + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(d, S, S);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export function createSky() {
  const uniforms = {
    uView: { value: new THREE.Matrix3() },
    uTan: { value: new THREE.Vector2() },
    uTime: { value: 0 },
    uTravel: { value: 0 },
    uNoise: { value: noiseTexture() },
  };
  const make = (fragmentShader) => new THREE.ShaderMaterial({
    vertexShader: vertex, fragmentShader, uniforms, defines: { STEPS: 60 },
    depthTest: false, depthWrite: false,
  });
  const materials = { cruise: make(duskFragment), hangar: make(spaceFragment) };
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), materials.cruise);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const cam = new THREE.Camera();

  // Shows the low-resolution result behind everything in the main scene.
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: 'varying vec2 vUv; uniform sampler2D uMap; uniform float uGain, uSat; void main() { vec3 c = texture2D(uMap, vUv).rgb * uGain; float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); gl_FragColor = vec4(max(mix(vec3(l), c, uSat), 0.0), 1.0); }',
    uniforms: { uMap: { value: target.texture }, uGain: { value: 1 }, uSat: { value: 1 } },
    depthTest: false, depthWrite: false,
  }));
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -1000;

  const m4 = new THREE.Matrix4();
  return {
    backdrop,
    setWorld(id) {
      quad.material = materials[id];
      backdrop.material.uniforms.uGain.value = id === 'cruise' ? 0.36 : 0.75;
      backdrop.material.uniforms.uSat.value = id === 'cruise' ? 1.22 : 1.1;
    },
    setSize(w, h) { target.setSize(Math.max(2, Math.round(w)), Math.max(2, Math.round(h))); },
    render(renderer, camera, attitude, time, travel) {
      const t = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
      uniforms.uTan.value.set(t * camera.aspect, t);
      m4.makeRotationFromEuler(attitude).multiply(camera.matrixWorld);
      uniforms.uView.value.setFromMatrix4(m4);
      uniforms.uTime.value = time;
      uniforms.uTravel.value = travel;
      renderer.setRenderTarget(target);
      renderer.render(scene, cam);
      renderer.setRenderTarget(null);
    },
  };
}
