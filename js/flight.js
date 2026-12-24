// Draws the flight. The cockpit is a render of our own 3D model (see tools/), and
// Ephyni's photos are the view outside, which drifts, tilts and changes weather.
// The needles and screens are drawn live, in the cockpit's perspective.
//
// Positions are in "photo units": the city photo is 1600 wide by 1200 tall.
import { DESTINATIONS, PILOT } from './content.js';
import { FIT, TABLET, SCREEN, GPS, STACK, onTablet, cameraAt, placeButtons, createDisplays } from './panel.js';
import { DOME, createClouds } from './clouds.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));

const MONO = '"B612 Mono", ui-monospace, Menlo, monospace';
const PLACES = [{ id: 'cruise', gps: 'SUNSET', world: 'Home' }, ...DESTINATIONS];
const PICTURE = { x: -200, y: -400, w: 1600, h: 1300 }; // what the cockpit render covers
const NOSE_DOWN = 75; // how far above the middle of the view the horizon sits on the way in to land
const seat = cameraAt(1);
const BOTTOM = 1298; // the lowest part of the cockpit worth showing, in photo units

const SKY = 340; // extra sky above the city photo, taken from the cloud photo

// Where each needle turns, and dial readings against clockwise degrees from the top
const SPEED = [[0, 0], [40, 32], [60, 69], [80, 108], [100, 147], [120, 183], [140, 223], [160, 268], [180, 291], [200, 316]];
const CLIMB = [[-2000, 95], [-1500, 138], [-1000, 197], [-500, 237], [0, 270], [500, 303], [1000, 348], [1500, 400], [2000, 441]];
const reading = (table, v) => {
  let i = 1; while (i < table.length - 1 && v > table[i][0]) i++;
  const [a, b] = [table[i - 1], table[i]];
  return lerp(a[1], b[1], clamp((v - a[0]) / (b[0] - a[0]), 0, 1)) * Math.PI / 180;
};
// The same cockpit in the second photo, which is cut away to leave only the view
const CITY_DASH = [[-40, 1030], [0, 1000], [60, 942], [130, 888], [220, 838], [320, 794], [430, 764], [560, 746], [690, 734], [800, 694], [900, 680], [1000, 676],
  [1150, 680], [1300, 694], [1410, 714], [1410, 528], [1640, 520], [1640, 1240], [-40, 1240]];

const VERTEX = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const fix = (v) => v.toFixed(4);
const vec = (v) => `vec3(${v.map(fix).join()})`;
const FRAGMENT = `#version 300 es
precision highp float;
out vec4 color;
uniform vec2 uSize, uCenter, uShift, uBeam;
uniform float uUnits, uTime, uTravel, uRoll, uPitch, uRun, uHangar, uDrop, uShow, uTurnRate;
uniform vec4 uNeedles; // speed, hundreds of feet, thousands of feet, climb
uniform float uMaster, uAvionics, uGps, uStorm, uLevel, uFlash, uWet, uNight, uWave, uCheck, uDone, uFog, uLights;
uniform vec4 uPrint;
uniform vec2 uFlashAt;
uniform sampler2D tDay, tLamp, tMask, tCity, tClouds, tRunway, tHangar, tPrint, tGps, tHeading, tScreens, tSky, tSeatDay, tSeatLamp, tSeatMask, tDepth;
uniform float uHeading, uCompass;
uniform vec3 uTabAt, uTabU, uTabV; // the tablet: its middle, and its right and up directions
uniform vec4 uLand;  // height, distance flown, sideways position, speed
uniform float uYaw, uDoor, uTorch;
uniform vec2 uDoorAt;
// The camera: how far it is into the pilot's seat, where it is, how far right of the nose it looks
uniform float uSeat, uLook, uEyeLine;
uniform vec3 uEye;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; } return s; }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

// Beads of rain on the windshield. The airflow pushes them upwards.
vec3 beads(vec2 p, float cells, float stretch, float rate, float seed) {
  vec2 g = p / cells; g.y *= stretch;
  vec2 id = floor(g), f = fract(g);
  float a = hash(id + seed), b = hash(id + seed + 7.7), c = hash(id + seed + 13.1);
  float life = fract(uTime * rate * (0.6 + a) + b);
  vec2 at = vec2(0.3 + 0.4 * b, 0.62 - 0.32 * life * life + 0.1 * (c - 0.5));
  float r = (0.07 + 0.15 * c) * smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.75, 1.0, life)) * step(1.0 - uWet, a);
  vec2 d = (f - at) / vec2(1.0, stretch);
  float k = length(d) / max(r, 1e-4);
  float m = 1.0 - smoothstep(0.75, 1.0, k);
  return vec3(-d / max(r, 1e-4) * m, m);
}

// Towards the sides the view stretches slightly, like a wide-angle lens.
vec2 wide(vec2 q) { q.y += max(-q.y - 600.0, 0.0) * 0.45; float x = max(abs(q.x) - 340.0, 0.0); return vec2(q.x - sign(q.x) * x * 0.34 * smoothstep(0.0, 160.0, x), q.y); }

vec3 photo(vec2 q, float lod) { return textureLod(tCity, (q + vec2(790.0, 840.0)) / vec2(1600.0, 1540.0), lod).rgb; }

vec3 city(vec2 q, float lod) {
  if (q.y < 8.0) return photo(q, lod);
  // Past the right edge of the photo the ground carries on as its mirror image.
  // It starts just below the horizon, which sits a little lower in the mirrored part.
  if (q.x > 530.0) {
    float join = smoothstep(20.0, 28.0, q.y);
    if (join < 1.0) return mix(photo(q, lod), photo(vec2(1060.0 - q.x, max(q.y, 24.0)), lod), join);
    q.x = 1060.0 - q.x;
  }
  // The nose hides the closest ground in the photo, so houses from the left fill in there.
  float limit = 250.0 + 0.65 * max(-90.0 - q.x, 0.0), near = smoothstep(limit - 50.0, limit - 5.0, q.y);
  vec3 c = near < 1.0 ? photo(q, lod) : vec3(0.0);
  if (near > 0.0) c = mix(c, photo(vec2(-360.0 - abs(mod(q.x, 560.0) - 280.0), 400.0 - abs(400.0 - q.y)), lod), near);
  return c;
}

// The ground slides towards you in perspective; two copies cross-fade so it never ends.
vec3 cityMoving(vec2 q, float lod) {
  float a = fract(uTravel * 0.032), b = fract(a + 0.5);
  float w = smoothstep(0.3, 0.7, abs(2.0 * a - 1.0)); // a quick fade, so lights are rarely doubled
  vec2 qa, qb;
  if (q.y > 0.0) { qa = q / (1.0 + a * 0.2 * q.y / 130.0); qb = q / (1.0 + b * 0.2 * q.y / 130.0); }
  else return city(q * (0.985 - 0.015 * cos(uTravel * 0.02)), lod); // one copy, so its clouds stay crisp
  return mix(city(qa, lod), city(qb, lod), w);
}

vec3 nightCity(vec2 q) {
  vec3 c = cityMoving(q, 0.0);
  float l = luma(c), low = luma(cityMoving(q, 3.9));
  float ground = smoothstep(2.0, 16.0, q.y);
  vec3 cloud = q.y < 16.0 ? max(c + (c - photo(q, 6.0)) * 0.45, 0.0) : c; // keeps cloud shapes clear in the dark
  vec3 sky = cloud * vec3(0.15, 0.195, 0.30) + vec3(0.004, 0.006, 0.013);
  sky += c * vec3(0.32, 0.12, 0.05) * exp(-abs(q.y) / 26.0);
  float far = clamp(q.y / 300.0, 0.0, 1.0);
  // Speech moves through the city lights in bands
  float voice = 0.35 + 0.65 * pow(abs(sin(uTime * 2.3) * sin(uTime * 1.37 + 0.6)), 0.6);
  float x = (q.x + 130.0) / (260.0 + 900.0 * far);
  float band = 0.5 + 0.5 * sin(x * 17.0 - uTime * 3.6) * sin(x * 7.0 + uTime * 2.1);
  float loud = band * band * voice * exp(-x * x * 1.1);
  float power = mix(1.1, 0.16 + 4.6 * loud, uWave);
  power = mix(power, 0.16, uCheck);
  power = mix(power, 1.2, uDone);
  float spark = smoothstep(0.045, 0.32, l - low * 0.75) * smoothstep(6.0, 30.0, q.y);
  float flick = 0.85 + 0.15 * sin(uTime * (1.0 + 3.0 * hash(floor(q / 5.0))) + 40.0 * hash(floor(q / 5.0) + 3.0));
  vec3 lights = c * spark * flick * 1.7 + max(cityMoving(q, 4.4) - 0.10, 0.0) * 0.45 * smoothstep(45.0, 130.0, q.y);
  vec3 land = c * mix(0.12, 0.2, far) + lights * power * mix(vec3(1.0), vec3(1.0, 0.9, 0.72), uWave);
  c = mix(sky, land, ground);
  // The checked result: one steady beacon among the lights
  vec2 b = q - vec2(-150.0, 62.0);
  float r = length(b);
  float glow = exp(-r / 5.0) * 2.4 + exp(-r / 34.0) * 0.42 + exp(-abs(b.y) / 1.6) * exp(-abs(b.x) / 60.0) * 0.55;
  return c + vec3(1.0, 0.86, 0.6) * glow * uDone;
}

// Landing. The photo's ground is treated as a flat field seen from height 1, so the
// aircraft can fly down onto it: every point on screen is traced to the ground,
// then looked up where the photo saw it. Distances are in 1 / photo units. Up close the
// photo runs out of detail, so the same ground is drawn from its real measurements.
const float LINE = -0.1368;
// Real sizes, in feet: a 150 ft wide runway seen from about 326 ft up.
const vec2 FEET = vec2(326.0, 424000.0);
const float THRESHOLD = 2185.0;
float grain(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  vec2 m = mod(i, 251.0), n = mod(i + 1.0, 251.0);
  return mix(mix(hash(m), hash(vec2(n.x, m.y)), f.x), mix(hash(vec2(m.x, n.y)), hash(n), f.x), f.y) - 0.5;
}
// Detail that fades out before it gets finer than a pixel, so it never shimmers
float detail(vec2 g, vec2 size, vec2 w) { vec2 k = w / size; return grain(g / size) / (1.0 + 2.5 * dot(k, k)); }
float bar(float d, float halfWidth, float w) { return clamp((halfWidth - abs(d)) / w + 0.5, 0.0, 1.0) * min(1.0, 2.0 * halfWidth / w); }
// Painted lines, rubber, joints and grass. g is feet right of the centerline and past the threshold.
vec3 ground(vec2 g, vec2 w, vec3 far) {
  w = max(w, vec2(1e-3));
  float side = abs(g.x);
  // Dry winter grass: clumps, mown strips and blades
  float tuft = detail(g, vec2(26.0, 34.0), w) * 0.45 + detail(g, vec2(7.0, 9.0), w) * 0.45 + detail(g + 31.0, vec2(1.7, 2.4), w) * 0.6 + detail(g + 77.0, vec2(0.4, 0.7), w) * 0.6;
  vec3 grass = mix(vec3(0.215, 0.165, 0.118), far, 0.3) * (1.0 + tuft) + vec3(-0.012, 0.012, -0.004) * detail(g, vec2(60.0, 90.0), w) * 4.0;
  // Asphalt: speckle, long wear marks, patched lanes and tar joints
  float worn = detail(g, vec2(3.0, 260.0), w) * 0.08 + detail(g + 11.0, vec2(14.0, 60.0), w) * 0.20 + detail(g, vec2(0.7, 0.9), w) * 0.30 + detail(g + 5.0, vec2(0.18, 0.28), w) * 0.45;
  vec3 tar = vec3(0.176, 0.172, 0.174) * (1.0 + worn);
  float lane = abs(fract(g.x / 25.0) - 0.5) * 25.0 - 12.5 + 0.5 * grain(vec2(g.x / 25.0, g.y / 7.0));
  tar *= 1.0 - 0.38 * bar(lane, 0.16, w.x) - 0.30 * bar((fract(g.y / 100.0) - 0.5) * 100.0 + 0.8 * grain(vec2(g.x / 6.0, 3.0)), 0.18, w.y);
  float rubber = exp(-pow((side - 9.0) / 7.0, 2.0)) * smoothstep(250.0, 700.0, g.y) * (1.0 - smoothstep(1700.0, 2600.0, g.y));
  tar *= 1.0 - rubber * (0.30 + 0.28 * detail(g + 3.0, vec2(0.8, 300.0), w));
  // Markings to the real pattern, scuffed by tires
  float paint = bar(side - 72.0, 1.5, w.x);
  float run = mix(bar((fract(g.y / 200.0) - 0.5) * 200.0, 60.0, w.y), 0.6, smoothstep(80.0, 260.0, w.y));
  paint = max(paint, bar(g.x, 1.5, w.x) * run * step(300.0, g.y));
  float comb = mix(bar((fract((side - 3.0) / 11.4) - 0.5) * 11.4, 2.9, w.x), 0.5, smoothstep(5.0, 14.0, w.x));
  paint = max(paint, comb * step(3.0, side) * step(side, 71.0) * bar(g.y - 95.0, 75.0, w.y));
  paint = max(paint, bar(side - 47.0, 11.0, w.x) * bar(g.y - 1095.0, 75.0, w.y));
  float three = max(bar(side - 39.0, 3.0, w.x), max(bar(side - 50.0, 3.0, w.x), bar(side - 61.0, 3.0, w.x)));
  paint = max(paint, three * bar(g.y - 537.0, 37.0, w.y));
  float scuff = clamp(0.86 + 1.1 * detail(g, vec2(0.5, 1.4), w) + 0.7 * detail(g, vec2(3.0, 8.0), w) - 0.35 * rubber, 0.0, 1.0);
  tar = mix(tar, vec3(0.60, 0.585, 0.56), paint * scuff * 0.88);
  // Paved shoulder edge, ragged where the grass grows over it
  float lip = side - 79.0 + 1.6 * grain(vec2(g.y / 3.0, sign(g.x) * 9.0));
  float paved = clamp(0.5 - lip / max(w.x, 0.3), 0.0, 1.0) * clamp(g.y / w.y + 40.0, 0.0, 1.0);
  return mix(grass, tar, paved);
}
vec3 fieldAt(vec2 a, float flown) {
  if (a.y < 0.0) {
    // Tall windows show more sky than the photo has, so its edges stretch.
    float x = a.x - uYaw, wideBy = max(abs(x) - 360.0, 0.0), up = max(-a.y - 330.0, 0.0);
    x -= sign(x) * (wideBy - 215.0 * (1.0 - exp(-wideBy / 215.0)));
    float y = a.y + up - 215.0 * (1.0 - exp(-up / 330.0));
    x += uYaw;
    vec3 sky = textureLod(tRunway, (vec2(610.0, 559.0) + vec2(min(x, 585.0), y)) / vec2(1200.0, 1600.0), min(up / 90.0, 6.5)).rgb;
    // Turning right runs off that photo, so the sky carries on into the other evening photo.
    float on = smoothstep(330.0, 580.0, x + 50.0 * sin(y / 47.0) * smoothstep(0.0, -60.0, y));
    if (on > 0.0) {
      vec3 more = city(vec2((x - 455.0) * 0.72 - 120.0, y * 0.9 - 3.0), 0.0);
      sky = mix(sky, more, on);
    }
    // Higher than either photo reaches, the cloud photo takes over at its natural scale.
    float above = -a.y - 300.0, high = smoothstep(0.0, 330.0, above + 70.0 * sin(x / 130.0));
    if (high > 0.0) {
      vec3 lid = texture(tClouds, (vec2(a.x * 0.62 + 420.0, 590.0 - above * 0.62)) / vec2(1200.0, 1600.0)).rgb;
      sky = mix(sky, lid * vec3(0.92, 0.96, 1.04), high);
    }
    return sky;
  }
  float z = uLand.x / max(a.y, 0.4), far = max(z + flown, 0.0008);
  float x = a.x * z + uLand.z;
  vec2 r = vec2(610.0 + x / far, 559.0 + 1.0 / far);
  // The photo's own cockpit starts below this line, so the grass carries on instead.
  float limit = mix(800.0, 690.0, smoothstep(840.0, 950.0, r.x)), over = max(r.y - limit, 0.0);
  r.y -= over - 50.0 * (1.0 - exp(-over / 50.0));
  vec3 c = textureLod(tRunway, r / vec2(1200.0, 1600.0), 0.0).rgb;
  // Once the photo is stretched past its own detail, draw the ground at full sharpness.
  float stretch = far * 0.73 / (uUnits * z), near = smoothstep(1.1, 3.2, stretch);
  if (near > 0.0) {
    vec2 g = vec2(x - LINE, far) * FEET - vec2(0.0, THRESHOLD);
    vec2 w = vec2(uUnits * z * FEET.x, (uUnits * z / max(a.y, 0.4) + uLand.w * 0.012) * FEET.y);
    vec3 soft_ = textureLod(tRunway, r / vec2(1200.0, 1600.0), 5.0).rgb;
    vec3 made = ground(g, w, soft_);
    // The landing light, a warm pool on the ground ahead
    float reach = z * FEET.y, beam = (a.x - uYaw) / 210.0;
    made *= 1.0 + vec3(1.15, 1.0, 0.78) * 1.1 * exp(-beam * beam) * smoothstep(20.0, 90.0, reach) / (1.0 + reach * reach / 90000.0) * (1.0 - smoothstep(0.1, 0.4, uLand.x));
    c = mix(c, made, near);
  }
  return c;
}
// White lamps along both edges, standing just above the grass
vec3 edgeLamps(vec2 a) {
  float gap = 200.0 / FEET.y, first = max(ceil(uLand.y / gap) * gap, ceil(THRESHOLD / FEET.y / gap) * gap);
  vec3 c = vec3(0.0);
  for (int i = 0; i < 14; i++) {
    float ahead = first + float(i) * gap - uLand.y;
    if (ahead < 0.00008) continue;
    float size = clamp(0.0016 / ahead, 1.0, 5.0), y = (uLand.x - 0.004) / ahead, fade = 1.0 - smoothstep(9.0, 14.0, float(i));
    for (float side = -1.0; side < 2.0; side += 2.0) {
      vec2 d = a - vec2((LINE + side * 0.242 - uLand.z) / ahead, y);
      float q = dot(d, d) / (size * size);
      if (q < 400.0) c += fade * (vec3(1.0, 0.95, 0.84) * exp(-q * 1.4) + vec3(1.0, 0.80, 0.50) * 0.22 * exp(-sqrt(q) * 0.55));
    }
  }
  return c * (1.0 - smoothstep(0.3, 0.8, uLand.x));
}
vec3 runway(vec2 q, vec2 straight) {
  vec2 a = q - vec2(-20.0 - uYaw, -${fix(NOSE_DOWN)});
  // The lens stretch suits the sky, but painted lines have to stay straight.
  a.x = mix(a.x, straight.x + 20.0 + uYaw, smoothstep(0.0, 40.0, a.y));
  vec3 c = fieldAt(a, uLand.y);
  if (uLand.x < 0.8 && a.y > -25.0) c += edgeLamps(a);
  return c;
}

// Where a point of the picture lies in the view straight ahead over the nose. The runway
// belongs to the nose, not to wherever the camera happens to be looking.
vec2 overNose(vec2 p) {
  vec2 v = (p - vec2(850.0, 430.0) - uShift) / ${fix(748 * FIT.k)};
  float c = cos(uLook), s = sin(uLook), k = 1.0 / max(c - v.x * s, 0.12);
  vec2 q = turn(uRoll) * (vec2(s + v.x * c, v.y) * k) * ${fix(748 * FIT.k / 0.97)};
  return q + vec2(-20.0, uPitch);
}

vec3 outside(vec2 p) {
  vec2 q = turn(uRoll) * (p - vec2(800.0, 430.0) - uShift) / 0.97, nose = vec2(0.0);
  q.y += uPitch;
  vec2 dome = wide(q);
  q.x -= (0.555 - uLook) * 900.0; // the horizon swings by as the camera turns
  if (uRun > 0.001) nose = overNose(p);
  q = wide(q);
  vec3 c = vec3(0.0);
  float s = clamp(uStorm, 0.0, 1.0);
  if (uRun > 0.999) c = runway(wide(nose), nose);
  else {
    if (s < 0.999) {
      if (uNight < 0.999) c += cityMoving(q, 0.0) * (1.0 - uNight);
      if (uNight > 0.001) c += nightCity(q) * uNight;
    }
    if (uRun > 0.001) c = mix(c, runway(wide(nose), nose), uRun);
  }
  // Clouds stand in front of the photo, and fill the whole sky in a storm
  vec2 at = (dome - vec2(${fix(DOME.x)}, ${fix(DOME.y)})) / vec2(${fix(DOME.w)}, ${fix(DOME.h)}), e = 0.7 / vec2(textureSize(tSky, 0));
  vec4 sky = (textureLod(tSky, at + e * vec2(1.0, 0.4), 0.0) + textureLod(tSky, at + e * vec2(-0.4, 1.0), 0.0) + textureLod(tSky, at - e * vec2(1.0, 0.4), 0.0) + textureLod(tSky, at - e * vec2(-0.4, 1.0), 0.0)) * 0.25;
  c = c * (1.0 - sky.a) + sky.rgb;
  return c;
}

float box(vec2 p, vec4 r, float soft) {
  vec2 d = abs(p - r.xy - r.zw * 0.5) - r.zw * 0.5;
  return 1.0 - smoothstep(-soft, soft, max(d.x, d.y));
}

vec3 hangarView(vec2 px) {
  // The picture fills the window; the photo print hangs in front of it.
  vec2 s = vec2(1080.0, 1200.0);
  float k = max(uSize.x / s.x, uSize.y / s.y);
  vec2 focus = vec2(clamp(520.0, uSize.x / k * 0.5, s.x - uSize.x / k * 0.5), clamp(600.0, uSize.y / k * 0.5, s.y - uSize.y / k * 0.5));
  vec2 uv = ((px - uSize * 0.5) / (k * 1.03) + focus + uShift * 0.4) / s;
  vec3 c = texture(tHangar, uv).rgb;
  vec2 d = (px - uBeam) / min(uSize.x, uSize.y);
  float r = length(d);
  float spot = smoothstep(0.30, 0.10, r) * 0.9 + smoothstep(0.05, 0.0, r) * 0.25 + exp(-r * 5.0) * 0.12;
  vec3 torch = vec3(1.0, 0.93, 0.80) * spot * uTorch;
  vec3 dark = pow(c, vec3(1.35)) * (vec3(0.030, 0.036, 0.050) + torch * 0.85);
  vec3 lit = c * vec3(0.80, 0.82, 0.84);
  c = mix(dark, lit, uLights);
  vec2 q = turn(0.028) * (px - uPrint.xy);
  vec2 a = abs(q) / uPrint.zw;
  float edge = max(a.x, a.y);
  float shade = exp(-max(length(max(abs(q - vec2(5.0, 12.0)) - uPrint.zw, 0.0)), 0.0) / 16.0);
  c *= 1.0 - 0.55 * shade * step(1.0, edge) * uShow;
  if (edge < 1.0 && uShow > 0.0) {
    vec3 paper = vec3(0.88, 0.87, 0.84);
    vec2 t = q / uPrint.zw / 0.93;
    if (max(abs(t.x), abs(t.y)) < 1.0) paper = texture(tPrint, t * 0.5 + 0.5).rgb;
    c = mix(c, paper * mix(vec3(0.022, 0.026, 0.036) + torch * 1.15, vec3(0.97), uLights), uShow);
  }
  return c;
}

// The hangar from outside: a dark building with its door open. The view through the
// door is the hangar itself, so taxiing in needs no change of picture.
vec3 hangarAhead(vec2 px, vec3 c) {
  if (uDoor > 0.9995) return hangarView(px);
  vec2 opening = 0.506 * vec2(max(uSize.x, 0.86 * uSize.y), uSize.y) * uDoor;
  vec2 d = px - uDoorAt;
  float soft = 0.7 + 1.5 * uDoor;
  // A wide steel building, its low roof sloping away on both sides
  float wide_ = abs(d.x) / opening.x;
  float roof = opening.y * (1.52 - 0.10 * wide_);
  float wall = (1.0 - smoothstep(-soft, soft, abs(d.x) - opening.x * 2.5)) * (1.0 - smoothstep(-soft, soft, -d.y - roof)) * (1.0 - smoothstep(-soft, soft, d.y - opening.y));
  // Ribbed steel in feet: 10 ft from the middle of the door to the ground
  vec2 m = vec2(d.x / opening.x * 20.0, d.y / opening.y * 10.0), mw = vec2(20.0 / opening.x, 10.0 / opening.y);
  float phase = fract(m.x), rib = (smoothstep(0.0, 0.12, phase) - smoothstep(0.30, 0.42, phase)) / (1.0 + 9.0 * mw.x * mw.x * 4.0);
  vec3 metal = vec3(0.215, 0.212, 0.215) * (0.90 + 0.16 * rib) * (0.95 - 0.016 * m.y);
  metal *= 1.0 + 0.22 * detail(m, vec2(0.7, 9.0), mw) + 0.16 * detail(m + 9.0, vec2(5.0, 4.0), mw) + 0.10 * detail(m, vec2(0.12, 0.12), mw);
  metal *= 1.0 - 0.35 * bar((fract((m.x + 10.0) / 20.0) - 0.5) * 20.0, 0.05, mw.x) - 0.30 * bar(m.y + 10.9, 0.06, mw.y);
  metal = mix(metal, vec3(0.17, 0.165, 0.16) * (1.0 + 0.3 * detail(m, vec2(0.6, 0.5), mw)), smoothstep(8.4 - mw.y, 8.4 + mw.y, m.y)); // block footing
  float frame = max(abs(m.x) - 20.0, abs(m.y) - 10.0);
  metal = mix(metal, vec3(0.30, 0.29, 0.28), 1.0 - smoothstep(0.55, 0.55 + 2.0 * mw.x, frame)); // steel door frame
  metal *= 1.0 - 0.45 * (1.0 - smoothstep(0.0, opening.y * 0.06, roof + d.y)); // eaves
  // Wall lamps above and beside the door, each with its pool of light
  for (int i = 0; i < 4; i++) {
    vec2 b = m - vec2(i == 0 ? -34.0 : i == 1 ? -9.0 : i == 2 ? 9.0 : 34.0, -12.3);
    float drop_ = max(b.y, 0.0);
    metal += vec3(1.0, 0.82, 0.56) * uLights * 0.34 * exp(-drop_ / 4.5 - pow(b.x / (1.2 + 0.55 * drop_), 2.0)) * smoothstep(-0.3, 0.4, b.y);
    metal = mix(metal, vec3(1.0, 0.93, 0.78), (1.0 - smoothstep(0.32, 0.32 + 1.5 * mw.x, length(b * vec2(0.6, 1.6)))) * min(1.0, uLights * 1.6));
  }
  vec2 e = abs(d) - opening;
  float edge = max(e.x, e.y), reach = length(max(e, 0.0)) / opening.y;
  vec3 glow = vec3(1.0, 0.80, 0.54) * uLights;
  metal += glow * 0.16 * exp(-reach * 6.0);
  float below = (d.y - opening.y) / opening.y;
  // Concrete slabs lead up to the door, with a yellow line to follow in
  if (below > 0.0) {
    float s = 1.0 / (1.0 + below), depth = 0.9 * uSize.y / opening.y * 10.0;
    vec2 g = vec2(d.x / opening.x * 20.0 * s, depth * (1.0 - s));
    vec2 w = max(vec2(20.0 / opening.x * s, depth * s * s / opening.y + 0.05), vec2(1e-3));
    float mottle = detail(g, vec2(9.0, 12.0), w) * 0.25 + detail(g, vec2(1.6, 2.2), w) * 0.22 + detail(g, vec2(0.3, 0.4), w) * 0.25;
    vec3 slab = vec3(0.235, 0.228, 0.222) * (1.0 + mottle);
    slab *= 1.0 - 0.45 * max(bar((fract(g.x / 12.5) - 0.5) * 12.5, 0.10, w.x), bar((fract(g.y / 12.5) - 0.5) * 12.5, 0.10, w.y));
    slab = mix(slab, vec3(0.62, 0.47, 0.13), bar(g.x, 0.3, w.x) * (0.8 + detail(g, vec2(0.4, 0.8), w)));
    c = mix(c, slab, clamp((56.0 + 1.5 * grain(vec2(g.y / 3.0, 1.0)) - abs(g.x)) / max(w.x, 0.3), 0.0, 1.0));
  }
  // Light spilling onto the ground in front
  if (below > 0.0) c += glow * 0.34 * exp(-below * 2.2) * (1.0 - smoothstep(0.7, 1.6, wide_ / (1.0 + below * 0.6)));
  c = mix(c, metal, wall);
  if (edge < soft) {
    vec3 inside = hangarView(uSize * 0.5 + d / uDoor);
    // From outside the light looks warm and the doorway shades its own edges
    float near = smoothstep(0.35, 1.0, uDoor);
    inside *= mix(vec3(1.12, 0.92, 0.70), vec3(1.0), near) * mix(0.45 + 0.55 * smoothstep(0.0, 0.22, -edge / opening.y), 1.0, near);
    c = mix(c, inside, 1.0 - smoothstep(-soft, soft, edge));
  }
  return c;
}

float capsule(vec2 p, vec2 a, vec2 b, float ra, float rb, float soft) {
  vec2 d = b - a; float t = clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0);
  return 1.0 - smoothstep(-soft, soft, length(p - a - d * t) - mix(ra, rb, t));
}
/** The line of sight through a point of the picture. */
vec3 sight(vec2 r) { float s = sin(uLook), c = cos(uLook); return vec3(s, 0.0, -c) + vec3(c, 0.0, s) * (r.x - 600.0) / 748.0 + vec3(0.0, (uEyeLine - r.y) / 748.0, 0.0); }

vec2 sheet(vec2 r) { return (r - vec2(-200.0, -400.0)) / vec2(1600.0, 1300.0); }
float within(vec2 t) { vec2 e = smoothstep(vec2(0.0), vec2(0.03), t) * smoothstep(vec2(0.0), vec2(0.03), 1.0 - t); return e.x * e.y; }
/** Follows a line of sight until it meets the cockpit as one of the two renders saw it.
    Returns where on that render, whether it met anything, and how far to trust that. */
vec4 seenFrom(vec3 d, vec3 eye, float look, float line, int channel) {
  vec3 ahead = vec3(sin(look), 0.0, -cos(look)), side = vec3(cos(look), 0.0, sin(look));
  ivec2 size = textureSize(tDepth, 0);
  float before = 0.0, hidden = 0.0, stray = 0.0; vec2 at = vec2(0.0);
  bool front = true;
  for (int i = 0; i <= 36; i++) {
    float now = 1.0 / mix(0.125, 0.0145, float(i) / 36.0), lo = before, hi = now, t = now, miss = 0.0;
    for (int j = 0; j < 8; j++) {
      vec3 p = uEye + d * t - eye;
      float z = max(dot(p, ahead), 1.0);
      at = sheet(vec2(600.0 + 748.0 * dot(p, side) / z, line - 748.0 * p.y / z));
      if (j == 0) { stray = within(at) <= 0.0 ? 1.0 : 0.0; if (stray > 0.5) break; }
      float deep = texelFetch(tDepth, clamp(ivec2(at * vec2(size)), ivec2(0), size - 1), 0)[channel];
      deep = deep < 0.002 ? 1e4 : 1.0 / mix(1.0 / 60.0, 1.0 / 12.0, deep);
      miss = z - deep;
      // Only a step from in front of something to behind it can be where they meet.
      if (j == 0) { bool was = front; front = miss < 0.0; if (front || !was) break; miss = 1e3; }
      else if (miss > 0.0) hi = t; else lo = t;
      t = mix(lo, hi, 0.5);
      if (j == 7 && abs(miss) < 0.9) return vec4(at, 1.0, 1.0);
      if (j == 7) hidden = 1.0; // it slipped past an edge
    }
    before = now;
  }
  return vec4(at, 0.0, stray > 0.5 ? 1e-6 : hidden > 0.5 ? 1e-5 : 1.0);
}
/** The cockpit's cover, daylight and lamplight. Between the two renders, both are bent to fit and blended. */
void cabin(vec2 r, vec3 d, out vec3 cover, out vec3 day, out vec3 lamp) {
  vec2 t = sheet(r);
  if (uSeat <= 0.0) { cover = texture(tMask, t).rgb; day = texture(tDay, t).rgb; lamp = texture(tLamp, t).rgb; return; }
  bool known = true;
  if (uSeat >= 1.0) { cover = texture(tSeatMask, t).rgb; day = texture(tSeatDay, t).rgb; lamp = texture(tSeatLamp, t).rgb; }
  else {
  float w = smoothstep(0.38, 0.62, uSeat);
  vec4 a = vec4(0.0, 0.0, 0.0, 1e-7), b = a;
  // Usually one render is enough. The other fills in what it couldn't see.
  if (w < 1.0) a = seenFrom(d, vec3(-4.9, 0.25, 32.2), 0.555, 250.0, 0);
  if (w > 0.0 || a.w < 1.0) b = seenFrom(d, ${vec(seat.eye)}, 0.0, ${fix(seat.cy)}, 1);
  if (w >= 1.0 && b.w < 1.0) a = seenFrom(d, vec3(-4.9, 0.25, 32.2), 0.555, 250.0, 0);
  float wa = (1.0 - w + 0.001) * a.w, wb = (w + 0.001) * b.w;
  w = wb / (wa + wb);
  vec3 ca = textureLod(tMask, a.xy, 0.0).rgb * a.z, cb = textureLod(tSeatMask, b.xy, 0.0).rgb * b.z;
  cover = mix(ca, cb, w);
  float ka = (1.0 - w) * ca.r, kb = w * cb.r, k = 1.0 / max(ka + kb, 0.001);
  day = (textureLod(tDay, a.xy, 0.0).rgb * ka + textureLod(tSeatDay, b.xy, 0.0).rgb * kb) * k;
  lamp = (textureLod(tLamp, a.xy, 0.0).rgb * ka + textureLod(tSeatLamp, b.xy, 0.0).rgb * kb) * k;
  known = max(a.w, b.w) > 0.5;
  }
  // Where neither saw anything, or beside the panel, it's the shadow under the glareshield and not open sky.
  if (cover.r < 0.99 && d.z < -0.1) {
    vec3 q = uEye - d * (uEye.z / d.z);
    if (known ? q.y < 1.5 && q.x > -11.0 && q.x < -5.5 : q.y < 4.0 && q.x > -8.0 && q.x < 34.0) { day = mix(vec3(0.05), day, cover.r); lamp *= cover.r; cover.r = 1.0; }
  }
}

/** Everything that moves on the dials. q is in inches on the dial faces, y up. */
void dials(inout vec3 k, vec2 q, float light, float soft) {
  vec3 white = vec3(0.98, 0.97, 0.92) * light; vec2 h = q - vec2(0.0, 0.25), r;
  if (dot(h, h) < 2.2) { // airspeed
    r = turn(uNeedles.x) * h;
    k *= 1.0 - 0.5 * capsule(r + vec2(-0.05, 0.06), vec2(0.0, -0.3), vec2(0.0, 1.18), 0.07, 0.03, 0.06);
    k = mix(k, white, capsule(r, vec2(0.0, -0.32), vec2(0.0, 1.2), 0.065, 0.028, soft)); k = mix(k, vec3(0.05) * light, capsule(r, vec2(0.0), vec2(0.0, 0.01), 0.13, 0.13, soft));
  }
  h = q - vec2(7.2, 0.25);
  if (dot(h, h) < 2.2) { // altimeter
    r = turn(uNeedles.z) * h;
    k = mix(k, white, max(capsule(r, vec2(0.0), vec2(0.0, 0.52), 0.05, 0.12, soft), capsule(r, vec2(0.0, 0.52), vec2(0.0, 0.78), 0.12, 0.015, soft)));
    r = turn(uNeedles.y) * h;
    k *= 1.0 - 0.5 * capsule(r + vec2(-0.05, 0.06), vec2(0.0, -0.3), vec2(0.0, 1.18), 0.07, 0.03, 0.06);
    k = mix(k, white, capsule(r, vec2(0.0, -0.32), vec2(0.0, 1.24), 0.07, 0.028, soft));
  }
  h = q - vec2(7.2, -3.6);
  if (dot(h, h) < 2.2) k = mix(k, white, capsule(turn(uNeedles.w) * h, vec2(0.0, -0.25), vec2(0.0, 1.15), 0.065, 0.028, soft)); // climb
  h = q - vec2(0.0, -3.6);
  if (dot(h, h) < 2.0) { // turn coordinator
    r = turn(uTurnRate) * h;
    k = mix(k, white, max(max(capsule(r, vec2(-1.0, 0.05), vec2(1.0, 0.05), 0.045, 0.045, soft), capsule(r, vec2(-0.3, 0.2), vec2(0.3, 0.2), 0.035, 0.035, soft)), capsule(r, vec2(0.0, 0.05), vec2(0.0, 0.06), 0.13, 0.13, soft)));
  }
  h = (q - vec2(3.6, -3.6)) * vec2(1.0, -1.0); // heading: the card turns under a fixed aircraft
  if (dot(h, h) < 2.25) {
    vec2 u = turn(uHeading) * h / 3.1 + 0.5, v = h / 3.1 + 0.5;
    vec4 card = texture(tHeading, vec2(clamp(u.x, 0.0, 1.0) * 0.5, u.y * 2.0 / 3.0)), fixed_ = texture(tHeading, vec2(0.5 + clamp(v.x, 0.0, 1.0) * 0.5, v.y * 2.0 / 3.0));
    k = mix(k, card.rgb * light, card.a); k = mix(k, fixed_.rgb * light, fixed_.a);
  }
  h = (q - vec2(3.6, 0.25)) * vec2(1.0, -1.0); // attitude
  float d = length(h), disc = 1.0 - smoothstep(1.21, 1.21 + soft * 2.0, d);
  if (disc > 0.0) {
    vec2 t = turn(uRoll) * h; t.y += uPitch * 0.0085;
    vec3 card = mix(vec3(0.07, 0.42, 0.82), vec3(0.52, 0.25, 0.07), smoothstep(-soft, soft, t.y));
    card = mix(card, vec3(0.92), 1.0 - smoothstep(0.018, 0.018 + soft, abs(t.y)));
    for (int i = 1; i < 4; i++) { float y = 0.22 * float(i), wd = i == 2 ? 0.30 : 0.16; card = mix(card, vec3(0.88), (1.0 - smoothstep(0.012, 0.012 + soft, abs(abs(t.y) - y))) * (1.0 - smoothstep(wd, wd + soft, abs(t.x)))); }
    card *= light * (1.05 - 0.45 * smoothstep(0.8, 1.21, d));
    vec3 orange = vec3(1.0, 0.50, 0.04) * light;
    float wings = max(capsule(vec2(abs(h.x), h.y), vec2(0.30, 0.0), vec2(0.86, 0.0), 0.04, 0.04, soft), max(capsule(h, vec2(0.0), vec2(0.0, 0.01), 0.055, 0.055, soft), capsule(vec2(abs(h.x), h.y), vec2(0.30, 0.0), vec2(0.18, 0.12), 0.035, 0.035, soft)));
    k = mix(k, mix(card, orange, wings), disc);
  }
}

// The magnetic compass: a floating card seen from behind, so it reads right to left. It
// stays level while the aircraft banks around it.
vec3 compass(vec2 q, vec3 k, float light) {
  float soft = 0.012 + 0.03 * uUnits;
  float window = (1.0 - smoothstep(1.10 - soft, 1.10, abs(q.x))) * (1.0 - smoothstep(0.50 - soft, 0.50, abs(q.y)));
  if (window <= 0.0) return k;
  vec2 v = turn(uRoll) * (q * vec2(1.0, -1.0)); v.y += uPitch * 0.0012;
  float side = clamp(v.x / 1.3, -0.95, 0.95), around = asin(side), curve = sqrt(1.0 - side * side);
  vec2 at = vec2(fract((around - uCompass) / 6.2831853), 2.0 / 3.0 + clamp(v.y / 1.24 + 0.5, 0.02, 0.98) / 6.0);
  vec3 card = textureLod(tHeading, at, max(log2(4.3 * uUnits / curve), 0.0)).rgb * light * (0.35 + 0.65 * curve);
  card *= 1.0 - 0.45 * smoothstep(0.25, 0.5, q.y); // shade under the rim
  card = mix(card, vec3(1.0, 0.42, 0.05) * light, 1.0 - smoothstep(0.018, 0.018 + soft, abs(q.x)));
  return mix(k, card + k * 0.35, window);
}

// Makes painted colors richer: strong ones (dial arcs, switches, knobs) gain the most, while
// the tan trim and black plastic keep their natural look. The panel face also gets crisper.
vec3 vivid(vec3 c, float face) {
  float hi = max(c.r, max(c.g, c.b)), lo = min(c.r, min(c.g, c.b));
  float paint = smoothstep(0.42, 0.72, (hi - lo) / max(hi, 0.02)) * smoothstep(0.02, 0.07, hi);
  c = max(mix(vec3(luma(c)), c, 1.12 + 0.26 * paint), 0.0) * (1.0 + 0.38 * paint * (1.0 - smoothstep(0.25, 0.75, hi)));
  float l = luma(c);
  return c * mix(1.0, mix(0.80, 1.28, smoothstep(0.04, 0.42, l)), face);
}

vec3 cockpitView(vec2 view_) {
  vec2 p = uCenter + (view_ - uCenter) / (1.0 + 0.3 * uDrop);
  p.y -= 1250.0 * uDrop;
  vec2 r = (p - vec2(${fix(FIT.x)}, ${fix(FIT.y)})) / ${fix(FIT.k)};
  vec3 d = sight(r), cover, day, lamp;
  cabin(r, d, cover, day, lamp);
  float panel = cover.r * (1.0 - smoothstep(0.35, 0.85, uDrop)); // it fades as you climb out
  vec3 c = vec3(0.0);
  if (panel < 0.998) {
    vec2 o = view_; float shine = 0.0;
    if (uWet > 0.01) {
      vec3 d = beads(p + 9.0 * vec2(noise(p / 13.0), noise(p / 13.0 + 9.0)), 62.0, 0.5, 0.34, 1.0) + beads(p + 31.0 + 5.0 * noise(p / 8.0), 33.0, 0.8, 0.2, 5.0) + beads(p + 77.0, 13.0, 1.0, 0.12, 9.0);
      o += d.xy * 60.0; shine = (0.06 * dot(d.xy, vec2(-0.3, -0.9)) - 0.035 * d.z * dot(d.xy, d.xy));
    }
    c = uHangar > 0.999 && uDoor > 0.9995 ? vec3(0.0) : outside(o) + shine * (0.35 + uFlash);
    if (uHangar > 0.001) c = mix(c, hangarAhead(vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y), c), uHangar);
  }
  if (panel > 0.002) {
    float flash = uFlash * 0.45, power = mix(0.42, 1.0, uMaster);
    // Light from the windows: warm at sunset, grey in cloud, almost gone at night
    vec3 sky = mix(vec3(0.74, 0.70, 0.68), vec3(0.22, 0.25, 0.34), uNight);
    sky = mix(sky, vec3(0.50, 0.55, 0.62), uStorm) * power + flash * vec3(0.8, 0.9, 1.05);
    vec3 lamps = vec3(1.0, 0.84, 0.64) * uMaster * mix(0.34, 0.62, max(uNight, uStorm * 0.5));
    vec3 k = vivid(day * sky + lamp * lamps, cover.g);
    if (cover.g > 0.01) {
      vec3 q = uEye + d * ((-0.25 - uEye.z) / d.z);
      vec3 m = k; float light = dot(sky, vec3(0.3)) + 0.68 * uMaster; dials(m, q.xy, light, 0.02 + 0.045 * uUnits);
      q = uEye + d * (-uEye.z / d.z);
      vec2 plate = vec2(q.x - 5.4, 3.05 - q.y) / vec2(3.6, 0.85);
      if (plate.x > 0.0 && plate.y > 0.0 && plate.x < 1.0 && plate.y < 1.0)
        m = mix(m, vec3(0.98, 0.97, 0.92) * light, textureLod(tHeading, vec2(plate.x * 544.0 / 1024.0, (5.0 + plate.y) / 6.0), max(log2(4.4 * uUnits), 0.0)).r);
      q = uEye + d * ((0.55 - uEye.z) / d.z);
      vec2 g = vec2(q.x - ${fix(STACK.x)}, ${fix(STACK.y)} - q.y) / vec2(${fix(STACK.w)}, ${fix(STACK.h)});
      if (g.x > 0.0 && g.y > 0.0 && g.x < 1.0 && g.y < 1.0) m += texture(tScreens, g).rgb * uGps * 1.1;
      k = mix(k, m, cover.g);
    }
    {
      vec3 q = uEye + d * ((2.18 - uEye.z) / d.z);
      k = compass(q.xy - vec2(12.2, 6.35), k, dot(sky, vec3(0.3)) + 0.68 * uMaster);
    }
    if (cover.b > 0.01) {
      vec3 n = cross(uTabU, uTabV), q = uEye + d * (dot(uTabAt - uEye, n) / dot(d, n)) - uTabAt;
      vec3 s = texture(tGps, vec2(0.5 + dot(q, uTabU) / ${fix(SCREEN.w)}, 0.5 - dot(q, uTabV) / ${fix(SCREEN.h)})).rgb;
      k = mix(k, k * (1.0 - 0.85 * uGps) + s, cover.b);
    }
    c = mix(c, k, panel);
  }
  return c;
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y);
  vec3 c = cockpitView((px - uSize * 0.5) * uUnits + uCenter);
  vec2 v = px / uSize - 0.5;
  c *= 1.0 - dot(v, v) * 0.45;
  c += (hash(px + fract(uTime) * 91.0) - 0.5) * mix(0.012, 0.008, uNight); // just enough to stop banding
  color = vec4(c, 1.0);
}`;

function loadImage(src) {
  return new Promise((go, fail) => { const i = new Image(); i.onload = () => go(i); i.onerror = () => fail(new Error(`Could not load ${src}`)); i.src = src; });
}
function sheet(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  return { canvas, g: canvas.getContext('2d') };
}
function outline(g, points) { g.beginPath(); points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); }
// A soft-edged shape. Drawn as a shadow, because Safari has no canvas blur.
function softShape(area, k, blur, shapes, onto) {
  const s = onto ?? sheet(area.w * k, area.h * k);
  s.g.shadowColor = '#000'; s.g.shadowBlur = blur * k; s.g.shadowOffsetX = 9000;
  s.g.setTransform(k, 0, 0, k, -9000 - area.x * k, -area.y * k);
  for (const p of shapes) { outline(s.g, p); s.g.fill(); }
  return s;
}

// Removes the cockpit from the second photo so only the view is left, using
// the third photo (taken seconds earlier) for the ground that was hidden.
function clearView(cityPhoto, cloudPhoto, k) {
  const fill = sheet(1600 * k, 1200 * k);
  fill.g.scale(k, k);
  fill.g.fillStyle = '#0e0d0e'; fill.g.fillRect(0, 0, 1600, 1200);
  fill.g.save(); fill.g.translate(2830, 0); fill.g.scale(-1, 1); fill.g.drawImage(cityPhoto, 0, 0, 1600, 1200); fill.g.restore();
  fill.g.fillStyle = '#0e0d0e'; fill.g.fillRect(0, 745, 1600, 500);
  fill.g.save();
  outline(fill.g, [[130, 505], [1325, 505], [1325, 775], [980, 775], [840, 782], [700, 830], [560, 900], [450, 960], [330, 1050], [130, 1140]]);
  fill.g.clip(); fill.g.drawImage(cloudPhoto, 130, -342, 1200, 1600);
  fill.g.restore();
  fill.g.setTransform(1, 0, 0, 1, 0, 0);
  fill.g.globalCompositeOperation = 'destination-in';
  fill.g.drawImage(softShape({ x: 0, y: 0, w: 1600, h: 1200 }, k, 26, [CITY_DASH]).canvas, 0, 0);
  // The city photo fades at the top into the cloud photo, which shows more sky.
  const top = sheet(1600 * k, 1200 * k);
  const fade = top.g.createLinearGradient(0, 0, 0, 150 * k);
  fade.addColorStop(0, 'transparent'); fade.addColorStop(1, '#000');
  top.g.fillStyle = fade; top.g.fillRect(0, 0, 1600 * k, 1200 * k);
  top.g.globalCompositeOperation = 'source-in';
  top.g.drawImage(cityPhoto, 0, 0, 1600 * k, 1200 * k);
  const out = sheet(1600 * k, (1200 + SKY) * k);
  out.g.scale(k, k);
  for (const edge of [130, 1330]) { out.g.save(); out.g.translate(edge * 2, 0); out.g.scale(-1, 1); out.g.drawImage(cloudPhoto, 130, SKY - 342, 1200, 1600); out.g.restore(); }
  out.g.drawImage(cloudPhoto, 130, SKY - 342, 1200, 1600);
  out.g.drawImage(top.canvas, 0, SKY, 1600, 1200);
  out.g.drawImage(fill.canvas, 0, SKY, 1600, 1200);
  return out.canvas;
}

/** The heading gauge: its turning card on the left, the fixed aircraft on the right.
    Below them, the magnetic compass card unrolled into a strip, then the call sign plate. */
function headingGauge() {
  const S = 512, { canvas, g } = sheet(S * 2, S * 1.5), u = S / 180;
  const cream = '#ece4d0';
  g.lineCap = 'butt'; g.strokeStyle = g.fillStyle = cream; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.save(); g.translate(S / 2, S / 2);
  for (let d = 0; d < 360; d += 5) {
    g.save(); g.rotate(d * Math.PI / 180);
    g.lineWidth = (d % 10 ? 1.1 : 1.7) * u;
    g.beginPath(); g.moveTo(0, -69 * u); g.lineTo(0, (d % 10 ? -64 : -60) * u); g.stroke();
    if (d % 30 === 0) {
      const text = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[d] ?? String(d / 10);
      g.font = `700 ${(isNaN(text) ? 17 : 13) * u}px ${MONO}`; g.fillText(text, 0, -48 * u);
    }
    g.restore();
  }
  g.restore();
  g.save(); g.translate(S * 1.5, S / 2); g.scale(u, u);
  g.strokeStyle = '#ff7f1f'; g.lineWidth = 2.8; g.lineCap = g.lineJoin = 'round';
  g.beginPath(); g.moveTo(0, -30); g.lineTo(0, 27); g.moveTo(-25, -4); g.lineTo(0, -9); g.lineTo(25, -4); g.moveTo(-10, 25); g.lineTo(0, 22); g.lineTo(10, 25); g.stroke();
  g.fillStyle = '#ffa52e'; g.beginPath(); g.moveTo(-5, -74); g.lineTo(5, -74); g.lineTo(0, -63); g.fill();
  g.restore();
  g.save(); g.translate(0, S); g.fillStyle = '#0b0b0c'; g.fillRect(0, 0, S * 2, S / 4);
  g.beginPath(); g.rect(0, 0, S * 2, S / 4); g.clip(); g.fillStyle = '#f6f0df';
  for (let d = 0; d <= 360; d += 5) {
    const x = (1 - d / 360) * S * 2, long = d % 10 === 0;
    g.fillRect(x - (long ? 1.6 : 1), 84, long ? 3.2 : 2, long ? 26 : 16);
    if (d % 30 === 0) {
      const text = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[d % 360] ?? String(d / 10);
      g.font = `700 ${isNaN(text) ? 62 : 50}px ${MONO}`; g.fillText(text, x, 50);
    }
  }
  g.restore();
  // The call sign plate, 3.6 by 0.85 inches, in white on black
  g.save(); g.translate(0, S * 1.25); g.fillStyle = '#000'; g.fillRect(0, 0, S * 2, S / 4); g.fillStyle = '#fff';
  g.font = '600 23px "IBM Plex Sans", system-ui, sans-serif'; g.fillText('CALL SIGN', 272, 21, 200);
  g.font = '700 88px "IBM Plex Sans", system-ui, sans-serif'; g.fillText(PILOT.callSign, 272, 77, 500);
  g.restore();
  return canvas;
}

// Each destination's own color on the tablet
const TINTS = { cruise: '#ff8a3c', storm: '#a78bff', mavis: '#4db8ff', hangar: '#56e08a' };

function createGps() {
  const S = 2.5, { canvas, g } = sheet(GPS.w * S, GPS.h * S);
  const { top, row } = GPS;
  let last = '';
  return {
    canvas,
    rowAt(x, y) {
      const [a, b] = onTablet(x, y), k = GPS.w / SCREEN.w, i = Math.floor(((SCREEN.h / 2 - b) * k - top) / row);
      return Math.abs(a) < SCREEN.w / 2 && i >= 0 ? PLACES[i] ?? null : null;
    },
    /** Returns true when the picture changed. */
    draw({ hover, selected, travelling, wake }) {
      const key = [hover, selected, travelling, Math.round(wake * 24)].join();
      if (key === last) return false;
      last = key;
      g.setTransform(S, 0, 0, S, 0, 0);
      const W = GPS.w, H = GPS.h;
      g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
      g.textBaseline = 'middle'; g.textAlign = 'left';
      if (wake <= 0) return true;
      if (wake < 1) {
        g.fillStyle = '#cfe3e6'; g.font = `700 28px ${MONO}`; g.fillText('NAVIGATION', 24, 48);
        g.font = `400 23px ${MONO}`; g.fillStyle = '#7f9ba1';
        ['Position', 'Weather', 'Database'].forEach((t, i) => { if (wake > 0.2 + i * 0.22) g.fillText(`${t}  OK`, 24, 112 + i * 42); });
        g.fillStyle = '#16282d'; g.fillRect(14, H - 34, W - 28, 5); g.fillStyle = '#cfe3e6'; g.fillRect(14, H - 34, (W - 28) * wake, 5);
        return true;
      }
      const shade = g.createLinearGradient(0, 0, 0, H);
      shade.addColorStop(0, '#0b2c44'); shade.addColorStop(1, '#061624');
      g.fillStyle = shade; g.fillRect(0, 0, W, H);
      g.fillStyle = '#ff6fcf'; g.font = `700 28px ${MONO}`; g.fillText(travelling ? 'EN ROUTE' : 'FLY TO', 18, 34);
      g.fillStyle = '#2f7ea6'; g.fillRect(0, top - 4, W, 2);
      PLACES.forEach((d, i) => {
        const y = top + i * row, on = selected === d.id;
        if (on || hover === d.id) { g.fillStyle = on ? '#ffab36' : '#12557a'; g.fillRect(6, y + 2, W - 12, row - 6); }
        if (!on) { g.fillStyle = TINTS[d.id] ?? '#ffab36'; g.fillRect(5, y + 14, 6, row - 30); }
        g.fillStyle = on ? '#150c04' : '#ffffff';
        g.font = `700 42px ${MONO}`; g.fillText(d.gps, 18, y + 42, W - 36);
        g.fillStyle = on ? '#3a2408' : '#8fd8ff'; g.font = `400 26px ${MONO}`; g.fillText(d.world, 18, y + 82, W - 36);
      });
      return true;
    },
  };
}

export async function createScene({ canvas, onSelect, onSwitch, calmMotion = false, sound = { play() {}, update() {} } }) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL 2 is not available');

  const names = ['panel-day.jpg', 'panel-lamp.jpg', 'panel-mask.png', 'city.jpg', 'clouds.jpg', 'runway.jpg', 'hangar.jpg', 'crack.jpg', 'seat-day.jpg', 'seat-lamp.jpg', 'seat-mask.png', 'panel-depth.png'];
  const [photos] = await Promise.all([
    Promise.all(names.map((n) => loadImage(`img/${n}`))),
    Promise.race([Promise.all([`700 22px ${MONO}`, '700 22px "IBM Plex Sans"', '600 22px "IBM Plex Sans"'].map((font) => document.fonts?.load(font))), new Promise((r) => setTimeout(r, 1500))]).catch(() => {}),
  ]);
  const [day, lamp, cover, cityPhoto, clouds, runway, hangar, crack, seatDay, seatLamp, seatCover, depth] = photos;

  const shader = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const link = (vertex, fragment) => {
    const p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, vertex)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  };
  const program = link(VERTEX, FRAGMENT);
  gl.useProgram(program);
  gl.bindVertexArray(gl.createVertexArray());
  const at = {};
  for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(program, i); at[name] = gl.getUniformLocation(program, name);
  }
  const set = (name, ...v) => gl[`uniform${v.length}f`](at[name], ...v);

  let units = 0;
  function texture(name, source, wrap = gl.CLAMP_TO_EDGE) {
    const unit = units++, t = gl.createTexture();
    const upload = () => {
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.generateMipmap(gl.TEXTURE_2D);
    };
    upload();
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.uniform1i(at[name], unit);
    return upload;
  }
  const gps = createGps();
  gps.draw({ wake: 0 });
  texture('tDay', day); texture('tLamp', lamp);
  texture('tMask', cover);
  texture('tSeatDay', seatDay); texture('tSeatLamp', seatLamp); texture('tSeatMask', seatCover); texture('tDepth', depth);
  texture('tCity', clearView(cityPhoto, clouds, Math.max(innerWidth, innerHeight) * devicePixelRatio > 1700 ? 2 : 1.5), gl.MIRRORED_REPEAT);
  texture('tClouds', clouds, gl.MIRRORED_REPEAT);
  texture('tRunway', runway, gl.MIRRORED_REPEAT);
  texture('tHangar', hangar);
  texture('tPrint', crack);
  texture('tHeading', headingGauge());
  const refreshGps = texture('tGps', gps.canvas);
  const screens = createDisplays();
  screens.draw({ on: false });
  const refreshScreens = texture('tScreens', screens.canvas);
  const SKY_UNIT = units, sky = createClouds(gl, link, SKY_UNIT);
  gl.useProgram(program); gl.uniform1i(at.tSky, SKY_UNIT);
  set('uTabAt', ...TABLET.c); set('uTabU', ...TABLET.u); set('uTabV', ...TABLET.v);

  let address = false, reduced = calmMotion, world = 'cruise', entered = false, trip = null, quality = 1, dpr = 1;
  const power = { master: { on: false, wake: 0 }, avionics: { on: false, wake: 0 } };
  const storm = { level: 0.35, want: 0.35, clear: 0, wantClear: 0, roll: 0, spin: 0, loose: 0, turning: 0, next: 4, struck: -99, x: 0, y: 0 };
  const night = { wave: 0, check: 0, done: 0, step: 'idle' };
  const lamps = { want: 0, now: 0 };
  // How much of each place is showing. A trip eases these from one mix to the next.
  const mix = { night: 0, storm: 0, run: 0, hangar: 0, drop: 0, fog: 0, door: 1, lamp: 0, torch: 1, show: 1, yaw: 0, seat: 0 };
  const land = { height: 1, flown: 0, side: 0, speed: 0, bump: 0 };
  const TOUCH = 6.6; // seconds from choosing the hangar to the wheels touching
  const LANDING = 0.0078 * 0.2236 / (TOUCH - 1.5); // speed over the ground as they touch
  const view = { x: 800, y: 480, z: 1, vx: 0, vy: 0, vz: 0, sx: 0, sy: 0, hover: null, selected: 'cruise', seated: null };
  const pointer = { x: 0, y: 0, moved: false };
  // The visitor's hands on the yoke: x banks, y pulls back.
  const yoke = { x: 0, y: 0, tx: 0, ty: 0, keys: new Set() };
  const flight = { roll: 0, nose: 0, drift: 0, knots: 99, feet: 1230, climb: 0, rate: 0, heading: 282 };
  const compass = { at: 282, speed: 0 }; // floats in fluid, so it swings past and settles
  let w = 1, h = 1, perPixel = 1, drag = null, time = 0, travel = 0, last = performance.now(), slow = 0, frames = 0, spent = 0;

  let barHeight = 44, audible = true;
  const hud = document.querySelector('#hud');
  placeButtons(hud);
  function resize() {
    w = innerWidth; h = Math.max(1, innerHeight);
    dpr = Math.min(devicePixelRatio, 2) * quality;
    barHeight = document.querySelector('#hud')?.offsetHeight ?? 44;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    // The project panel stops above the controls.
    const [, , full] = rest();
    document.documentElement.style.setProperty('--controls', `${Math.round(onPanel() ? (w > 900 ? 16 : (h * 830) / full) : 74)}px`);
  }
  addEventListener('resize', resize);
  resize();

  function arrive(id) {
    world = id;
    Object.assign(storm, { want: 0.35, wantClear: 0, clear: 0, next: 3, turning: 0, loose: 0, roll: flight.roll, spin: 0 });
    night.step = 'idle';
    lamps.want = 0;
    if (id === 'hangar') lamps.now = 0;
    pointer.moved = false;
    yoke.tx = yoke.ty = 0;
  }

  const spot = (e) => [view.x + (e.clientX - w / 2) * perPixel, view.y + (e.clientY - h / 2) * perPixel];
  const pick = (e) => (!entered || trip || world === 'hangar' || power.avionics.wake < 1 ? null : gps.rowAt(...spot(e))?.id ?? null);
  const track = (e) => { pointer.x = (e.clientX / w) * 2 - 1; pointer.y = (e.clientY / h) * 2 - 1; pointer.moved = true; };
  canvas.addEventListener('pointerdown', (e) => {
    track(e);
    drag = { x: e.clientX, y: e.clientY, moved: 0 };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    track(e);
    if (!drag) { view.hover = pick(e); canvas.classList.toggle('hot', Boolean(view.hover)); return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
    if (drag.moved > 6 && entered && world !== 'hangar') {
      const reach = Math.min(w, h) * 0.42;
      yoke.tx = clamp(dx / reach, -1, 1); yoke.ty = clamp(dy / reach, -1, 1);
      canvas.classList.add('dragging');
    }
  });
  const release = (e) => {
    const click = drag && drag.moved <= 6 && e.type === 'pointerup';
    drag = null;
    yoke.tx = yoke.ty = 0; // let go and the aircraft levels itself
    canvas.classList.remove('dragging');
    if (!click) return;
    if (entered && !power.master.on) { onSwitch('master'); return; }
    if (entered && !power.avionics.on) { onSwitch('avionics'); return; }
    const id = pick(e);
    if (id) onSelect(id);
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  // Arrow keys fly too, unless a dialog or a control that needs them is in use.
  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  addEventListener('keydown', (e) => {
    if (!ARROWS[e.key] || !entered || world === 'hangar' || e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.querySelector('dialog[open]') || e.target.closest?.('input, textarea, select, #briefing')) return;
    yoke.keys.add(e.key); e.preventDefault();
  });
  addEventListener('keyup', (e) => yoke.keys.delete(e.key));
  addEventListener('blur', () => yoke.keys.clear());

  function startTrip(id, instant = false) {
    const from = { ...mix, storm: mix.storm * (1 - storm.clear) };
    arrive(id);
    if (instant) {
      Object.assign(mix, { night: id === 'mavis' ? 1 : 0, storm: id === 'storm' ? 1 : 0, run: 0, fog: 0, hangar: id === 'hangar' ? 1 : 0, drop: id === 'hangar' ? 1 : 0, door: 1, lamp: 0, torch: 1, show: 1, yaw: 0, seat: 0 });
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      trip = { id, from, t: 0, side: Math.random() < 0.5 ? -1 : 1, length: reduced ? 1.6 : id === 'hangar' ? 11.9 : from.hangar > 0.5 ? 6 : id === 'cruise' ? 4.6 : 5.4, resolve };
    });
  }

  /** Eases every part of the picture along the trip, with no cuts. */
  function updateTrip(dt) {
    trip.t += dt;
    const { t, id, from, length } = trip;
    const passing = (at) => t >= at && t - dt < at;
    const go = (key, to, a, b) => { mix[key] = lerp(from[key], to, smooth(t, a, b)); };
    const swell = Math.sin(Math.PI * clamp(t / length, 0, 1)) ** 2;
    if (reduced) {
      // Less motion: one slow dissolve
      go('night', id === 'mavis' ? 1 : 0, 0, length); go('storm', id === 'storm' ? 1 : 0, 0, length);
      go('hangar', id === 'hangar' ? 1 : 0, 0, length); go('drop', id === 'hangar' ? 1 : 0, 0, length);
    } else if (id === 'hangar') {
      // Lean into the pilot's seat and look straight ahead, then down through cloud
      mix.seat = smooth(t, 0.3, 2.3);
      mix.fog = smooth(t, 0, 1.5) * (1 - smooth(t, 1.9, 3.5));
      mix.run = smooth(t, 1.5, 1.9);
      go('night', 0, 1.2, 2.8); go('storm', 0, 1.2, 2.8);
      // Final approach at a steady speed, a flare, then the brakes
      const s = clamp((t - 1.5) / (TOUCH - 1.5), 0, 1), after = Math.max(0, t - TOUCH), roll = Math.min(after, 2.8);
      // Distance closes quickly at first, then settles to a real landing speed near the ground
      const left = (Math.exp(-2.5 * s) - Math.exp(-2.5)) / (1 - Math.exp(-2.5));
      const speed = LANDING * (after ? 1 : Math.exp(2.5 * (1 - s)));
      land.height = 0.022 + 0.978 * left ** 1.1;
      land.flown = -0.001 + 0.0078 * (1 - left) + LANDING * (roll - roll * roll / 5.6);
      land.side = -0.1368 * (0.7 + 0.3 * smooth(s, 0, 0.35)); // lined up with the runway early, as you should be
      land.speed = speed * (after ? 1 - roll / 2.8 : 1);
      land.bump = after ? Math.exp(-after * 5) * Math.sin(after * 21) * 15 + Math.exp(-after * 1.6) * Math.sin(after * 47) * 2.2 : 0;
      if (passing(TOUCH)) sound.play('touchdown');
      if (passing(10.95)) sound.play('lamp');
      if (passing(11.55)) sound.play('torch');
      // Turn off the runway, then taxi in through the open door
      mix.yaw = smooth(t, 7.4, 9.6);
      mix.hangar = t > 7.4 ? 1 : 0;
      mix.door = t > 10.3 ? 1 : Math.exp(lerp(Math.log(0.10), 0, smooth(t, 7.4, 10.3)));
      // Climb out, and the power fails. The flashlight clicks on.
      mix.drop = smooth(t, 9.7, 11.2);
      mix.lamp = 0.62 * (1 - smooth(t, 10.95, 11.05) * 0.7 + smooth(t, 11.07, 11.15) * 0.5 - smooth(t, 11.2, 11.4) * 0.8);
      mix.show = t > 11.45 ? 1 : 0;
      mix.torch = smooth(t, 11.55, 11.8);
    } else if (from.hangar > 0.5) {
      // Back into the seat in the dark, then up into cloud that slowly clears
      if (passing(0.1)) sound.play('torch');
      mix.torch = 1 - smooth(t, 0.1, 0.8); mix.show = 1 - smooth(t, 0.3, 1.2);
      go('drop', 0, 0.3, 2.6);
      mix.night = id === 'mavis' ? 1 : 0; mix.storm = id === 'storm' ? 1 : 0;
      go('hangar', 0, 1.6, 3);
      mix.fog = 1 - smooth(t, 2.8, length);
    } else {
      // Dusk turns to night by itself; cloud only builds on the way into a storm.
      go('night', id === 'mavis' ? 1 : 0, 0.2, id === 'storm' ? 3.2 : length - 0.3);
      go('storm', id === 'storm' ? 1 : 0, id === 'storm' ? 1.2 : 0.4, id === 'storm' ? 4.4 : length - 0.6);
      const cloudy = id === 'storm' ? 0.8 : from.storm > 0.3 ? 0.55 : 0;
      mix.fog = cloudy * swell;
    }
    if (t < length) return reduced ? 0 : id === 'hangar' ? swell * (1 - smooth(t, 3.8, TOUCH)) : swell;
    const done = trip.resolve;
    trip = null;
    Object.assign(mix, { fog: 0, run: 0, door: 1, lamp: 0, torch: 1, show: 1, yaw: 0, seat: 0 });
    done();
    return 0;
  }

  /** Where the camera rests, in photo units, and how many units tall the view is. */
  function rest() {
    const aspect = w / h, narrow = w < 560;
    const full = Math.max((narrow ? 900 : 1230) / aspect, Math.min(1204, 2200 / aspect));
    const halfW = (full * aspect) / 2;
    const x = lerp(narrow ? 640 : lerp(752, 856, smooth(halfW, 630, 1050)), 850, mix.seat);
    let y = BOTTOM - full / 2;
    if (!onPanel()) y += ((barHeight + 14) * full) / h; // small screens keep a strip of buttons
    if (!entered) y -= 130; // more sky behind the title
    return [x, y, full];
  }
  /** Whether the controls are big enough on screen to press. */
  function onPanel() { return w >= 560 && Math.min(w / 1230, Math.max(h / 1204, w / 2200)) >= 0.45; }

  function updateStorm(dt) {
    storm.level = damp(storm.level, storm.want, 0.9, dt);
    storm.clear = damp(storm.clear, storm.wantClear, 0.55, dt);
    const rough = (reduced ? 0.1 : 1) * storm.level * (1 - storm.clear);
    const gust = rough * (Math.sin(time * 1.7) * 0.5 + Math.sin(time * 3.9 + 2) * 0.55 + Math.sin(time * 7.3 + 1) * 0.35) * (storm.want > 0.9 ? 1.5 : 0.6);
    storm.loose = Math.max(0, storm.loose - dt);
    storm.turning = Math.max(0, storm.turning - dt);
    const bank = storm.turning > 0 ? (reduced ? 0.1 : 0.42) : 0, swing = storm.loose > 0;
    storm.spin += (-(swing ? 5.2 : 6.5) * (storm.roll - bank) - (swing ? 0.75 : 2.4) * storm.spin + gust) * dt;
    storm.roll = clamp(storm.roll + storm.spin * dt, -0.9, 0.9);
    // Lightning swells and fades softly, well below a strobing rate.
    storm.next -= dt;
    if (storm.next < 0 && !reduced && storm.clear < 0.3) {
      storm.struck = time; storm.next = (storm.want > 0.9 ? 2.4 : 5) + Math.random() * 3;
      storm.x = (Math.random() - 0.5) * 1100; storm.y = -330 + Math.random() * 300;
      sound.play('thunder', storm.x / 700);
    }
    const age = time - storm.struck;
    return { rough, flash: age > 4 ? 0 : age < 0.14 ? age / 0.14 : Math.exp(-(age - 0.14) * 2.6) };
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const real = Math.max(0, (now - last) / 1000);
    last = now;
    const dt = Math.min(real, 0.05);
    time += dt;
    // A dialog's blur is not the scene's fault, so it doesn't count against picture quality.
    if (real < 0.5 && !document.querySelector('dialog[open]')) {
      frames++; spent += real;
      if (frames % 30 === 0) barHeight = document.querySelector('#hud')?.offsetHeight ?? barHeight;
      if (frames === 90) {
        slow = spent / frames > 1 / 38 ? slow + 1 : 0;
        if (slow >= 2 && quality > 0.5) { quality = Math.max(0.5, quality - 0.2); sky.setQuality(quality); resize(); slow = 0; }
        frames = 0; spent = 0;
      }
    }

    const rush = trip ? updateTrip(Math.min(real, 0.1)) : 0;
    const calm = reduced ? 0.2 : 1;

    // Hands on the controls
    if (yoke.keys.size) {
      let x = 0, y = 0;
      for (const k of yoke.keys) { x += ARROWS[k][0]; y += ARROWS[k][1]; }
      yoke.tx = clamp(x, -1, 1); yoke.ty = clamp(y, -1, 1); yoke.held = true;
    } else if (yoke.held) { yoke.held = false; yoke.tx = yoke.ty = 0; }
    const free = trip || world === 'hangar' ? 0 : 1;
    yoke.x = damp(yoke.x, yoke.tx * free, 3.5, dt); yoke.y = damp(yoke.y, yoke.ty * free, 3.5, dt);

    let rough = 0, flash = 0, nose, roll;
    if (world === 'storm') {
      ({ rough, flash } = updateStorm(dt));
      rough *= mix.storm;
      roll = storm.roll + yoke.x * 0.3;
      nose = -rough * (Math.sin(time * 2.6) * 26 + Math.sin(time * 5.1) * 12);
    } else {
      const steady = trip?.id === 'hangar' ? 0.25 : 1;
      roll = steady * (Math.sin(time * 0.21) * 0.035 + Math.sin(time * 0.53) * 0.012) * calm + yoke.x * 0.5;
      nose = Math.sin(time * 0.17 + 1) * 7 * calm;
    }
    const landing = trip?.id === 'hangar' && !reduced;
    if (trip) roll += trip.side * (landing ? smooth(trip.t, 0.1, 0.9) * (1 - smooth(trip.t, 1, 1.9)) : rush) * 0.17 * calm;
    if (landing) nose -= 30 * smooth(trip.t, 0.5, 2.5) * (1 - smooth(trip.t, 3.6, 4.8)) - 18 * smooth(trip.t, 4, 5) * (1 - smooth(trip.t, 5.2, 6)) + 30 * smooth(trip.t, 5.3, 6.4) * (1 - smooth(trip.t, 6.7, 7.8));
    nose += yoke.y * 105;
    flight.roll = damp(flight.roll, roll, world === 'storm' && !trip ? 9 : 2.2, dt);
    flight.nose = damp(flight.nose, nose, world === 'storm' && !trip ? 3 : 1.8, dt);
    flight.drift = damp(flight.drift, -Math.sin(flight.roll) * 130, 0.9, dt);

    // What the gauges feel. Each lags a little, as the real ones do.
    const toKnots = landing ? (trip.t < TOUCH ? 66 : 0) : 99 - flight.nose * 0.42 - Math.abs(flight.roll) * 8 + rush * 9;
    flight.knots = damp(flight.knots, toKnots + rough * Math.sin(time * 4.3) * 5, landing ? 0.5 : 0.8, dt);
    const lift = flight.feet < 700 && !landing ? 900 : flight.feet > 4200 ? -500 : 0;
    const toClimb = landing ? (trip.t < 5.6 ? -780 : trip.t < TOUCH ? -250 : 0) : flight.nose * 10.5 + lift + rough * Math.sin(time * 2.1) * 260;
    flight.climb = damp(flight.climb, clamp(toClimb, -1900, 1900), 1.5, dt);
    // Time runs faster for the altimeter, so a short pull is worth seeing.
    if (landing) flight.feet = damp(flight.feet, 260, 0.55, dt);
    else if (world !== 'hangar') flight.feet += (flight.climb / 60) * 7 * dt;
    flight.rate = damp(flight.rate, clamp(Math.sin(flight.roll) * 0.95, -0.42, 0.42), 3, dt);
    // Turns run faster than life here too.
    if (world !== 'hangar') flight.heading += Math.sin(flight.roll) * 26 * dt;
    const facing = flight.heading + mix.yaw * 70;
    const swirl = calm * (Math.sin(time * 0.83) * 1.3 + Math.sin(time * 1.9 + 2) * 0.6) + rough * (Math.sin(time * 3.1) * 7 + Math.sin(time * 5.3) * 3);
    const step = Math.min(dt, 0.1);
    compass.speed += ((facing + swirl - compass.at) * 7 - compass.speed * 1.9) * step;
    compass.at += compass.speed * step;
    const rolling = landing && trip.t > TOUCH && trip.t < 10 ? 0.22 + 0.78 * land.speed / LANDING : 0;
    sound.update({
      knots: flight.knots, rough, rolling, cloud: mix.fog, lamps: lamps.now, power: power.master.wake,
      cabin: 1 - mix.drop, rain: mix.storm * (1 - storm.clear) * storm.level,
      rpm: landing ? (trip.t < 5.6 ? 1750 : trip.t < TOUCH ? 1250 : trip.t < 9.7 ? 950 : 500) : 2350 + (flight.knots - 99) * 6,
      // It chirps in the flare too, as it should.
      stall: landing ? smooth(trip.t, 6.1, 6.3) * (1 - smooth(trip.t, TOUCH, TOUCH + 0.1)) : trip || world === 'hangar' ? 0 : 1 - smooth(flight.knots, 56, 60),
    });
    travel += dt * (reduced ? 0.3 : 1) * ((world === 'storm' ? 1.4 : 1) + rush * 3.2);

    for (const p of [power.master, power.avionics]) if (p.on) p.wake = Math.min(1, p.wake + Math.min(real, 0.25) / 1.7);
    // Panel lights stutter once, then hold.
    const m = power.master.wake;
    const lit = m >= 1 ? 1 : smooth(m, 0.05, 0.2) * 0.5 - smooth(m, 0.22, 0.28) * 0.35 + smooth(m, 0.32, 0.8) * 0.85;

    const aspect = w / h;
    // The camera glides: it eases away from rest as well as into it.
    const [rx, ry, rz] = rest();
    const glide = (key, to, k) => {
      const speed = `v${key}`;
      view[speed] += ((to - view[key]) * k * k - 2 * k * view[speed]) * dt;
      view[key] += view[speed] * dt;
    };
    if (!view.set) { view.set = true; view.x = rx; view.y = ry; view.z = rz * 0.94; }
    const pace = reduced ? 5 : 1.9;
    const halfW = (rz * aspect) / 2, half = rz / 2;
    glide('x', clamp(rx, halfW - 250, Math.max(1960 - halfW, halfW - 250)), pace);
    glide('y', clamp(ry, half - 2600, 2300 - half), pace);
    glide('z', rz * (1 - rush * 0.035), pace);
    perPixel = view.z / h;
    const sway = !pointer.moved || drag ? 0 : calm;
    view.sx = damp(view.sx, pointer.x * 12 * sway, 2.5, dt); view.sy = damp(view.sy, pointer.y * 9 * sway, 2.5, dt);
    const buzz = calm * (0.12 + rough * 1.6 + rush * 0.5) * (1 - mix.drop);
    const cx = view.x + view.sx + Math.sin(time * 61) * buzz, cy = view.y + view.sy + Math.sin(time * 73 + 1) * buzz + (landing ? land.bump : 0);

    // Lay the page's buttons over the controls they belong to.
    const seated = onPanel() && mix.drop < 0.01;
    if (seated !== view.seated) { view.seated = seated; hud.classList.toggle('panel', seated); if (!seated) hud.style.transform = ''; }
    if (seated && mix.seat !== view.placed) { view.placed = mix.seat; placeButtons(hud, cameraAt(mix.seat)); }
    if (seated) hud.style.transform = `translate(${(w / 2 - cx / perPixel).toFixed(2)}px, ${(h / 2 - cy / perPixel).toFixed(2)}px) scale(${(1 / perPixel).toFixed(5)})`;
    if (screens.draw({ on: power.avionics.on, calm: reduced, sound: audible, address })) refreshScreens();

    if (gps.draw({ hover: view.hover, selected: view.selected, travelling: Boolean(trip), wake: power.avionics.wake })) refreshGps();

    night.wave = damp(night.wave, night.step === 'voice' ? 1 : 0, 2, dt);
    night.check = damp(night.check, night.step === 'check' ? 1 : 0, 2.4, dt);
    night.done = damp(night.done, night.step === 'done' ? 1 : 0, 2.2, dt);
    lamps.now = reduced ? lamps.want : damp(lamps.now, lamps.want, 2.2, dt);
    const stormy = mix.storm * (1 - storm.clear);

    // In clear air there is nothing to work out, once the last wisps have been wiped away.
    const cloudy = stormy > 0.002 || mix.fog > 0.002;
    if (cloudy || view.cloudy !== false) {
      view.cloudy = cloudy;
      sky.draw({ far: travel * 0.16, storm: stormy, level: storm.level, fog: mix.fog, night: mix.night, flash: flash * stormy, flashAt: [storm.x, storm.y], keep: cloudy ? 0.88 ** (1 + rush * 0.7 + flash) : 0 });
    }
    gl.useProgram(program); gl.viewport(0, 0, canvas.width, canvas.height);

    set('uSize', canvas.width, canvas.height);
    set('uUnits', perPixel / dpr); set('uCenter', cx, cy);
    // Far things move less than the panel as you look around.
    const shiftY = view.sy * 1.4 + (Math.max(cy, 400) - 690) * 0.03;
    set('uShift', (cx - 800) * 0.06 + view.sx * 1.6 + flight.drift, shiftY);
    // The hangar grows out of the horizon and comes round from the right as we turn.
    const horizon = (430 + shiftY + 0.97 * (flight.nose - NOSE_DOWN) - cy) / perPixel + h / 2, turnBy = w * 0.95;
    set('uLand', land.height, land.flown, land.side, land.speed); set('uYaw', mix.yaw * turnBy * perPixel);
    set('uDoor', mix.door);
    const camera = cameraAt(mix.seat);
    set('uSeat', mix.seat); set('uLook', camera.yaw); set('uEyeLine', camera.cy); set('uEye', ...camera.eye);
    set('uDoorAt', (w / 2 + (1 - mix.yaw) * turnBy) * dpr, lerp(horizon + h * 0.012, h / 2, mix.door ** 1.3) * dpr);
    set('uTime', time % 1000); set('uTravel', travel); set('uRoll', flight.roll + 0.008); set('uPitch', -flight.nose);
    set('uFog', mix.fog); set('uRun', mix.run); set('uHangar', mix.hangar); set('uDrop', mix.drop);
    set('uNeedles', reading(SPEED, flight.knots), (flight.feet % 1000) / 1000 * Math.PI * 2, flight.feet / 10000 * Math.PI * 2, reading(CLIMB, flight.climb));
    set('uTurnRate', flight.rate); set('uHeading', ((flight.heading + mix.yaw * 70) % 360) * Math.PI / 180); set('uCompass', (compass.at % 360) * Math.PI / 180);
    set('uMaster', clamp(lit, 0, 1)); set('uAvionics', power.avionics.wake); set('uGps', smooth(power.avionics.wake, 0, 0.3));
    set('uStorm', stormy); set('uLevel', storm.level); set('uFlash', flash * stormy * 0.85); set('uFlashAt', storm.x, storm.y);
    set('uWet', clamp(stormy * storm.level * 1.15 + mix.fog * 0.3, 0, 0.95));
    set('uNight', mix.night); set('uWave', night.wave); set('uCheck', night.check); set('uDone', night.done);
    if (mix.hangar > 0) {
      const tall = aspect < 0.8 || w <= 720;
      const size = tall ? Math.min(w * 0.66, h * 0.34) : Math.min(h * 0.5, w * 0.4, 420);
      const px = tall ? w / 2 : Math.max(size / 2 + 24, (w - 420) / 2), py = tall ? h * 0.64 : h * 0.44;
      set('uPrint', px * dpr, py * dpr, (size / 2) * dpr, (size / 2) * dpr);
      // Until the visitor moves, the flashlight wanders near the photo.
      const bx = pointer.moved ? (pointer.x + 1) / 2 * w : px + Math.sin(time * 0.7) * size * 0.32;
      const by = pointer.moved ? (pointer.y + 1) / 2 * h : py + Math.sin(time * 1.1) * size * 0.2;
      view.bx = damp(view.bx ?? bx, bx, 9, dt); view.by = damp(view.by ?? by, by, 9, dt);
      set('uBeam', view.bx * dpr, view.by * dpr); set('uLights', Math.max(lamps.now, mix.lamp)); set('uTorch', mix.torch); set('uShow', reduced ? smooth(mix.hangar, 0.72, 1) : mix.show);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  requestAnimationFrame(frame);
  canvas.classList.add('ready');

  return {
    get world() { return world; },
    enter() { entered = true; },
    /** Turns a switch on. With `instant`, its lights skip the start-up. */
    setPower(name, instant = false) {
      if (!instant) sound.play('switch');
      power[name].on = true; if (instant) power[name].wake = 1;
    },
    travel: startTrip,
    setSelected(id) { view.selected = id; view.hover = null; },
    setLogbook() {},
    setStorm(level, clear = 0) { storm.want = level; storm.wantClear = clear; if (level > 0.9) storm.next = Math.min(storm.next, 0.6); },
    wobble() { storm.spin += reduced ? 0.35 : 2.4; storm.loose = 6; },
    /** Banks onto a new heading for a few seconds. */
    turn() { storm.turning = 4.5; },
    setCalm(on) { reduced = on; },
    setSound(on) { audible = on; },
    /** Shows the email address on the radio in place of EMAIL ME. */
    showAddress(on) { address = on; },
    setHangarLights(on) { if (on !== Boolean(lamps.want)) sound.play('lamp'); lamps.want = on ? 1 : 0; },
    /** 'idle', 'voice', 'check' or 'done' */
    showLights(step) { if (step !== night.step && step !== 'idle') sound.play(step); night.step = step; },
  };
}
