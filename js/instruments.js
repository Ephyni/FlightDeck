// Canvas-drawn instruments: the six flight gauges, the GPS and the logbook page.
import * as THREE from 'three';
import { DESTINATIONS, PILOT } from './content.js';

const MONO = '"B612 Mono", ui-monospace, Menlo, monospace';
const TAU = Math.PI * 2;

function surface(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return { canvas, g: canvas.getContext('2d'), texture };
}

export function createGauges() {
  const { g, texture } = surface(1152, 768);
  const R = 172;

  const dial = (i, label, draw) => {
    g.save();
    g.translate(192 + (i % 3) * 384, 192 + Math.floor(i / 3) * 384);
    g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fillStyle = '#07080b'; g.fill();
    g.save(); g.clip(); draw(); g.restore();
    if (label) {
      g.fillStyle = '#e9dfd0'; g.font = `700 21px ${MONO}`; g.textAlign = 'center';
      g.fillText(label, 0, 66);
    }
    g.restore();
  };
  const ticks = (from, to, count, major, text) => {
    for (let i = 0; i <= count; i++) {
      const a = from + (to - from) * (i / count);
      const big = i % major === 0;
      const c = Math.sin(a), s = -Math.cos(a);
      g.strokeStyle = '#fff4e2'; g.lineWidth = big ? 6 : 3;
      g.beginPath(); g.moveTo(c * (R - 8), s * (R - 8)); g.lineTo(c * (R - (big ? 36 : 24)), s * (R - (big ? 36 : 24))); g.stroke();
      if (big && text) {
        g.fillStyle = '#fff4e2'; g.font = `700 32px ${MONO}`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(text(i / major), c * (R - 64), s * (R - 64)); g.textBaseline = 'alphabetic';
      }
    }
  };
  const arc = (from, to, color) => {
    g.beginPath(); g.arc(0, 0, R - 10, from - Math.PI / 2, to - Math.PI / 2);
    g.lineWidth = 11; g.strokeStyle = color; g.stroke();
  };
  const needle = (a, len, w = 9, color = '#ffb454') => {
    g.save(); g.rotate(a); g.shadowColor = color; g.shadowBlur = 16; g.fillStyle = color;
    g.beginPath(); g.moveTo(-w, 24); g.lineTo(-w * 0.6, -len + 18); g.lineTo(0, -len); g.lineTo(w * 0.6, -len + 18); g.lineTo(w, 24); g.fill();
    g.restore();
    g.beginPath(); g.arc(0, 0, 15, 0, TAU); g.fillStyle = '#1a1b20'; g.fill();
  };

  return {
    texture,
    draw(f) {
      g.clearRect(0, 0, 1152, 768);
      const A0 = 0.5, A1 = 5.8;
      dial(0, 'KNOTS', () => {
        const at = (v) => A0 + (A1 - A0) * (v / 180);
        arc(at(48), at(129), '#3fae62'); arc(at(129), at(163), '#e7b93c');
        ticks(A0, A1, 18, 3, (i) => i * 30);
        needle(at(THREE.MathUtils.clamp(f.knots, 0, 180)), 122);
      });
      dial(1, '', () => {
        g.save(); g.rotate(-f.roll); g.translate(0, f.pitch * 420);
        const sky = g.createLinearGradient(0, -200, 0, 0); sky.addColorStop(0, '#2a2f86'); sky.addColorStop(1, '#e0638a');
        g.fillStyle = sky; g.fillRect(-300, -400, 600, 400);
        g.fillStyle = '#3d2418'; g.fillRect(-300, 0, 600, 400);
        g.strokeStyle = '#fff'; g.lineWidth = 4;
        g.beginPath(); g.moveTo(-300, 0); g.lineTo(300, 0);
        for (const [y, w] of [[-36, 26], [-72, 46], [36, 26], [72, 46]]) { g.moveTo(-w, y); g.lineTo(w, y); }
        g.stroke(); g.restore();
        g.strokeStyle = '#ffb454'; g.lineWidth = 11; g.lineCap = 'round';
        g.beginPath(); g.moveTo(-96, 0); g.lineTo(-36, 0); g.lineTo(0, 24); g.lineTo(36, 0); g.lineTo(96, 0); g.stroke();
      });
      dial(2, 'ALT FT', () => {
        ticks(0, TAU, 50, 5, (i) => (i < 10 ? i : ''));
        needle((f.altitude / 10000) * TAU, 78, 13, '#fff4e2');
        needle(((f.altitude % 1000) / 1000) * TAU, 128);
      });
      dial(3, 'TURN', () => {
        g.strokeStyle = '#fff4e2'; g.lineWidth = 8;
        for (const a of [-1.92, -1.57, 1.57, 1.92]) {
          g.beginPath(); g.moveTo(Math.sin(a) * 160, -Math.cos(a) * 160); g.lineTo(Math.sin(a) * 134, -Math.cos(a) * 134); g.stroke();
        }
        g.save(); g.rotate(f.roll * 1.6); g.fillStyle = '#ffb454';
        g.fillRect(-124, -5, 248, 10); g.beginPath(); g.arc(0, 0, 18, 0, TAU); g.fill(); g.fillRect(-4, -48, 8, 48); g.restore();
        g.fillStyle = '#e9dfd0'; g.fillRect(-60, 88, 120, 30);
        g.fillStyle = '#07080b'; g.beginPath(); g.arc(-f.roll * 60, 103, 13, 0, TAU); g.fill();
      });
      dial(4, '', () => {
        g.save(); g.rotate(-f.heading);
        ticks(0, TAU, 36, 3, (i) => ['N', 3, 6, 'E', 12, 15, 'S', 21, 24, 'W', 30, 33, ''][i]);
        g.restore();
        g.fillStyle = '#ffb454'; g.beginPath(); g.moveTo(0, -84); g.lineTo(12, -30); g.lineTo(58, 12); g.lineTo(12, 6); g.lineTo(8, 50); g.lineTo(-8, 50); g.lineTo(-12, 6); g.lineTo(-58, 12); g.lineTo(-12, -30); g.fill();
      });
      dial(5, 'CLIMB', () => {
        ticks(-Math.PI / 2 - 2.6, -Math.PI / 2 + 2.6, 20, 5, (i) => [20, 10, 0, 10, 20][i]);
        needle(-Math.PI / 2 + THREE.MathUtils.clamp(f.climb / 2000, -1, 1) * 2.6, 122);
      });
      texture.needsUpdate = true;
    },
  };
}

export function createGps() {
  const W = 1024, H = 768;
  const { g, texture } = surface(W, H);
  const rowTop = 176, rowH = 150;
  return {
    texture,
    // Turns a hit on the screen into a destination.
    rowAt(uv) {
      const i = Math.floor(((1 - uv.y) * H - rowTop) / rowH);
      return DESTINATIONS[i] ?? null;
    },
    draw({ hover, selected, travelling, time }) {
      g.fillStyle = '#04080c'; g.fillRect(0, 0, W, H);
      g.textBaseline = 'middle'; g.textAlign = 'left';
      g.fillStyle = '#ff6bd0'; g.font = `700 60px ${MONO}`;
      g.fillText(travelling ? 'JUMPING' : 'DIRECT TO', 48, 88);
      g.fillStyle = '#8fe9ff'; g.textAlign = 'right';
      g.fillText('GPS', W - 48, 88);
      g.fillStyle = '#25434e'; g.fillRect(0, 160, W, 4);
      DESTINATIONS.forEach((d, i) => {
        const y = rowTop + i * rowH;
        const on = hover === d.id || selected === d.id;
        if (on) { g.fillStyle = selected === d.id ? '#ffb454' : '#17414f'; g.fillRect(24, y + 8, W - 48, rowH - 16); }
        g.textAlign = 'left'; g.fillStyle = selected === d.id ? '#1d1005' : '#eafaff';
        g.font = `700 76px ${MONO}`;
        g.fillText(d.gps, 56, y + rowH / 2 + 4);
      });
      // Course line with the aircraft moving along it.
      const y = 696, t = travelling ? (time * 1.6) % 1 : (time * 0.03) % 1;
      g.strokeStyle = '#ff6bd0'; g.lineWidth = 7; g.beginPath(); g.moveTo(56, y); g.lineTo(W - 56, y); g.stroke();
      g.fillStyle = '#8fe9ff';
      for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(56 + (i / 3) * (W - 112), y, 13, 0, TAU); g.fill(); }
      g.save(); g.translate(56 + t * (W - 112), y); g.fillStyle = '#fff';
      g.beginPath(); g.moveTo(34, 0); g.lineTo(-20, -24); g.lineTo(-8, 0); g.lineTo(-20, 24); g.fill(); g.restore();
      texture.needsUpdate = true;
    },
  };
}

export function createLogPage() {
  const { g, texture } = surface(512, 700);
  g.fillStyle = '#efe5cd'; g.fillRect(0, 0, 512, 700);
  g.fillStyle = '#7b2d12'; g.fillRect(0, 0, 512, 12);
  g.fillStyle = '#2a2430'; g.textAlign = 'left';
  g.font = `700 62px ${MONO}`; g.fillText("PILOT'S", 40, 118); g.fillText('LOGBOOK', 40, 184);
  g.font = `700 32px ${MONO}`; g.fillText(PILOT.name, 40, 252);
  g.strokeStyle = '#a9987c'; g.lineWidth = 3;
  for (let y = 310; y < 660; y += 44) { g.beginPath(); g.moveTo(40, y); g.lineTo(472, y); g.stroke(); }
  g.strokeStyle = '#c4694a'; g.beginPath(); g.moveTo(150, 288); g.lineTo(150, 660); g.stroke();
  texture.needsUpdate = true;
  return texture;
}

export function createPanelLabels() {
  const { g, texture } = surface(2048, 128);
  g.fillStyle = '#efe2cf'; g.font = `700 40px ${MONO}`; g.textAlign = 'center';
  [['MASTER', 130], ['FUEL', 330], ['BEACON', 530], ['NAV', 730], ['STROBE', 930], ['THROTTLE', 1229], ['MIXTURE', 1451], ['FLAPS', 1860]]
    .forEach(([t, x]) => g.fillText(t, x, 78));
  texture.needsUpdate = true;
  return texture;
}
