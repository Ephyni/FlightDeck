// Three-dimensional clouds. Each frame walks a line of sight through a block of cloud
// and adds up the light it scatters, so clouds have thickness, lit edges and shaded
// undersides, and the aircraft really passes through them.
//
// They are drawn small, on a picture of the sky that stays level with the horizon, and
// blended with the last frame to smooth out grain. js/flight.js lays that over the view.
export const DOME = { x: -1050, y: -900, w: 2100, h: 1360 }; // the sky it covers, in photo units from the horizon

const VERTEX = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

// A repeating block of noise: billowy shapes in red, fine wisps in green.
const NOISE = `#version 300 es
precision highp float;
out vec4 color; uniform float uZ; const float N = 96.0;
vec3 h3(vec3 p) { uvec3 v = uvec3(ivec3(p)) * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return vec3(v & 0xffffu) / 65535.0; }
float worley(vec3 p, float f) {
  p *= f; vec3 i = floor(p), u = p - i; float d = 1.0;
  for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) for (int z = -1; z < 2; z++) { vec3 o = vec3(x, y, z), r = o + h3(mod(i + o, f)) - u; d = min(d, dot(r, r)); }
  return 1.0 - sqrt(d);
}
float grad(vec3 i, vec3 u, vec3 o, float f) { return dot(h3(mod(i + o, f) + 7.0) * 2.0 - 1.0, u - o); }
float perlin(vec3 p, float f) {
  p *= f; vec3 i = floor(p), u = p - i, w = u * u * u * (u * (u * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(grad(i, u, vec3(0), f), grad(i, u, vec3(1,0,0), f), w.x), mix(grad(i, u, vec3(0,1,0), f), grad(i, u, vec3(1,1,0), f), w.x), w.y),
             mix(mix(grad(i, u, vec3(0,0,1), f), grad(i, u, vec3(1,0,1), f), w.x), mix(grad(i, u, vec3(0,1,1), f), grad(i, u, vec3(1,1,1), f), w.x), w.y), w.z);
}
void main() {
  vec3 p = vec3(gl_FragCoord.xy, uZ + 0.5) / N;
  float s = 0.5 + 0.75 * (perlin(p, 4.0) + 0.5 * perlin(p, 8.0) + 0.25 * perlin(p, 16.0));
  float b = 0.625 * worley(p, 4.0) + 0.25 * worley(p, 8.0) + 0.125 * worley(p, 16.0);
  float e = 0.55 * worley(p, 6.0) + 0.3 * worley(p, 12.0) + 0.15 * worley(p, 24.0);
  color = vec4(clamp(mix(s, b, 0.55), 0.0, 1.0), clamp(e, 0.0, 1.0), 0.0, 1.0);
}`;

const CLOUDS = `#version 300 es
precision highp float; precision highp sampler3D;
out vec4 color;
uniform sampler3D tNoise; uniform sampler2D tPast;
uniform vec2 uSize, uFlashAt;
uniform float uFrame, uFar, uKeep, uStorm, uLevel, uFog, uNight, uFlash;

/** How thick the cloud is at a point, in kilometers from the aircraft (x right, y up, z ahead). */
float thickness(vec3 p, float detail) {
  // A storm has a floor, a dark ceiling and towers between.
  float storm = uStorm * mix(0.50, 0.57, uLevel) * (0.80 + 0.34 * smoothstep(0.10, 0.95, p.y) + 0.36 * smoothstep(-0.12, -0.75, p.y));
  float cover = max(storm, uFog * 0.70 + 0.17 * smoothstep(0.82, 1.0, uFog));
  if (cover < 0.05) return 0.0;
  vec3 q = p + vec3(0.0, 0.0, uFar);
  float d = textureLod(tNoise, q * vec3(0.17, 0.24, 0.17) + vec3(0.13, 0.41, 0.0), 0.0).r - (1.0 - cover);
  if (d <= 0.0) return 0.0;
  if (detail > 0.0) {
    float e = textureLod(tNoise, q * 0.83, 0.0).g * 0.65 + textureLod(tNoise, q * 2.9 + 0.3, 0.0).g * 0.35;
    d -= (1.0 - e) * 0.30 * detail * (1.0 - smoothstep(0.0, 0.42, d));
  }
  return max(d, 0.0);
}
float grain(vec2 p) { uvec2 v = uvec2(p) * uvec2(1597334677u, 3812015801u); uint n = (v.x ^ v.y) * 1597334677u; return float(n >> 8u) / 16777216.0; }
float glow(float c, float g) { return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5); }

void main() {
  vec2 uv = gl_FragCoord.xy / uSize;
  vec2 q = vec2(${DOME.x}.0, ${DOME.y}.0) + uv * vec2(${DOME.w}.0, ${DOME.h}.0);
  vec3 d = normalize(vec3(q.x, -q.y, 900.0));
  // Sunset glows low on the left; in a storm the light comes from above; at night, the city below.
  vec3 low = normalize(vec3(-0.62, 0.07, 0.78)), high = normalize(vec3(-0.45, 0.75, 0.35));
  vec3 sun = normalize(mix(low, high, uStorm));
  vec3 beam = mix(mix(vec3(0.76, 0.54, 0.41), vec3(0.05, 0.06, 0.10), uNight), vec3(0.62, 0.67, 0.74) * mix(1.15, 0.62, uLevel), uStorm);
  vec3 above = mix(mix(vec3(0.31, 0.33, 0.39), vec3(0.030, 0.038, 0.065), uNight), vec3(0.34, 0.38, 0.44) * mix(1.1, 0.66, uLevel), uStorm);
  vec3 below = mix(mix(vec3(0.19, 0.185, 0.215), vec3(0.085, 0.062, 0.045), uNight), vec3(0.13, 0.15, 0.18) * mix(1.1, 0.7, uLevel), uStorm);
  float along = dot(d, sun), phase = mix(min(glow(along, 0.5) * 0.30, 0.75) + 0.55, 0.9, uStorm * 0.6);
  vec3 haze = mix(mix(vec3(0.43, 0.39, 0.40), vec3(0.030, 0.032, 0.045), uNight), vec3(0.47, 0.51, 0.55) * mix(1.0, 0.62, uLevel), uStorm);
  vec3 bolt = normalize(vec3(uFlashAt.x, -uFlashAt.y, 900.0)) * 2.6;

  float jitter = fract(grain(gl_FragCoord.xy) + uFrame * 0.61803399);
  vec3 light = vec3(0.0); float through = 1.0, t = 0.03 + 0.05 * jitter, seen = 0.0, sum = 0.0;
  for (int i = 0; i < 54; i++) {
    float wide = 0.040 + t * 0.072;
    vec3 p = d * (t + wide * (jitter - 0.5));
    float k = thickness(p, 1.0 - smoothstep(4.0, 11.0, t) * 0.6);
    if (k > 0.002) {
      // How much cloud stands between here and the light
      float shade = thickness(p + sun * 0.07, 1.0) * 0.09 + thickness(p + sun * 0.22, 0.5) * 0.20 + thickness(p + sun * 0.60, 0.0) * 0.45;
      float direct = exp(-shade * 13.0) * 0.72 + exp(-shade * 3.2) * 0.28;
      float edge = 1.0 - 0.65 * exp(-k * 16.0);
      vec3 c = beam * direct * phase * edge + mix(below, above, clamp(0.5 + p.y * 0.55 + (0.22 - k) * 0.9, 0.0, 1.0)) * (1.0 - 0.45 * smoothstep(0.05, 0.4, k));
      vec3 b = p - bolt; c += uFlash * vec3(0.78, 0.87, 1.0) * (1.9 * exp(-dot(b, b) * 0.75) + 0.10);
      float a = 1.0 - exp(-k * 26.0 * wide);
      light += through * a * c; seen += through * a * t; sum += through * a;
      through *= 1.0 - a;
      if (through < 0.015) break;
    }
    t += wide;
    if (t > 15.0) break;
  }
  float cover = 1.0 - through;
  // Distance washes clouds towards the color of the air
  float air = 1.0 - exp(-seen / max(sum, 1e-3) * 0.10);
  light = mix(light, haze * cover, air * mix(0.45, 0.85, uStorm));
  // Behind a storm there is only more storm, palest at the horizon
  vec3 back = mix(haze, above * 0.85, smoothstep(0.0, 0.5, d.y)) * mix(1.0, 0.55, smoothstep(0.0, 0.35, -d.y)) + uFlash * vec3(0.10, 0.12, 0.15);
  light += through * uStorm * back; through *= 1.0 - uStorm;
  color = mix(vec4(light, 1.0 - through), texture(tPast, uv), uKeep);
}`;

export function createClouds(gl, link, unit) {
  const N = 96, make = (target) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, t); return t; };
  const locate = (program, ...names) => Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(program, n)]));
  const frame = gl.createFramebuffer();

  // The noise is worked out once, by the graphics card, a slice at a time.
  const noise = make(gl.TEXTURE_3D);
  gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA8, N, N, N);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const maker = link(VERTEX, NOISE);
  gl.useProgram(maker); gl.viewport(0, 0, N, N); gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  const slice = gl.getUniformLocation(maker, 'uZ');
  for (let z = 0; z < N; z++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, noise, 0, z); gl.uniform1f(slice, z); gl.drawArrays(gl.TRIANGLES, 0, 3); }

  const program = link(VERTEX, CLOUDS);
  const u = locate(program, 'tNoise', 'tPast', 'uSize', 'uFlashAt', 'uFrame', 'uFar', 'uKeep', 'uStorm', 'uLevel', 'uFog', 'uNight', 'uFlash');
  const deep = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
  let pair = [], w = 0, h = 0, now = 0, count = 0, still = false;
  /** Sets how finely the clouds are drawn, from 0.5 to 1. */
  function setQuality(q) {
    const nw = Math.round(736 * q), nh = Math.round((nw * DOME.h) / DOME.w);
    if (nw === w) return;
    pair.forEach((t) => gl.deleteTexture(t));
    [w, h] = [nw, nh]; still = false;
    pair = [0, 1].map(() => {
      const t = make(gl.TEXTURE_2D);
      gl.texStorage2D(gl.TEXTURE_2D, 1, deep ? gl.RGBA16F : gl.RGBA8, w, h);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return t;
    });
  }
  setQuality(1);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  return {
    setQuality,
    /** Draws the sky and leaves it bound to `unit`. Changes the current program and viewport. */
    draw({ far, storm, level, fog, night, flash, flashAt, keep }) {
      const past = pair[now]; now = 1 - now; count++;
      gl.useProgram(program); gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pair[now], 0);
      gl.viewport(0, 0, w, h);
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, past);
      gl.activeTexture(gl.TEXTURE0 + unit + 1); gl.bindTexture(gl.TEXTURE_3D, noise);
      gl.uniform1i(u.tPast, unit); gl.uniform1i(u.tNoise, unit + 1);
      gl.uniform2f(u.uSize, w, h); gl.uniform2f(u.uFlashAt, ...flashAt); gl.uniform1f(u.uFrame, count % 64);
      for (const [k, v] of [['uFar', far % (1 / 0.01)], ['uKeep', still ? keep : 0], ['uStorm', storm], ['uLevel', level], ['uFog', fog], ['uNight', night], ['uFlash', flash]]) gl.uniform1f(u[k], v);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      still = true;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, pair[now]);
    },
  };
}
