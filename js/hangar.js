// Destination 1: an orbital repair hangar. Scanning light sweeps an airliner,
// marking dents and cracks, while real BLIP captions type themselves in mid-air.
import * as THREE from 'three';
import { BLIP_CAPTIONS } from './content.js';

const ICE = new THREE.Color('#58dcff');
const AMBER = new THREE.Color('#ff9a3c');
const LENGTH = 36;

function airliner() {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: '#d9dde0', roughness: 0.34, metalness: 0.35 });
  const dark = new THREE.MeshStandardMaterial({ color: '#181b20', roughness: 0.4, metalness: 0.6 });
  const accent = new THREE.MeshStandardMaterial({ color: '#c4482a', roughness: 0.4, metalness: 0.2 });
  const mesh = (geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m;
  };

  // Body: a lathe profile from nose (+x) to tail (-x)
  const profile = [[0.02, 18], [0.55, 17.6], [1.05, 16.8], [1.5, 15.6], [1.85, 14], [2, 12], [2, -7], [1.8, -10], [1.25, -14], [0.6, -17.2], [0.12, -18]]
    .map(([r, y]) => new THREE.Vector2(r, y)).reverse();
  mesh(new THREE.LatheGeometry(profile, 56).rotateZ(-Math.PI / 2), paint);

  const slab = (pts, depth) => {
    const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2 });
  };
  for (const s of [-1, 1]) {
    const wing = mesh(slab([[4.5, 0], [-2.8, 0], [-5.9, 16.5], [-4.1, 16.5]], 0.24), paint, 0, -0.9, s * 1.1);
    wing.rotation.x = s * (Math.PI / 2) - 0.075;
    const tail = mesh(slab([[-13, 0], [-16.6, 0], [-18.3, 6], [-17, 6]], 0.12), paint, 0, 0.5, s * 0.4);
    tail.rotation.x = s * (Math.PI / 2) - 0.06;
    // Engines
    mesh(new THREE.CylinderGeometry(1.02, 0.8, 3.7, 32, 1, true).rotateZ(-Math.PI / 2), accent, 1.7, -2.25, s * 6.1).material.side = THREE.DoubleSide;
    mesh(new THREE.CircleGeometry(0.98, 32).rotateY(Math.PI / 2), dark, 3.1, -2.25, s * 6.1);
    mesh(new THREE.ConeGeometry(0.3, 0.7, 20).rotateZ(-Math.PI / 2), paint, 3.4, -2.25, s * 6.1);
    mesh(new THREE.BoxGeometry(2.6, 1, 0.2), paint, 0.9, -1.45, s * 6.1);
    // Windows
    const win = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.34, 0.05), dark, 36);
    const m = new THREE.Matrix4();
    for (let i = 0; i < 36; i++) { m.makeRotationX(-s * 0.2); m.setPosition(12 - i * 0.58, 0.42, s * 1.965); win.setMatrixAt(i, m); }
    g.add(win);
  }
  mesh(slab([[-11.8, 1.4], [-17, 0.9], [-18.6, 7.4], [-16.7, 7.4]], 0.18), accent, 0, 0, -0.09);
  // Cockpit glass
  const glass = mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, 1.2), dark, 15.2, 0.62, 0);
  glass.scale.set(1.15, 0.95, 1.18);
  return g;
}

function label(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const redraw = (...a) => { const g = c.getContext('2d'); g.clearRect(0, 0, w, h); draw(g, ...a); t.needsUpdate = true; };
  return { texture: t, redraw };
}

export function createHangar() {
  const group = new THREE.Group();
  const uniforms = { uTime: { value: 0 }, uScan: { value: 0 } };

  // Aircraft
  const ship = new THREE.Group();
  ship.position.set(-4, 0.6, -36);
  ship.rotation.set(0.05, -0.62, 0.03);
  const plane = airliner();
  ship.add(plane);

  // Scan light painted over every surface of the aircraft
  const scan = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uInv: { value: new THREE.Matrix4() } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    vertexShader: `uniform mat4 uInv; varying vec3 vP; varying vec3 vN; varying vec3 vV;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vP = (uInv * w).xyz; vN = normalize(normalMatrix * normal);
        vec4 v = viewMatrix * w; vV = -v.xyz; gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: `uniform float uTime, uScan; varying vec3 vP, vN, vV;
      void main() {
        float d = vP.x - uScan;
        float line = exp(-d * d * 60.0);
        float trail = smoothstep(7.0, 0.0, abs(d));
        vec3 q = abs(fract(vP * 1.25) - 0.5);
        float grid = smoothstep(0.455, 0.49, max(q.x, max(q.y, q.z)));
        float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 3.0);
        vec3 c = vec3(0.1, 0.72, 1.0) * (line * 4.0 + grid * trail * 0.65 + fres * 0.22);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  plane.updateMatrixWorld(true);
  const skins = [];
  plane.traverse((o) => { if (o.isMesh && !o.isInstancedMesh) skins.push(o); });
  for (const o of skins) { const s = new THREE.Mesh(o.geometry, scan); o.add(s); }

  // The moving ring of the scanner itself
  const ring = new THREE.Mesh(new THREE.TorusGeometry(5.2, 0.05, 8, 96).rotateY(Math.PI / 2), new THREE.MeshBasicMaterial({ color: ICE.clone().multiplyScalar(3) }));
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.12, 8, 6).rotateY(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#30353c', metalness: 0.9, roughness: 0.35 }));
  ship.add(ring, ring2);

  // Damage markers. Positions and types are illustrative.
  const marks = [['DENT', 9.2, 0.4, 2.06], ['CRACK', 2.5, 1.25, 1.62], ['DENT', 14.3, -0.2, 1.84], ['CRACK', -7.6, 0.2, 1.98]].map(([kind, x, y, z]) => {
    const color = kind === 'DENT' ? '#ffb454' : '#ff5a3c';
    const l = label(320, 320, (g) => {
      g.strokeStyle = color; g.fillStyle = color; g.lineWidth = 10;
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const X = 40 + a * 240, Y = 80 + b * 200, dx = a ? -50 : 50, dy = b ? -50 : 50;
        g.beginPath(); g.moveTo(X + dx, Y); g.lineTo(X, Y); g.lineTo(X, Y + dy); g.stroke();
      }
      g.font = '700 58px "B612 Mono", monospace'; g.fillText(kind, 36, 56);
    });
    l.redraw();
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: l.texture, transparent: true, depthWrite: false }));
    s.position.set(x, y, z + 0.5);
    ship.add(s);
    // Scar on the skin
    const n = new THREE.Vector3(0, y, z).normalize();
    const scar = kind === 'DENT'
      ? new THREE.Mesh(new THREE.CircleGeometry(0.42, 24), new THREE.MeshStandardMaterial({ color: '#4d5156', roughness: 0.95 }))
      : new THREE.Line(new THREE.BufferGeometry().setFromPoints([[-0.7, 0.2], [-0.35, -0.05], [-0.15, 0.16], [0.2, -0.2], [0.42, 0.03], [0.75, -0.24]].map(([a, b]) => new THREE.Vector3(a, b, 0))), new THREE.LineBasicMaterial({ color: '#160a08' }));
    scar.position.set(x, y, z).addScaledVector(n, 0.03);
    scar.lookAt(scar.position.clone().add(n));
    ship.add(scar);
    return { s, x };
  });
  group.add(ship);

  // Hangar structure
  const steel = new THREE.MeshStandardMaterial({ color: '#3a4048', roughness: 0.5, metalness: 0.75 });
  const parts = [];
  const strips = [];
  const put = (list, x, y, z, sx, sy, sz, rz = 0) => list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rz)), new THREE.Vector3(sx, sy, sz)));
  const N = 8, RAD = 25;
  for (let k = 0; k < 9; k++) {
    const z = 10 - k * 9;
    for (let i = 0; i < N; i++) {
      const a = ((i + 0.5) / N) * Math.PI * 2;
      const len = 2 * RAD * Math.tan(Math.PI / N);
      put(parts, Math.sin(a) * RAD, Math.cos(a) * RAD, z, len + 0.8, 1.5, 1.3, -a);
      put(parts, Math.sin(a) * (RAD + 1), Math.cos(a) * (RAD + 1), z, len + 1, 0.4, 3, -a);
      if (k % 2 === 0 && i !== 3 && i !== 4) put(strips, Math.sin(a) * (RAD - 0.85), Math.cos(a) * (RAD - 0.85), z, len * 0.62, 0.09, 0.16, -a);
    }
  }
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    put(parts, Math.sin(a) * (RAD + 1.6), Math.cos(a) * (RAD + 1.6), -26, 1.1, 1.1, 74, -a);
  }
  for (const s of [-1, 1]) {
    put(parts, s * 15.5, -12.5, -26, 4, 0.5, 74);
    put(strips, s * 13.5, -12.2, -26, 0.12, 0.12, 74);
    for (let k = 0; k < 6; k++) put(parts, s * 18.5, -9.5, 2 - k * 12, 3, 5.6, 4.5);
  }
  const instanced = (list, mat) => {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, list.length);
    list.forEach((x, i) => m.setMatrixAt(i, x));
    m.frustumCulled = false;
    group.add(m);
  };
  instanced(parts, steel);
  instanced(strips, new THREE.MeshBasicMaterial({ color: AMBER.clone().multiplyScalar(2.6) }));

  // Drones with scanning cones
  const cone = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vUv; uniform float uTime; void main() { float s = 0.6 + 0.4 * sin(vUv.y * 60.0 - uTime * 9.0); gl_FragColor = vec4(vec3(0.15, 0.75, 1.0) * pow(vUv.y, 2.0) * 0.22 * s, 1.0); }',
  });
  const body = new THREE.MeshStandardMaterial({ color: '#d8d2c8', metalness: 0.5, roughness: 0.35 });
  const eye = new THREE.MeshBasicMaterial({ color: ICE.clone().multiplyScalar(4) });
  const drones = Array.from({ length: 5 }, (_, i) => {
    const d = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 1), body); hull.scale.set(1, 0.55, 1);
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), eye); lens.position.z = 0.5;
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.045, 8, 32).rotateX(Math.PI / 2), body);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(1.7, 6, 28, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 3.4), cone);
    d.add(hull, lens, halo, beam);
    ship.add(d);
    return { d, a: (i / 5) * Math.PI * 2, x: -11 + i * 6 };
  });

  // Floating caption
  const caption = label(1400, 380, (g, text) => {
    g.fillStyle = 'rgba(6, 26, 36, .72)'; g.fillRect(0, 0, 1400, 380);
    g.fillStyle = '#58dcff'; g.fillRect(0, 0, 10, 380);
    g.font = '400 44px "B612 Mono", monospace'; g.fillText('BLIP caption, from the notebook', 56, 74);
    g.fillStyle = '#f2fcff'; g.font = '700 62px "B612 Mono", monospace';
    let line = '', y = 170;
    for (const w of text.split(' ')) {
      if (g.measureText(`${line}${w}`).width > 1290) { g.fillText(line, 56, y); line = ''; y += 82; }
      line += `${w} `;
    }
    g.fillText(line, 56, y);
  });
  const board = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.8), new THREE.MeshBasicMaterial({ map: caption.texture, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  board.position.set(-7, 9.2, -29);
  board.rotation.y = 0.16;
  group.add(board);

  // Drifting dust and weld sparks
  const count = 700, pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { pos[i * 3] = (Math.random() - 0.5) * 44; pos[i * 3 + 1] = (Math.random() - 0.5) * 34; pos[i * 3 + 2] = 2 - Math.random() * 65; }
  const dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)), new THREE.PointsMaterial({ color: '#9fdcf0', size: 0.055, transparent: true, opacity: 0.7, depthWrite: false }));
  group.add(dust);

  // Lights
  const key = new THREE.DirectionalLight('#ffd2a0', 2.4); key.position.set(-14, 20, 8);
  const rim = new THREE.DirectionalLight('#4fb8ff', 2.2); rim.position.set(10, -6, -30);
  const scanLight = new THREE.PointLight('#58dcff', 260, 26, 2);
  group.add(key, rim, new THREE.HemisphereLight('#5e7c92', '#2a1a14', 0.8));
  ship.add(scanLight);

  let shown = '';
  return {
    group,
    update(dt, time, aspect) {
      const narrow = aspect < 1;
      board.position.x = narrow ? 0 : -7;
      board.scale.setScalar(narrow ? 0.9 : 1);
      uniforms.uTime.value = time;
      const x = Math.sin(time * 0.32) * (LENGTH / 2 + 0.5);
      uniforms.uScan.value = x;
      ring.position.x = ring2.position.x = x;
      ring2.rotation.x = time * 0.25;
      scanLight.position.set(x, 1.5, 4.6);
      ship.position.y = 0.6 + Math.sin(time * 0.5) * 0.12;
      ship.updateMatrixWorld(true);
      scan.uniforms.uInv.value.copy(plane.matrixWorld).invert();
      for (const m of marks) {
        const near = Math.exp(-((m.x - x) ** 2) / 12);
        m.s.scale.setScalar(2.1 + near * 0.8);
        m.s.material.opacity = 0.5 + near * 0.5;
      }
      for (const { d, a, x: dx } of drones) {
        const t = time * 0.23 + a;
        d.position.set(dx + Math.sin(t * 1.7) * 2.5, 4.5 + Math.sin(t) * 3, 8 + Math.cos(t) * 1.8);
        d.lookAt(ship.localToWorld(new THREE.Vector3(dx, 0, 0)));
      }
      dust.position.y = Math.sin(time * 0.1) * 0.8;
      const cycle = 9, n = Math.floor(time / cycle) % BLIP_CAPTIONS.length;
      const text = BLIP_CAPTIONS[n].slice(0, Math.floor((time % cycle) * 26));
      if (text !== shown) { shown = text; caption.redraw(text); }
    },
  };
}
