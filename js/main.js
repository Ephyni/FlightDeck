// Runs the 3D scene: camera, input, flight motion, warp jumps and rendering.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createSky } from './sky.js';
import { createCockpit } from './cockpit.js';
import { createHangar } from './hangar.js';

const { clamp, damp, smoothstep, lerp } = THREE.MathUtils;

function createWarp() {
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.BackSide,
    uniforms: { uAmount: { value: 0 }, uTime: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vP; uniform float uAmount, uTime;
      float h(float n) { return fract(sin(n * 127.1) * 43758.5453); }
      vec3 layer(float a, float z, float n, float speed) {
        float id = floor(a * n), x = fract(a * n) - 0.5;
        float r = h(id + n);
        float f = fract(z * (0.006 + r * 0.007) + uTime * speed * (0.6 + r) + r * 9.0);
        float s = smoothstep(0.55, 1.0, f) * smoothstep(1.0, 0.985, f) * smoothstep(0.5, 0.05, abs(x));
        vec3 c = r < 0.45 ? vec3(1.0, 0.55, 0.2) : (r < 0.8 ? vec3(0.35, 0.85, 1.0) : vec3(1.0, 0.35, 0.8));
        return c * s * step(0.35, h(id * 3.7 + n));
      }
      void main() {
        float a = atan(vP.y, vP.x) / 6.2831853 + 0.5;
        vec3 c = layer(a, vP.z, 90.0, 1.5) * 2.4 + layer(a, vP.z, 210.0, 2.2) * 1.8;
        float core = smoothstep(-90.0, -240.0, vP.z);
        c += vec3(1.0, 0.86, 0.7) * core * core * 5.0;
        gl_FragColor = vec4(c, uAmount);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 260, 96, 1, true).rotateX(Math.PI / 2).translate(0, 0, -120), material);
  mesh.visible = false;
  mesh.renderOrder = 5;
  return {
    mesh,
    set(amount, time) {
      mesh.visible = amount > 0.002;
      material.uniforms.uAmount.value = amount;
      material.uniforms.uTime.value = time;
    },
  };
}

export async function createScene({ canvas, fade, onSelect, onLogbook }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  await Promise.race([document.fonts?.load('700 40px "B612 Mono"'), new Promise((r) => setTimeout(r, 1500))]).catch(() => {});

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const camera = new THREE.PerspectiveCamera(62, 1, 0.02, 400);
  camera.rotation.order = 'YXZ';

  const sky = createSky();
  const cockpit = createCockpit();
  const warp = createWarp();
  scene.add(sky.backdrop, cockpit.group, warp.mesh);

  const dusk = new THREE.Group();
  const sun = new THREE.DirectionalLight('#ff9a58', 3.2); sun.position.set(2, 1.6, -8);
  dusk.add(sun, new THREE.HemisphereLight('#7a5fa8', '#b0503c', 0.9));
  scene.add(dusk);

  const worlds = {
    cruise: { group: dusk, env: 0.22 },
    hangar: { ...createHangar(), env: 0.32 },
  };
  let world = 'cruise';
  const setWorld = (id) => {
    world = id;
    for (const [k, w] of Object.entries(worlds)) { w.group.visible = k === id; if (k !== id) scene.remove(w.group); }
    scene.add(worlds[id].group);
    sky.setWorld(id);
    scene.environmentIntensity = worlds[id].env;
  };

  // Compile the hangar now so the first jump does not stutter.
  setWorld('hangar'); renderer.compile(scene, camera);
  setWorld('cruise');

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.65, 0.95);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  let baseFov = 62;
  let quality = 1;
  function resize() {
    const w = innerWidth, h = Math.max(1, innerHeight);
    const dpr = Math.min(devicePixelRatio, 1.75) * quality;
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(dpr);
    composer.setSize(w, h);
    sky.setSize(w * Math.min(dpr, 1) * 0.72, h * Math.min(dpr, 1) * 0.72);
    camera.aspect = w / h;
    // Keep enough width in view on tall screens.
    baseFov = clamp(THREE.MathUtils.radToDeg(2 * Math.atan(0.78 / camera.aspect)), 62, 84);
  }
  addEventListener('resize', resize);
  resize();

  // Input
  const pointer = new THREE.Vector2(0, 0);
  const look = { yaw: 0, pitch: 0, tYaw: 0, tPitch: 0 };
  const view = { camera, hover: null, selected: null, logbook: false, travelling: false, space: false };
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let drag = null;
  let entered = false;

  const pick = (e) => {
    if (!entered || view.travelling || view.logbook) return null;
    ndc.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(cockpit.interactive, true)[0];
    if (!hit) return null;
    if (hit.object === cockpit.gpsScreen) return cockpit.gps.rowAt(hit.uv)?.id ?? null;
    return 'logbook';
  };
  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, y: e.clientY, yaw: look.tYaw, pitch: look.tPitch, moved: 0 };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    pointer.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
      if (drag.moved > 6 && entered) {
        look.tYaw = clamp(drag.yaw + dx * 0.0032, -1.9, 1.9);
        look.tPitch = clamp(drag.pitch + dy * 0.0028, -0.55, 0.6);
        canvas.classList.add('dragging');
      }
      return;
    }
    view.hover = pick(e);
    canvas.classList.toggle('hot', Boolean(view.hover));
  });
  const release = (e) => {
    const wasClick = drag && drag.moved <= 6 && e.type === 'pointerup';
    drag = null;
    canvas.classList.remove('dragging');
    if (!wasClick) return;
    const id = pick(e);
    if (id === 'logbook') onLogbook(); else if (id) onSelect(id);
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  // Flight motion
  const flight = { roll: 0, pitch: 0, heading: 5.9, altitude: 8500, climb: 0, knots: 118 };
  const attitude = new THREE.Euler(0, 0, 0, 'YXZ');
  let travel = 0, enter = 0, jump = null, time = 0, last = performance.now();
  let slow = 0, frames = 0, spent = 0;

  function startJump(id) {
    return new Promise((resolve) => {
      if (reduced) {
        fade.style.opacity = 1;
        setTimeout(() => { setWorld(id); fade.style.opacity = 0; resolve(); }, 250);
        return;
      }
      view.travelling = true;
      look.tYaw = 0; look.tPitch = 0;
      jump = { id, t: 0, swapped: false, resolve };
    });
  }

  function frame(now) {
    const real = (now - last) / 1000;
    last = now;
    const dt = Math.min(real, 0.05);
    time += dt;

    // Lower the resolution if the device cannot keep up.
    if (!jump && real < 0.5) {
      frames++; spent += real;
      if (frames === 90) {
        slow = spent / frames > 1 / 38 ? slow + 1 : 0;
        if (slow >= 2 && quality > 0.5) { quality = Math.max(0.5, quality - 0.17); resize(); slow = 0; }
        frames = 0; spent = 0;
      }
    }

    let amount = 0, kick = 0, shake = 0, flash = 0;
    if (jump) {
      jump.t += dt;
      const t = jump.t;
      amount = smoothstep(t, 0.7, 1.5) * (1 - smoothstep(t, 3.1, 3.3));
      kick = smoothstep(t, 0, 1.5) * 30 * (1 - smoothstep(t, 3.05, 4));
      shake = smoothstep(t, 0.3, 1.4) * (1 - smoothstep(t, 3, 3.7)) * 0.0045;
      flash = smoothstep(t, 2.75, 3.1) * (1 - smoothstep(t, 3.15, 4));
      if (!jump.swapped && t >= 3.1) { setWorld(jump.id); jump.swapped = true; }
      if (t >= 4) { view.travelling = false; const done = jump.resolve; jump = null; amount = kick = shake = flash = 0; done(); }
      fade.style.opacity = flash.toFixed(3);
    }

    const hover = world !== 'cruise';
    view.space = hover;
    const calm = reduced ? 0.25 : 1;
    const roll = (Math.sin(time * 0.21) * 0.085 + Math.sin(time * 0.53) * 0.018) * calm * (hover ? 0.12 : 1);
    const pitch = (Math.sin(time * 0.17 + 1) * 0.022) * calm * (hover ? 0.2 : 1);
    flight.roll = damp(flight.roll, roll, 2, dt);
    flight.pitch = damp(flight.pitch, pitch, 2, dt);
    if (!hover) flight.heading += flight.roll * 0.12 * dt;
    flight.climb = damp(flight.climb, flight.pitch * 22000, 1.5, dt);
    flight.altitude += (flight.climb / 60) * dt;
    flight.knots = damp(flight.knots, jump ? 180 : hover ? 6 : 118 - flight.pitch * 160, 1.6, dt);
    travel += dt * (jump && !jump.swapped ? 3 + jump.t * 14 : 2.6) * (reduced ? 0.4 : 1);

    enter = damp(enter, entered ? 1 : 0, 1.7, dt);
    look.yaw = damp(look.yaw, look.tYaw - (drag ? 0 : pointer.x * 0.05), 6, dt);
    look.pitch = damp(look.pitch, look.tPitch - (drag ? 0 : pointer.y * 0.03), 6, dt);
    camera.position.set(
      lerp(0.02, -0.03, enter) + Math.sin(look.yaw) * -0.06 + (Math.random() - 0.5) * shake,
      lerp(0.1, 0, enter) + (Math.random() - 0.5) * shake,
      lerp(0.34, 0.03, enter),
    );
    camera.rotation.set(look.pitch - lerp(0.02, 0.12, enter), look.yaw, 0);
    camera.fov = baseFov + kick;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    attitude.set(flight.pitch, 0, -flight.roll);
    if (worlds[world].update) {
      worlds[world].group.rotation.z = flight.roll;
      worlds[world].update(dt, time, camera.aspect);
    }
    cockpit.update(dt, time, flight, view);
    warp.set(amount, time);
    if (amount < 0.98) sky.render(renderer, camera, attitude, time, travel);
    composer.render(dt);
  }

  renderer.setAnimationLoop(frame);

  return {
    get world() { return world; },
    enter() { entered = true; },
    travel: startJump,
    setSelected(id) { view.selected = id === 'cruise' ? null : id; },
    setLogbook(on) { view.logbook = on; if (on) { look.tYaw = 0; look.tPitch = 0; } },
  };
}
