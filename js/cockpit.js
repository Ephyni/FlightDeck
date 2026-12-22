// The Cessna 172 flight deck, modelled from simple shapes. Units are metres,
// the pilot's eye is near the origin and the nose points along -Z.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createGauges, createGps, createLogPage, createPanelLabels } from './instruments.js';

const PANEL_Z = -0.72;

export function createCockpit() {
  const group = new THREE.Group();
  const std = (color, roughness = 0.7, metalness = 0, extra = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const M = {
    panel: std('#2b2a30', 0.62, 0.35),
    dark: std('#121116', 0.88),
    trim: std('#5a4a44', 0.8),
    metal: std('#a8a6a8', 0.3, 0.95),
    white: std('#ece6df', 0.32, 0.12),
    red: std('#b3271e', 0.35, 0.1),
    black: std('#0b0b0d', 0.4, 0.2),
    amber: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff9a3c').multiplyScalar(2.2) }),
    ice: new THREE.MeshBasicMaterial({ color: new THREE.Color('#58dcff').multiplyScalar(1.7) }),
  };
  const add = (geo, mat, x = 0, y = 0, z = 0, parent = group) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const box = (w, h, d, r = 0.008) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1));
  const tube = (points, r, mat, seg = 32) =>
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), seg, r, 10), mat);

  // Panel and glareshield
  add(box(1.3, 0.5, 0.06), M.panel, 0, -0.425, PANEL_Z - 0.03);
  add(box(1.5, 1.05, 0.05), M.dark, 0, -0.72, PANEL_Z - 0.09);
  const hood = new THREE.Shape();
  hood.moveTo(-0.68, 0); hood.lineTo(0.68, 0); hood.lineTo(0.63, 0.27);
  hood.quadraticCurveTo(0, 0.44, -0.63, 0.27); hood.lineTo(-0.68, 0);
  const shield = add(new THREE.ExtrudeGeometry(hood, { depth: 0.022, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 3, curveSegments: 32 }), M.dark, 0, -0.178, PANEL_Z + 0.05);
  shield.rotation.x = -Math.PI / 2;
  add(box(1.28, 0.004, 0.004, 0.002), M.amber, 0, -0.19, PANEL_Z + 0.045);

  // Six flight instruments
  const gauges = createGauges();
  add(box(0.41, 0.285, 0.012), M.black, -0.37, -0.335, PANEL_Z);
  add(new THREE.PlaneGeometry(0.39, 0.26), new THREE.MeshBasicMaterial({ map: gauges.texture, transparent: true }), -0.37, -0.335, PANEL_Z + 0.0075);
  const bezel = new THREE.TorusGeometry(0.0605, 0.0045, 10, 48);
  for (let i = 0; i < 6; i++) add(bezel, M.metal, -0.5 + (i % 3) * 0.13, -0.27 - Math.floor(i / 3) * 0.13, PANEL_Z + 0.01);

  // GPS
  const gps = createGps();
  add(box(0.42, 0.315, 0.03, 0.014), M.black, 0.065, -0.348, PANEL_Z + 0.006);
  const gpsScreen = add(new THREE.PlaneGeometry(0.372, 0.279), new THREE.MeshBasicMaterial({ map: gps.texture }), 0.065, -0.348, PANEL_Z + 0.0225);
  gpsScreen.name = 'gps';
  for (const x of [-0.133, 0.263]) add(box(0.003, 0.26, 0.004, 0.001), M.ice, x, -0.348, PANEL_Z + 0.022);

  // Lower switches, knobs and labels
  add(new THREE.PlaneGeometry(1.2, 0.075), new THREE.MeshBasicMaterial({ map: createPanelLabels(), transparent: true }), 0, -0.525, PANEL_Z + 0.002);
  const rocker = box(0.034, 0.05, 0.022, 0.005);
  for (let i = 0; i < 5; i++) {
    const s = add(rocker, i === 0 ? M.red : M.white, -0.524 + i * 0.117, -0.572, PANEL_Z + 0.008);
    s.rotation.x = -0.28;
  }
  const rod = new THREE.CylinderGeometry(0.006, 0.006, 0.07, 12).rotateX(Math.PI / 2);
  for (const [x, mat] of [[0.12, M.black], [0.25, M.red]]) {
    add(rod, M.metal, x, -0.572, PANEL_Z + 0.035);
    add(new THREE.CylinderGeometry(0.02, 0.024, 0.026, 24).rotateX(Math.PI / 2), mat, x, -0.572, PANEL_Z + 0.075);
  }
  add(box(0.05, 0.03, 0.03), M.white, 0.49, -0.572, PANEL_Z + 0.015);

  // Logbook on its clipboard
  const clipboard = new THREE.Group();
  clipboard.name = 'logbook';
  const home = { pos: new THREE.Vector3(0.425, -0.35, PANEL_Z + 0.045), rot: new THREE.Euler(-0.13, -0.16, -0.045) };
  clipboard.position.copy(home.pos);
  clipboard.rotation.copy(home.rot);
  add(box(0.218, 0.3, 0.008), std('#6b3a22', 0.6), 0, 0, 0, clipboard);
  const paper = add(new THREE.PlaneGeometry(0.196, 0.268), std('#ffffff', 0.9, 0, { map: createLogPage(), emissive: '#ffb27a', emissiveIntensity: 0.07 }), 0, -0.008, 0.005, clipboard);
  add(box(0.09, 0.024, 0.016), M.metal, 0, 0.134, 0.01, clipboard);
  group.add(clipboard);

  // Control yokes
  const yokes = [-0.37, 0.4].map((x) => {
    const y = new THREE.Group();
    const curve = new THREE.CatmullRomCurve3([[-0.13, 0.075], [-0.142, 0.02], [-0.115, -0.035], [0, -0.028], [0.115, -0.035], [0.142, 0.02], [0.13, 0.075]].map(([a, b]) => new THREE.Vector3(a, b, 0)));
    add(new THREE.TubeGeometry(curve, 60, 0.0125, 14), M.black, 0, 0, 0, y);
    add(box(0.09, 0.052, 0.03), M.black, 0, -0.028, 0, y);
    for (const s of [-0.13, 0.13]) add(new THREE.SphereGeometry(0.0128, 14, 10), M.red, s, 0.076, 0, y);
    add(new THREE.CylinderGeometry(0.013, 0.013, 0.24, 16).rotateX(Math.PI / 2), M.metal, 0, -0.028, -0.12, y);
    y.position.set(x, -0.545, PANEL_Z + 0.21);
    group.add(y);
    return y;
  });

  // Window frames, doors, ceiling and seats
  for (const s of [-1, 1]) {
    tube([[s * 0.67, -0.2, -0.76], [s * 0.645, 0.1, -0.62], [s * 0.57, 0.42, -0.36]], 0.024, M.trim);
    tube([[s * 0.67, -0.2, 0.42], [s * 0.64, 0.12, 0.44], [s * 0.57, 0.42, 0.46]], 0.034, M.trim);
    add(box(0.05, 0.85, 2.1), M.trim, s * 0.69, -0.63, 0.24);
    add(box(0.075, 0.03, 1.6), M.dark, s * 0.675, -0.205, 0.02);
    add(box(0.08, 0.05, 1.6), M.trim, s * 0.58, 0.435, 0.46);
    add(box(0.003, 0.003, 1.1, 0.001), M.amber, s * 0.634, -0.188, -0.1);
    // High wing and strut, seen through the side windows
    const wing = add(box(5.2, 0.13, 1.45, 0.06), M.white, s * 3.25, 0.62, 0.15);
    wing.rotation.z = s * 0.03;
    add(box(5.2, 0.05, 0.1, 0.02), M.red, s * 3.25, 0.6, -0.62).rotation.z = s * 0.03;
    tube([[s * 0.72, -0.72, 0.02], [s * 2.9, 0.6, 0.05]], 0.03, M.white, 4);
  }
  add(box(1.24, 0.05, 1.7), M.trim, 0, 0.47, 0.48);
  tube([[-0.57, 0.42, -0.36], [0, 0.47, -0.4], [0.57, 0.42, -0.36]], 0.026, M.trim);
  add(new THREE.PlaneGeometry(1.5, 2.2), M.dark, 0, -0.95, 0.24).rotation.x = -Math.PI / 2;
  add(box(1.36, 1.5, 0.05), M.dark, 0, -0.2, 1.25);
  for (const x of [-0.3, 0.32]) {
    add(box(0.46, 0.13, 0.46, 0.05), M.trim, x, -0.72, 0.3);
    if (x > 0) add(box(0.46, 0.62, 0.12, 0.05), M.trim, x, -0.38, 0.56);
  }

  // Magnetic compass on the glareshield
  add(box(0.085, 0.056, 0.055, 0.014), M.black, 0.3, -0.128, -0.68);
  const compass = document.createElement('canvas'); compass.width = 256; compass.height = 128;
  const cg = compass.getContext('2d');
  const compassTexture = new THREE.CanvasTexture(compass); compassTexture.colorSpace = THREE.SRGBColorSpace;
  add(new THREE.PlaneGeometry(0.066, 0.034), new THREE.MeshBasicMaterial({ map: compassTexture }), 0.3, -0.128, -0.651);

  // Cowling and propeller
  const cowl = add(new THREE.SphereGeometry(1, 48, 24), M.white, 0, -0.6, -1.86);
  cowl.scale.set(0.56, 0.31, 1.02);
  const stripe = add(new THREE.SphereGeometry(1, 48, 24, Math.PI / 2 - 0.13, 0.26), M.red, 0, -0.6, -1.86);
  stripe.scale.set(0.563, 0.313, 1.025); stripe.rotation.y = Math.PI;
  const spinner = add(new THREE.ConeGeometry(0.11, 0.24, 28).rotateX(-Math.PI / 2), M.metal, 0, -0.5, -2.84);
  const prop = add(new THREE.CircleGeometry(0.95, 64), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uA: { value: 0 }, uSpin: { value: 1 } },
    vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vP; uniform float uA, uSpin;
      void main() {
        float r = length(vP) / 0.95, a = atan(vP.y, vP.x);
        float blades = pow(abs(cos(a - uA)), 14.0) * 0.17 + 0.03;
        float tip = smoothstep(0.93, 0.95, r) * smoothstep(1.0, 0.985, r);
        gl_FragColor = vec4(mix(vec3(0.05, 0.04, 0.06), vec3(1.0, 0.72, 0.3), tip), (blades * smoothstep(0.08, 0.2, r) + tip * 0.02) * uSpin);
      }`,
  }), 0, -0.5, -2.78);

  // Lights that belong to the cockpit
  const dome = new THREE.PointLight('#ffb98a', 0.55, 3, 2); dome.position.set(0.05, 0.3, 0.05); group.add(dome);
  const glow = new THREE.PointLight('#6fdcff', 0.12, 1.2, 2); glow.position.set(0.06, -0.3, -0.45); group.add(glow);

  const lifted = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() };
  const homeQuat = new THREE.Quaternion().setFromEuler(home.rot);
  let lift = 0, lastDraw = -1;

  return {
    group, gps, gpsScreen, clipboard, dome,
    interactive: [gpsScreen, clipboard],
    update(dt, time, flight, view) {
      const u = prop.material.uniforms;
      u.uSpin.value = THREE.MathUtils.damp(u.uSpin.value, view.space ? 0 : 1, 2, dt);
      u.uA.value = time * 9;
      spinner.rotation.z += dt * 30 * u.uSpin.value;
      for (const y of yokes) {
        y.rotation.z = -flight.roll * 1.5;
        y.position.z = PANEL_Z + 0.21 - flight.pitch * 0.35;
      }
      lift = THREE.MathUtils.damp(lift, view.logbook ? 1 : 0, 7, dt);
      lifted.pos.set(0, 0, -0.36).applyMatrix4(view.camera.matrixWorld);
      lifted.quat.copy(view.camera.quaternion);
      clipboard.position.lerpVectors(home.pos, lifted.pos, lift);
      clipboard.quaternion.slerpQuaternions(homeQuat, lifted.quat, lift);
      paper.material.emissiveIntensity = view.hover === 'logbook' ? 0.4 : 0.07;

      if (time - lastDraw > 0.05 || time < lastDraw) {
        lastDraw = time;
        gauges.draw(flight);
        gps.draw({ hover: view.hover, selected: view.selected, travelling: view.travelling, time });
        cg.fillStyle = '#08090c'; cg.fillRect(0, 0, 256, 128);
        cg.fillStyle = '#fff1dc'; cg.font = '700 52px "B612 Mono", monospace'; cg.textAlign = 'center';
        const deg = THREE.MathUtils.euclideanModulo(THREE.MathUtils.radToDeg(flight.heading), 360);
        for (let k = -3; k <= 3; k++) {
          const mark = Math.round(deg / 30) + k;
          const x = 128 + (mark * 30 - deg) * 3.4;
          const n = THREE.MathUtils.euclideanModulo(mark, 12);
          cg.fillText({ 0: 'N', 3: 'E', 6: 'S', 9: 'W' }[n] ?? String(n * 3), x, 66);
          cg.fillRect(x - 3, 88, 6, 28);
        }
        cg.fillStyle = '#ff9a3c'; cg.fillRect(126, 0, 4, 128);
        compassTexture.needsUpdate = true;
      }
    },
  };
}
