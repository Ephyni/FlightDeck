#include <metal_stdlib>
using namespace metal;
// The cockpit as distance fields, in inches. X runs right along the panel, Y up, Z toward the pilot.
// The airspeed indicator is the origin.
struct Args { uint w, h, pass, y0; float left, top, scale, ex, ey, ez, yaw, cy; };
constant float3 CAM = float3(-4.9, 0.25, 32.2), FWD = float3(0.527, 0, -0.85), RGT = float3(0.85, 0, 0.527);
constant float FOCAL = 748, CX = 600, CY = 250;
float3 W(float px, float py, float d) { return CAM + d * (FWD + RGT * (px - CX) / FOCAL + float3(0, (CY - py) / FOCAL, 0)); }

float h1(float3 p) { p = fract(p * float3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float noise(float3 p) { float3 i = floor(p), f = fract(p); f = f * f * (3 - 2 * f);
  return mix(mix(mix(h1(i), h1(i + float3(1,0,0)), f.x), mix(h1(i + float3(0,1,0)), h1(i + float3(1,1,0)), f.x), f.y),
             mix(mix(h1(i + float3(0,0,1)), h1(i + float3(1,0,1)), f.x), mix(h1(i + float3(0,1,1)), h1(i + float3(1,1,1)), f.x), f.y), f.z); }
struct Rng { uint s; float next() { s = s * 747796405u + 2891336453u; uint r = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; r = (r >> 22u) ^ r; return float(r) / 4294967296.0; } };

float box(float3 p, float3 b, float r) { float3 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r; }
float cap(float3 p, float3 a, float3 b, float r) { float3 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)) - r; }
float cone(float3 p, float3 a, float3 b, float ra, float rb) { float3 d = b - a; float t = clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0); return length(p - a - d * t) - mix(ra, rb, t); }
float cylz(float3 p, float r, float h, float e) { float2 d = float2(length(p.xy) - r, abs(p.z) - h) + e; return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)) - e; }
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
void put(thread float2 &r, float d, float m) { if (d < r.x) r = float2(d, m); }

// Materials
constant float DECAL = 1, BLACK = 2, TAN = 3, CHROME = 4, TABLET = 5, RED = 6, DARK = 7, BOOK = 8, PAPER = 9, PAD = 10, CREAM = 12, LEATHER = 13, RUBBER = 14, TIP = 20;
constant float3 DIALS[16] = { float3(0,.25,1.5), float3(3.6,.25,1.5), float3(7.2,.25,1.5), float3(10.8,.2,1.5), float3(0,-3.6,1.5), float3(3.6,-3.6,1.5), float3(7.2,-3.6,1.5), float3(10.8,-3.5,1.5),
  float3(-3.0,-3.2,1.12), float3(-3.0,-6.1,1.12), float3(-5.6,-3.2,1.05), float3(-5.6,-6.1,1.05), float3(-2.9,-.45,.98), float3(6.2,-7.2,1.4), float3(10.6,-7.1,1.1), float3(-5.6,-.45,.9) };
constant float3 BOLTS[24] = { float3(-1.8,2.3,0), float3(1.8,-1.7,0), float3(5.4,-1.7,0), float3(9.0,-1.7,0), float3(-1.75,-1.7,0), float3(12.6,-1.7,0), float3(12.7,2.5,0), float3(5.4,2.5,0), float3(1.85,-5.5,0), float3(9.0,-5.4,0), float3(-1.75,-5.4,0), float3(12.7,-5.4,0),
  float3(20.4,3.1,0), float3(24.5,3.2,0), float3(28.6,2.6,0), float3(29.4,-1.5,0), float3(20.4,-5.6,0), float3(29.4,-6.2,0), float3(-4.4,-1.7,0), float3(-4.4,-4.7,0), float3(12.7,-9.2,0), float3(20.4,-9.4,0), float3(25,-9.6,0), float3(29.6,-9.6,0) };
constant float4 KNOBS[21] = { float4(13.95,1.35,.26,.55), float4(19.1,1.35,.26,.55), float4(13.98,-2.95,.3,.7), float4(19.12,-2.95,.36,.8), float4(19.2,.15,.2,.5), float4(19.2,-4.2,.24,.6), float4(19.2,-5.1,.24,.6),
  float4(14.1,-7.25,.3,.65), float4(16.3,-7.3,.22,.55), float4(19.05,-7.25,.34,.75), float4(18.95,-8.9,.34,.75), float4(22.0,-1.98,.2,.5), float4(24.3,-1.98,.26,.65), float4(27.1,-1.98,.26,.65),
  float4(-1.25,-.95,.24,.55), float4(5.9,-1.0,.24,.55), float4(9.55,-1.0,.24,.55), float4(9.55,-4.75,.24,.55), float4(12.4,-11.6,.42,.8), float4(12.4,-13.5,.42,.8), float4(2.35,-4.85,.22,.5) };

float2 panel(float3 p) {
  float2 r = float2(1e9, 0);
  float slab = box(p - float3(13, -3.1, -.5), float3(19.6, 7.5, .5), .05);
  slab = max(slab, max(dot(p.xy - float2(-6.4, 2.9), float2(-.589, .808)), dot(p.xy - float2(24.5, 3.8), float2(.28, .96)))); // stays under the glareshield
  slab = max(slab, dot(p.xy - float2(28.4, 2.7), float2(.637, .771)));
  float ring = 1e9, face = 1e9;
  for (int i = 0; i < 16; i++) {
    float3 q = p - float3(DIALS[i].xy, 0); float l = length(q.xy), R = DIALS[i].z;
    slab = max(slab, -(max(l - R, -.45 - q.z)));
    ring = min(ring, length(max(float2(abs(l - R - .1) - .09, abs(q.z - .08) - .1), 0.0)) - .06);
    face = min(face, max(l - R - .05, abs(q.z + .3) - .05));
  }
  put(r, slab, DECAL); put(r, face, DECAL); put(r, ring, BLACK);
  for (int i = 0; i < 24; i++) { float3 q = p - BOLTS[i]; put(r, max(length(q + float3(0, 0, .16)) - .25, -box(q - float3(0, 0, .08), float3(.14, .03, .06), 0)), CHROME + .5); }
  // Radio stack
  float s = box(p - float3(16.55, 1.42, .15), float3(3.2, .72, .4), .06);
  s = min(s, box(p - float3(16.55, -1.45, .15), float3(3.2, 2.05, .4), .06));
  s = min(s, box(p - float3(16.55, -4.68, .15), float3(3.2, 1.08, .4), .06));
  s = min(s, box(p - float3(16.55, -6.88, .15), float3(3.2, 1.02, .4), .06));
  s = min(s, box(p - float3(16.55, -8.9, .15), float3(3.2, .92, .4), .06));
  s = min(s, box(p - float3(24.5, -1.35, .15), float3(3.7, 1.2, .4), .06));
  s = min(s, box(p - float3(24.5, -3.6, .0), float3(3.7, .98, .14), .04));
  // Black plates
  s = min(s, box(p - float3(1.8, 2.66, .0), float3(2.55, .4, .12), .03)); s = min(s, box(p - float3(7.2, 2.62, .0), float3(1.7, .36, .14), .03)); s = min(s, box(p - float3(10.8, 2.5, .0), float3(1.2, .36, .14), .03));
  s = min(s, box(p - float3(.7, -8.95, .0), float3(6.6, .98, .14), .04));
  // Switch panel
  s = min(s, box(p - float3(3.6, -12.75, -.2), float3(10.3, 2.35, .45), .08)); s = min(s, box(p - float3(22.6, -11.9, -.2), float3(9.0, 1.5, .4), .08));
  put(r, s, DECAL);
  for (int i = 0; i < 21; i++) { float4 k = KNOBS[i]; float3 q = p - float3(k.xy, .5 + k.w * .5); float a = atan2(q.y, q.x); put(r, cylz(q, k.z + .012 * cos(a * 22), k.w * .5, .05) * .8, BLACK); put(r, cylz(q - float3(0, 0, -.2), k.z * 1.3, k.w * .22, .03), BLACK); }
  // Small keys on the radios
  { float3 q = p - float3(18.75, -.55, .58); q.y -= clamp(round(q.y / .42), -3.0, 1.0) * .42; put(r, box(q, float3(.2, .11, .09), .03), RUBBER); }
  { float3 q = p - float3(16.6, -3.2, .58); q.x -= clamp(round(q.x / .62), -2.0, 2.0) * .62; put(r, box(q, float3(.22, .1, .09), .03), RUBBER); }
  { float3 q = p - float3(16.3, -9.5, .58); q.x -= clamp(round(q.x / .62), -3.0, 2.0) * .62; put(r, box(q, float3(.2, .1, .09), .03), CREAM); }
  { float3 q = p - float3(16.5, 1.02, .58); q.x -= clamp(round(q.x / .56), -3.0, 3.0) * .56; put(r, box(q, float3(.19, .1, .09), .03), RUBBER); }
  // Breakers
  { float3 q = p - float3(-.6, -8.75, .2); q.x -= clamp(round(q.x / 1.35), -3.0, 2.0) * 1.35; put(r, cylz(q, .3, .16, .05), CHROME + .5); put(r, cylz(q, .2, .3, .05), CREAM); }
  put(r, cylz(p - float3(3.9, -8.75, .3), .36, .3, .08), RED);
  // Master and avionics rockers
  for (int i = 0; i < 2; i++) {
    float3 q = p - float3(i ? .35 : -2.0, -12.5, .3); put(r, max(box(q, float3(.86, 1.16, .22), .08), -box(q, float3(.7, 1.0, .5), .02)), BLACK);
    float2 e = q.xy; float tilt = .13 * e.y; q.z += -.08 + tilt - .03 * e.y * e.y;
    if (i == 0) q.x = abs(q.x) - .345;
    put(r, box(q, float3(i ? .66 : .32, .95, .3), .06) * .9, i ? CREAM : RED);
  }
  // Colored toggles
  { float3 q = p - float3(2.3, -12.5, .25); float n = clamp(round(q.x / 1.02), 0.0, 6.0); q.x -= n * 1.02;
    put(r, cylz(q, .26, .1, .03), CHROME); put(r, cone(q, float3(0), float3(0, -.12, .7), .09, .13), CHROME); put(r, cap(q, float3(0, -.1, .62), float3(0, -.2, 1.05), .19), TIP + n); }
  // Magneto key
  { float3 q = p - float3(-4.7, -12.7, .3); put(r, cylz(q, .72, .14, .05), CHROME); put(r, cylz(q - float3(0, 0, .2), .42, .14, .04), CHROME); put(r, box(q - float3(0, 0, .55), float3(.09, .5, .42), .05), CHROME); }
  return r;
}

float2 seg2(float2 p, float2 a, float2 b) { float2 d = b - a; float t = clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0); return float2(length(p - a - d * t), t); }
constant float2 BROW[12] = { float2(-9.4,-5), float2(-8.9,-1), float2(-7.6,2), float2(-5.2,3.75), float2(-1.5,4.35), float2(8,4.55), float2(18,4.4), float2(24.5,3.95), float2(28.6,2.75), float2(31.2,.6), float2(32.2,-2), float2(32.3,-4.6) };

float yoke(float3 p) {
  p.x = abs(p.x);
  float d = cap(p, float3(4.25, 3.3, .35), float3(4.7, 1.9, .25), .66);
  d = min(d, cap(p, float3(4.7, 1.9, .25), float3(4.95, .2, .1), .66));
  d = min(d, cap(p, float3(4.95, .2, .1), float3(4.72, -1.9, 0), .66));
  d = smin(d, cone(p, float3(4.72, -1.9, 0), float3(1.0, -2.3, .1), .62, .95), .5);
  float3 q = p - float3(0, -1.1, .15); float w = mix(1.75, 1.2, smoothstep(-1.6, 1.8, q.y));
  d = smin(d, box(q, float3(w, 1.75, .72), .4), .7);
  return d * .92;
}
// Tablet frame of reference
constant float TA = 0.19;
float3 tabletSpace(float3 p) {
  float3 c = W(463, 414, 23.4), n = normalize(float3(-.30, .20, 1)), u = normalize(cross(float3(0, 1, 0), n)), v = cross(n, u);
  float3 q = p - c; float3 l = float3(dot(q, u), dot(q, v), dot(q, n)); float s = sin(TA), k = cos(TA);
  return float3(l.x * k - l.y * s, l.x * s + l.y * k, l.z);
}
float3 pocketSpace(float3 p) {
  float3 c = W(862, 668, 36), n = normalize(float3(-.80, .16, .72)), u = normalize(cross(float3(0, 1, 0), n)), v = cross(n, u);
  float3 q = p - c; return float3(dot(q, u), dot(q, v), dot(q, n));
}

float2 scene(float3 p) {
  float2 r = float2(1e9, 0);
  // Panel, only in detail when close to it
  if (p.z < 1.9 && p.y < 5.5 && p.y > -16.5) { float2 k = panel(p); put(r, k.x, k.y); }
  else put(r, max(box(p - float3(13, -5.2, 0), float3(20.6, 10.3, 1.6), 0), .05), DECAL);
  // Padded glareshield: a deck with a rolled front edge
  float d2 = 1e9; for (int i = 0; i < 11; i++) d2 = min(d2, seg2(p.xy, BROW[i], BROW[i + 1]).x);
  float deck = length(max(float2(d2 - .32, abs(p.z + 3.2) - 7.0), 0.0)) - .15, roll = length(float2(d2, (p.z - 3.6))) - .82;
  put(r, smin(deck, roll, .5), PAD);
  put(r, box(p - float3(12.2, 6.35, 1.0), float3(1.5, .95, 1.1), .3), BLACK); // compass
  put(r, box(p - float3(12.2, 6.35, 2.05), float3(1.1, .5, .1), .05), TABLET + .5);
  // Yokes and their shafts
  for (int i = 0; i < 2; i++) {
    float3 c = i ? float3(23.4, -6.1, 5.6) : float3(4.5, -7.1, 6.6), q = p - c;
    float b = length(q) - 8.2;
    if (b > 1.0) put(r, b, BLACK + .25);
    else { put(r, yoke(q), BLACK + .25); if (i) put(r, cylz(q - float3(0, -1.9, .82), .72, .12, .06), CHROME + .25); }
    put(r, cylz(p - float3(c.xy + float2(0, -.6), 2.6), .55, 2.8, .05), CHROME + .5);
    put(r, cylz(p - float3(c.xy + float2(0, -.6), .5), 1.05, .4, .1), BLACK);
  }
  // Tablet on its mount
  { float3 q = tabletSpace(p); put(r, box(q, float3(3.12, 4.05, .16), .15), q.z > .08 ? TABLET : BLACK);
    put(r, box(q - float3(-.3, 4.15, 0), float3(.75, .18, .34), .08), BLACK); put(r, box(q - float3(-2.3, -4.12, .05), float3(.6, .16, .36), .08), BLACK); put(r, box(q - float3(2.3, -4.12, .05), float3(.6, .16, .36), .08), BLACK);
    put(r, cap(p, W(463, 414, 23.9), float3(4.6, -8, 5.8), .5), BLACK); }
  // Throttle, mixture, alternate air
  { float3 a = float3(16.0, -11.9, 0), b = float3(20.0, -11.6, 0);
    put(r, cap(p, a, a + float3(0, .1, 3.6), .22), CHROME); float3 q = p - a - float3(0, .1, 4.1); put(r, cylz(q, .95, .5, .28), BLACK + .25);
    put(r, cap(p, b, b + float3(0, .1, 3.4), .2), CHROME); q = p - b - float3(0, .1, 3.9); float w = atan2(q.y, q.x); put(r, cylz(q, .92 + .05 * cos(w * 10), .42, .16) * .85, RED);
    put(r, cap(p, float3(13.4, -14.2, .2), float3(13.4, -14.2, 1.2), .33), RED); put(r, cylz(p - float3(18, -13.9, .4), .5, .5, .1), CHROME + .5); }
  // Under the panel
  put(r, cap(p, float3(-6.4, -15.15, .05), float3(13.6, -15.15, .05), .28), BLACK);
  put(r, max(max(max(p.z + 9.0, p.y), abs(p.x - 13) - 18), -16.0 - p.z), DARK);
  put(r, max(max(p.y + 31.0, abs(p.x - 11.2) - 25), -16.0 - p.z), DARK);
  put(r, cone(p, float3(12.8, -9.6, -12), float3(12.8, -10.4, -56), 11.8, 9.8), CREAM + .5); // engine cowling, out past the windshield
  { float3 q = p - float3(14.2, -23, 1.0); put(r, box(q, float3(3.4, 8.2, 2.2), .3), BLACK + .75);
    put(r, max(length((q - float3(-1.7, 3.6, 1.2)).yz) - 1.9, abs(q.x + 1.7) - .3), RUBBER);          // trim wheel
    put(r, box(q - float3(-1.7, 3.6, 2.2), float3(.55, 2.2, .06), .05), CHROME + .75);
    float3 m = q - float3(1.5, 3.7, 3.0); put(r, box(m, float3(.85, 2.0, .5), .35), BLACK + .25); put(r, box(m - float3(0, .8, .5), float3(.5, .75, .06), .05), CHROME + .5);
    put(r, cylz(q - float3(.4, -4.6, 2.3), 1.2, .15, .1), RED); }
  // Coiled microphone lead
  { float3 a = W(498, 560, 28), b = W(520, 640, 27.4), c = W(600, 712, 27.6), e = W(650, 640, 30), f = W(628, 545, 33);
    float bound = min(min(cap(p, a, b, .6), cap(p, b, c, .6)), min(cap(p, c, e, .6), cap(p, e, f, .6)));
    if (bound > .5) put(r, bound, RUBBER);
    else { float3 k[5] = { a, b, c, e, f }; float run = 0; for (int i = 0; i < 4; i++) { float3 d = k[i + 1] - k[i]; float L = length(d); d /= L; float t = clamp(dot(p - k[i], d), 0.0, L);
        float3 q = p - k[i] - d * t, u = normalize(cross(d, float3(.3, .2, 1))), v = cross(d, u); float ang = (run + t) * 13.0; float3 s = (u * cos(ang) + v * sin(ang)) * .34; put(r, (length(q - s) - .13) * .45, RUBBER); run += L; } } }
  put(r, box(p - float3(3.0, -24.5, -5.5), float3(1.9, 2.6, .4), .25), BLACK + .75); put(r, box(p - float3(8.4, -24.5, -5.5), float3(1.9, 2.6, .4), .25), BLACK + .75);
  // Right-hand cabin wall, window sill and posts
  { float bulge = .5 * sin(clamp((p.z + 3) / 22, 0.0, 1.0) * 3.14);
    float wall = box(p - float3(36.4 + bulge, -19.6, 12), float3(3, 15.6, 24), .9);
    wall = smin(wall, box(p - float3(33.6, -12.2, 14), float3(.7, .5, 13), .4), .8);
    put(r, wall * .85, TAN);
    float3 m = float3(22.4 - p.x, p.y, p.z); // the pilot's own door, on the left
    float door = box(m - float3(36.4 + bulge, -19.6, 12), float3(3, 15.6, 24), .9);
    put(r, smin(door, box(m - float3(33.6, -12.2, 14), float3(.7, .5, 13), .4), .8) * .85, TAN);
    float3 a = W(1034, 336, 37), b = W(1086, 0, 34), c = W(1150, -420, 31);
    float post = min(cone(p, a, b, 2.0, 1.75), cone(p, b, c, 1.75, 1.7)); put(r, smin(post, wall + .25, 2.2) * .85, TAN);
    float3 v = p - W(1086, 240, 32.6); float3 n = normalize(float3(-.8, .05, .6)); float h = dot(v, n), l = length(v - n * h);
    put(r, length(max(float2(abs(l - .85) - .16, abs(h) - .35), 0.0)) - .12, BLACK); put(r, max(l - .8, abs(h) - .1), RUBBER);
    // Door edge: seal, bright frame and the door beyond
    float3 e0 = W(1006, 900, 30), e1 = W(1052, 640, 29.5), e2 = W(1118, 380, 28.5), e3 = W(1172, 120, 27.5), e4 = W(1235, -420, 26);
    float s = min(min(cap(p, e0, e1, .5), cap(p, e1, e2, .5)), min(cap(p, e2, e3, .5), cap(p, e3, e4, .5))); put(r, s, TAN + .5);
    float3 o = float3(.55, 0, .75); float g = min(min(cap(p, e0 + o, e1 + o, .3), cap(p, e1 + o, e2 + o, .3)), min(cap(p, e2 + o, e3 + o, .3), cap(p, e3 + o, e4 + o, .3))); put(r, g, BLACK);
    put(r, box(p - float3(33.4, -9.2, 19.5), float3(1.6, 1.3, 4.6), .7), TAN); }
  // Map pocket, logbook and resume
  { float3 q = pocketSpace(p); float b = length(q) - 9.5;
    if (b > 1.0) put(r, b, LEATHER);
    else { float sag = .25 * cos(q.x * .7); put(r, box(q - float3(0, -1.6, sag * .5), float3(4.35, 3.1, .95), .45) * .9, LEATHER);
      put(r, cap(q, float3(-4.0, 1.42, .95), float3(4.0, 1.42, .95), .2), LEATHER);
      float3 k = q - float3(-.75, 1.55, .12); put(r, box(k, float3(3.05, 3.0, .42), .12), abs(k.z) > .3 ? BOOK : PAPER + .5);
      float3 s = q - float3(1.55, 2.2, -.55); float an = -.10; s.xy = float2(s.x * cos(an) - s.y * sin(an), s.x * sin(an) + s.y * cos(an)); put(r, box(s, float3(2.7, 3.9, .05), .02), PAPER); } }
  // Door post beside the camera, with its air vent
  { float3 a = W(-8, -420, 18), b = W(22, -60, 18), c = W(66, 210, 18), d = W(70, 470, 18), e = W(118, 960, 18);
    float post = min(min(cone(p, a, b, 2.0, 2.0), cone(p, b, c, 2.0, 1.9)), min(cone(p, c, d, 1.9, 1.7), cone(p, d, e, 1.7, 1.9)));
    post = min(post, cone(p, a, a + (a - b) * 3.0, 2.0, 2.2)); // on up to the roof
    float3 v0 = W(160, 206, 17.4), n = normalize(float3(.10, 0, 1)); post = smin(post, cone(p, W(110, 206, 18.4), v0 - n * .4, 1.5, 1.3), 1.4); put(r, post, TAN);
    float3 v = p - v0; float h = dot(v, n), l = length(v - n * h);
    put(r, length(max(float2(abs(l - 1.0) - .16, abs(h - .75) - .45), 0.0)) - .12, BLACK); put(r, length(max(float2(l - .55, abs(h - .75) - .25), 0.0)) - .1, BLACK); put(r, max(l - 1.0, abs(h - .5) - .1), RUBBER);
    float3 f0 = W(-70, -420, 16.5), f1 = W(-38, 100, 16.5), f2 = W(-6, 520, 16.5), f3 = W(30, 960, 16.5); put(r, min(min(cap(p, f0, f1, 1.05), cap(p, f1, f2, 1.05)), cap(p, f2, f3, 1.05)), TAN + .25); put(r, cap(p, f0, f0 + (a - b) * 3.0, 1.05), TAN + .25);
    float3 g = float3(-2.6, 0, .4); put(r, min(min(cap(p, f0 + g, f1 + g, 1.9), cap(p, f1 + g, f2 + g, 1.9)), cap(p, f2 + g, f3 + g, 1.9)), TAN); put(r, cap(p, f0 + g, f0 + g + (a - b) * 3.0, 1.9), TAN); }
  return r;
}

float3 normalAt(float3 p, float e) { float2 k = float2(1, -1); return normalize(k.xyy * scene(p + k.xyy * e).x + k.yyx * scene(p + k.yyx * e).x + k.yxy * scene(p + k.yxy * e).x + k.xxx * scene(p + k.xxx * e).x); }
float2 march(float3 o, float3 d, float far, thread float3 &p) {
  float t = .02;
  for (int i = 0; i < 190; i++) { p = o + d * t; float2 s = scene(p); if (s.x < .0012 + t * .00012) return float2(t, s.y); t += s.x; if (t > far) break; }
  return float2(-1, 0);
}
// Light arriving from the windows and the open door
float3 around(float3 d) {
  float front = smoothstep(.05, .5, -d.z), left = smoothstep(.15, .7, -d.x), right = smoothstep(.4, .8, d.x), high = smoothstep(-.12, .02, d.y) * (1 - smoothstep(.62, .84, d.y));
  float3 sky = mix(float3(1.0, 1.0, 1.02), float3(.82, .92, 1.10), smoothstep(0.0, .6, d.y));
  float3 c = float3(.10, .095, .09) + sky * high * (front * 1.7 + right * .9) + sky * left * smoothstep(-.45, 0.0, d.y) * (1 - smoothstep(.7, .9, d.y)) * 2.0;
  c += float3(.34, .31, .28) * smoothstep(.2, .8, d.z) * (1 - smoothstep(.6, .9, abs(d.y)));
  return c + float3(.16, .14, .12) * smoothstep(.1, -.4, d.y) * (front + left) * .6;
}
float3 cosine(float3 n, thread Rng &g) { float a = 6.2831853 * g.next(), z = 1 - 2 * g.next(), r = sqrt(max(0.0, 1 - z * z)); return normalize(n + float3(r * cos(a), r * sin(a), z) * .999); }

struct Surf { float3 albedo; float rough, spec; float metal; };
constexpr sampler smp(filter::linear, mip_filter::linear, address::clamp_to_edge);

kernel void render(texture2d<float, access::read_write> day [[texture(0)]], texture2d<float, access::read_write> lamp [[texture(1)]], texture2d<float, access::read_write> mask [[texture(2)]], texture2d<float, access::read_write> depth [[texture(6)]],
                   texture2d<float> decal [[texture(3)]], texture2d<float> book [[texture(4)]], texture2d<float> paper [[texture(5)]], constant Args &a [[buffer(0)]], uint2 id [[thread_position_in_grid]]) {
  uint2 px = uint2(id.x, id.y + a.y0); if (px.x >= a.w || px.y >= a.h) return;
  Rng g; g.s = (px.x * 1973u + px.y * 9277u + a.pass * 26699u) | 1u; g.next(); g.next();
  float3 sumDay = 0, sumLamp = 0; float3 cover = 0;
  float2 q = float2(px) + float2(g.next(), g.next()); float2 v = float2(a.left, a.top) + q / a.scale;
  float3 ahead = float3(sin(a.yaw), 0, -cos(a.yaw)), side = float3(cos(a.yaw), 0, sin(a.yaw));
  float3 o = float3(a.ex, a.ey, a.ez), d = normalize(ahead * FOCAL + side * (v.x - CX) + float3(0, a.cy - v.y, 0)), thr = 1;
  for (int b = 0; b < 5; b++) {
    float3 p; float2 h = march(o, d, 140, p);
    if (h.x < 0) { if (b) sumDay += thr * min(around(d), 4.0); break; }
    float id_ = floor(h.y), var = h.y - id_;
    float3 n = normalAt(p, .003);
    Surf s; s.albedo = .03; s.rough = .5; s.spec = .04; s.metal = 0;
    float grime = noise(p * 1.7) * .6 + noise(p * 6.0) * .4;
    if (id_ == DECAL) {
      float2 uv = float2((p.x + 7) / 41, (5.5 - p.y) / 22.5); float4 t = decal.sample(smp, uv, level(b ? 2.0 : 0.0));
      bool front = n.z > .6;
      s.albedo = front ? t.rgb : (p.z > .02 || p.y < -10.3 ? float3(.022) : float3(.10, .097, .08)); s.rough = .46; s.spec = .035;
      if (p.z < -.1 && front) { s.rough = .04; s.spec = .04; } else { s.albedo *= .82 + .3 * grime; n = normalize(n + (float3(noise(p * 60), noise(p * 60 + 9), 0) - float3(.5, .5, 0)) * .05); }
      if (t.a < .5 && front) { s.rough = .06; s.spec = .05; }
      if (b == 0 && front) cover.y = 1;
    } else if (id_ == BLACK) { s.albedo = .018 + .008 * grime; s.rough = var == .25 ? .24 : var == .75 ? .5 : .36; s.spec = .05; if (var == .75) s.albedo = .026; else n = normalize(n + (float3(noise(p * 34), noise(p * 34 + 5), noise(p * 34 + 11)) - .5) * .035); }
    else if (id_ == TAN) { s.albedo = var == .5 ? float3(.18, .145, .10) : var == .25 ? float3(.26, .205, .135) : float3(.125, .095, .061); s.albedo *= .86 + .24 * grime; s.rough = var ? .34 : .55; s.spec = .04;
      if (!var) n = normalize(n + (float3(noise(p * 17), noise(p * 17 + 4), noise(p * 17 + 8)) - .5) * .12 + (float3(noise(p * 43), noise(p * 43 + 4), noise(p * 43 + 8)) - .5) * .10); }
    else if (id_ == CHROME) { s.metal = 1; s.albedo = var == .5 ? float3(.42, .41, .385) : var == .75 ? float3(.12) : float3(.72, .71, .69); s.rough = var == .5 ? .38 : .16; }
    else if (id_ == TABLET) { s.albedo = .006; s.rough = .035; s.spec = .045; if (b == 0 && var == 0) { float3 k = tabletSpace(p); if (abs(k.x) < 2.82 && abs(k.y) < 3.62) cover.z = 1; } }
    else if (id_ == RED) { s.albedo = float3(.50, .028, .02); s.rough = .22; s.spec = .05; }
    else if (id_ == DARK) { s.albedo = float3(.022, .020, .018) * (.6 + .8 * noise(p * 5)); s.rough = .9; s.spec = 0; }
    else if (id_ == BOOK) { float3 k = pocketSpace(p) - float3(-.75, 1.55, 0); s.albedo = book.sample(smp, float2(k.x / 6.1 + .5, .5 - k.y / 6.0)).rgb; s.rough = .42; n = normalize(n + (float3(noise(p * 26), noise(p * 26 + 4), noise(p * 26 + 8)) - .5) * .16); }
    else if (id_ == PAPER) { s.albedo = float3(.68, .66, .61); if (var == 0) { float3 k = pocketSpace(p) - float3(1.55, 2.2, 0); float an = -.10; k.xy = float2(k.x * cos(an) - k.y * sin(an), k.x * sin(an) + k.y * cos(an)); s.albedo = paper.sample(smp, float2(k.x / 5.4 + .5, .5 - k.y / 7.8)).rgb; } else s.albedo *= .7 + .4 * step(.5, fract(pocketSpace(p).z * 9)); s.rough = .8; s.spec = .02; }
    else if (id_ == PAD) { bool top = p.z < 3.0 && n.y > .5; s.albedo = float3(.022, .022, .023); s.rough = top ? 1.0 : .42; s.spec = top ? .008 : .045; // matte on top, against glare
      n = normalize(n + (float3(noise(p * 14), noise(p * 14 + 4), noise(p * 14 + 8)) - .5) * .20 + (float3(noise(p * 38), noise(p * 38 + 4), noise(p * 38 + 8)) - .5) * .20); }
    else if (id_ == CREAM) { s.albedo = var ? float3(.30, .295, .285) : float3(.62, .59, .51); s.rough = .3; }
    else if (id_ == LEATHER) { float3 k = pocketSpace(p); float st = step(.55, fract(k.x * 3.2)) * (1 - smoothstep(.02, .05, abs(k.y - 1.02))); s.albedo = mix(float3(.026, .024, .023), float3(.25, .22, .17), st * step(.6, k.z)); s.rough = .4; s.spec = .05; n = normalize(n + (float3(noise(p * 12), noise(p * 12 + 4), noise(p * 12 + 8)) - .5) * .3 + (float3(noise(p * 30), noise(p * 30 + 4), noise(p * 30 + 8)) - .5) * .25); }
    else if (id_ == RUBBER) { s.albedo = .035; s.rough = .5; }
    else if (id_ >= TIP) { int i = int(id_ - TIP); float3 C[7] = { float3(.50, .03, .03), float3(.02, .25, .14), float3(.62, .60, .54), float3(.62, .60, .54), float3(.03, .10, .42), float3(.02, .27, .17), float3(.72, .46, .02) }; s.albedo = C[clamp(i, 0, 6)]; s.rough = .18; s.spec = .05; }
    if (b == 0) { cover.x = 1; if (a.pass == 0) depth.write(float4(dot(p - o, ahead), 0, 0, 1), px); }
    if (dot(n, d) > 0) n = normalize(n - d * dot(n, d) * 1.02);
    float3 at = p + n * .012;
    // Soft sun over the shoulder, and the lamps under the glareshield
    float3 dif = s.albedo * (1 - s.metal);
    if (s.metal < .5) {
      float3 sun = normalize(float3(-.50, .50, .70) + (float3(g.next(), g.next(), g.next()) - .5) * .34); float c = dot(n, sun);
      if (c > 0) { float3 z; if (march(at, sun, 60, z).x < 0) sumDay += thr * dif * c * float3(1.0, .93, .82) * 1.15; }
      float3 L = float3(mix(-3.0, 30.0, g.next()), 3.1, 2.7) - at; float r2 = dot(L, L), len = sqrt(r2); L /= len; c = dot(n, L);
      if (c > 0) { float3 z; float t = march(at, L, len - .3, z).x; if (t < 0 || t > len - .9) sumLamp += thr * dif * c * 46.0 / (r2 + 14.0); }
    }
    // Next bounce: shine or matte
    float f = s.spec + (1 - s.spec) * pow(1 - max(dot(n, -d), 0.0), 5.0) * (1 - s.rough * .85);
    float pick = s.metal > .5 ? 1 : clamp(f * 1.5 + .08, 0.0, .9);
    if (g.next() < pick) {
      float3 m = normalize(n + (cosine(n, g) - n * .6) * s.rough * s.rough * .9); float3 rd = reflect(d, m); if (dot(rd, n) < 0) rd = normalize(rd - 2 * dot(rd, n) * n);
      thr *= s.metal > .5 ? s.albedo : float3(f / pick); d = rd;
    } else { thr *= dif * (1 - f) / (1 - pick); d = cosine(n, g); }
    o = at; if (max(thr.x, max(thr.y, thr.z)) < .004) break;
  }
  sumDay = min(sumDay, 6.0);
  day.write(day.read(px) + float4(sumDay, 1), px); lamp.write(lamp.read(px) + float4(min(sumLamp, 6.0), 1), px); mask.write(mask.read(px) + float4(cover, 1), px);
}
