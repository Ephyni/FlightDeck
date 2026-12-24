// The cockpit's geometry, its lit screens, and where each button sits.
//
// img/panel-*.{jpg,png} are renders of the 3D model in tools/cockpit.metal. These are
// the same camera and measurements (inches, from the airspeed indicator), so anything
// drawn here lands in the right place and perspective.
import { PILOT } from './content.js';

const CAM = [-4.9, 0.25, 32.2], FWD = [0.527, 0, -0.85], RGT = [0.85, 0, 0.527], FOCAL = 748, CX = 600, CY = 250;
const SEAT = { eye: [4.2, 13, 35], cy: 45 }; // the second render, straight ahead from the pilot's seat

/** The camera on its way from beside the door (0) into the pilot's seat (1). */
export function cameraAt(seat) {
  if (!seat) return { eye: CAM, ahead: FWD, side: RGT, yaw: Math.asin(FWD[0]), cy: CY };
  const yaw = Math.asin(FWD[0]) * (1 - seat), s = Math.sin(yaw), c = Math.cos(yaw);
  return { eye: CAM.map((v, i) => v + (SEAT.eye[i] - v) * seat), ahead: [s, 0, -c], side: [c, 0, s], yaw, cy: CY + (SEAT.cy - CY) * seat };
}
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => a.map((v) => v / Math.hypot(...a));
const ray = (x, y) => add(add(FWD, RGT, (x - CX) / FOCAL), [0, 1, 0], (CY - y) / FOCAL);
const at = (x, y, d) => add(CAM, ray(x, y), d);

// From picture units to the photo units the rest of the flight uses
export const FIT = { x: 16, y: 367, k: 1.4 };
export const toView = ([x, y]) => [x * FIT.k + FIT.x, y * FIT.k + FIT.y];
const project = (p, { eye, ahead, side, cy }) => {
  const q = add(p, eye, -1), d = dot(q, ahead) / dot(ahead, ahead);
  return toView([CX + (FOCAL * dot(q, side)) / dot(side, side) / d, cy - (FOCAL * q[1]) / d]);
};

/** A flat surface in the cockpit: its middle, and its right and up directions. */
function surface(c, n, tilt = 0) {
  const u0 = norm(cross([0, 1, 0], n)), v0 = cross(n, u0), s = Math.sin(tilt), k = Math.cos(tilt);
  return { c, n, u: add(u0.map((v) => v * k), v0, -s), v: add(u0.map((v) => v * s), v0, k) };
}
const TILT = 0.19;
export const TABLET = (() => { const n = norm([-0.30, 0.20, 1]); return surface(add(at(463, 414, 23.4), n, 0.16), n, TILT); })();
const POCKET = surface(at(862, 668, 36), norm([-0.80, 0.16, 0.72]));
const RADIO = { c: [0, 0, 0.55], u: [1, 0, 0], v: [0, 1, 0] };

/** Where a point on screen falls on the tablet, in inches from its middle. */
export function onTablet(x, y) {
  const d = ray((x - FIT.x) / FIT.k, (y - FIT.y) / FIT.k), t = dot(add(TABLET.c, CAM, -1), TABLET.n) / dot(d, TABLET.n);
  const q = add(add(CAM, d, t), TABLET.c, -1);
  return [dot(q, TABLET.u), dot(q, TABLET.v)];
}

export const SCREEN = { w: 5.64, h: 7.24 };           // the tablet's display, in inches
export const GPS = { w: 420, h: 539, top: 66, row: 114 }; // and in drawing units
const inch = GPS.w / SCREEN.w;
const row = (i) => [TABLET, -SCREEN.w / 2 + 0.1, SCREEN.h / 2 - (GPS.top + i * GPS.row) / inch, SCREEN.w - 0.2, (GPS.row - 6) / inch];

// Each button: the surface it lies on, then left, top, width and height in inches
const SPOTS = {
  '[data-switch="master"]': [RADIO, -3.1, -10.8, 2.2, 3.4],
  '[data-switch="avionics"]': [RADIO, -0.75, -10.8, 2.2, 3.4],
  '#hud-destinations button:nth-child(1)': row(0), '#hud-destinations button:nth-child(2)': row(1),
  '#hud-destinations button:nth-child(3)': row(2), '#hud-destinations button:nth-child(4)': row(3),
  '.toggle-sound': [RADIO, 13.3, 2.25, 6.5, 1.6],
  '.open-quick': [RADIO, 13.3, 0.6, 6.5, 4.15],
  '#calm': [RADIO, 13.3, -7.95, 6.5, 1.95],
  '[data-contact="email"]': [RADIO, 20.7, -0.1, 7.7, 2.6],
  '[data-contact="resume"]': [POCKET, -1.1, 6.3, 5.6, 4.8],
  '#open-log': [POCKET, -3.85, 4.65, 6.1, 3.3],
};

/** Lays each of the page's buttons over the control it works, in perspective. */
export function placeButtons(hud, camera = cameraAt(0)) {
  for (const [name, [s, left, top, w, h]] of Object.entries(SPOTS)) {
    const b = hud.querySelector(name);
    if (!b) continue;
    const corner = (x, y) => project(add(add(s.c, s.u, x), s.v, y), camera);
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = [corner(left, top), corner(left + w, top), corner(left + w, top - h), corner(left, top - h)];
    const W = Math.round(Math.hypot(x1 - x0, y1 - y0)), H = Math.round(Math.hypot(x3 - x0, y3 - y0));
    const ax = x1 - x2, ay = y1 - y2, bx = x3 - x2, by = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, den = ax * by - bx * ay;
    const g = (sx * by - bx * sy) / den, k = (ax * sy - sx * ay) / den;
    const m = [(x1 - x0 + g * x1) / W, (y1 - y0 + g * y1) / W, 0, g / W, (x3 - x0 + k * x3) / H, (y3 - y0 + k * y3) / H, 0, k / H, 0, 0, 1, 0, x0, y0, 0, 1];
    b.style.setProperty('--w', `${W}px`); b.style.setProperty('--h', `${H}px`);
    b.style.setProperty('--at', `matrix3d(${m.map((v) => +v.toFixed(8)).join()})`);
  }
}

// The lit screens in the radio stack, drawn in inches
export const STACK = { x: 13.3, y: 2.25, w: 15.1, h: 12.2 };
export function createDisplays() {
  const S = 84, canvas = document.createElement('canvas'), g = canvas.getContext('2d');
  canvas.width = STACK.w * S; canvas.height = STACK.h * S;
  let last = '';
  const sans = (size, weight = 700) => `${weight} ${size * S}px "IBM Plex Sans", system-ui, sans-serif`;
  const mono = (size) => `700 ${size * S}px "B612 Mono", ui-monospace, Menlo, monospace`;
  const box = (x, y, w, h, color) => { g.fillStyle = color; g.fillRect((x - STACK.x) * S, (STACK.y - y - h) * S, w * S, h * S); };
  const text = (s, x, y, font, color, width, align = 'center') => {
    g.font = font; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle';
    g.fillText(s, (x - STACK.x) * S, (STACK.y - y) * S + 2, width * S);
  };
  return {
    canvas,
    /** Returns true when the picture changed. */
    draw({ on, calm, sound, address }) {
      const key = [on, calm, sound, address].join();
      if (key === last) return false;
      last = key;
      g.fillStyle = '#000'; g.fillRect(0, 0, canvas.width, canvas.height);
      if (!on) return true;
      const amber = '#ffb02e';
      text(sound ? 'SOUND ON' : 'SOUND OFF', 16.52, 1.64, mono(0.62), sound ? '#6dffa0' : amber, 4.0);
      // Quick view, as a page of the big display
      box(14.1, -2.85, 4.2, 3.2, '#0a3570'); box(14.1, -0.95, 4.2, 1.3, '#1563b8');
      text('QUICK VIEW', 16.2, -0.08, sans(0.68), '#ffffff', 3.95); text(PILOT.name, 16.2, -0.66, sans(0.42, 600), '#e4f1ff', 3.9);
      for (let i = 0; i < 3; i++) { box(14.35, -1.52 - i * 0.55, 0.3, 0.3, '#ffbe3d'); box(14.85, -1.38 - i * 0.55, 3.1 - i * 0.5, 0.14, '#a9d4ff'); }
      text('122.80', 14.98, -4.3, mono(0.6), amber, 1.95); text('110.60', 17.5, -4.3, mono(0.6), amber, 1.95); text('COM', 15.05, -5.1, sans(0.4, 600), '#e8912a', 2); text('NAV', 17.45, -5.1, sans(0.4, 600), '#e8912a', 2);
      text('1200  ALT', 16.35, -6.4, mono(0.62), amber, 4.4);
      box(13.75, -9.2, 4.65, 0.98, calm ? '#0b5a2a' : '#1c1208'); text('LESS MOTION', 16.07, -8.71, sans(0.72), calm ? '#6dffa0' : amber, 4.4);
      // The address appears while someone points at the radio or has just clicked it,
      // on two lines so it stays readable.
      box(21.2, -1.55, 6.6, 1.3, '#ffa31f');
      if (address && PILOT.email) PILOT.email.split(/(?=@)/).forEach((t, i) => text(t, 24.5, -0.58 - i * 0.6, mono(0.72), '#1c0b00', 6.3));
      else text('EMAIL ME', 24.5, -0.9, mono(1.02), '#1c0b00', 6.2);
      return true;
    },
  };
}
