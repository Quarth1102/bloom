// The 3D town: camera, lights, sky, and keeping meshes in step with the layout.
// It only redraws while something is moving, to save battery.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildingGeometry, detailGeometry, landmarkGeometry, makePlot, makeRoads, makeSapling, makeBird } from './meshes.js';
import { createAgents } from './agents.js';

// ---------- Day and night ----------
// White by day, a soft warm tint at dawn and dusk, deep slate at night.
// [hour, background, shadowOpacity, sunColor, sunIntensity, hemiIntensity, night (0–1)]
const SKY = [
  [0, '#1e2330', 0.25, '#9fb4ff', 0.35, 0.55, 1],
  [5.5, '#1e2330', 0.25, '#9fb4ff', 0.35, 0.55, 1],
  [6.5, '#f7eee8', 0.12, '#ffd2b0', 1.6, 1.0, 0.4],
  [8, '#ffffff', 0.14, '#fff6ea', 2.4, 1.3, 0],
  [17, '#ffffff', 0.14, '#fff6ea', 2.4, 1.3, 0],
  [18.5, '#f6ece6', 0.12, '#ffb08a', 1.5, 1.0, 0.35],
  [19.7, '#5a5d78', 0.2, '#c4a3ff', 0.6, 0.7, 0.8],
  [21, '#1e2330', 0.25, '#9fb4ff', 0.35, 0.55, 1],
  [24, '#1e2330', 0.25, '#9fb4ff', 0.35, 0.55, 1],
];

function skyAt(date) {
  const h = date.getHours() + date.getMinutes() / 60;
  let i = 0;
  while (i < SKY.length - 2 && SKY[i + 1][0] <= h) i++;
  const [h0, s0, w0, c0, si0, hi0, n0] = SKY[i];
  const [h1, s1, w1, c1, si1, hi1, n1] = SKY[i + 1];
  const t = h1 === h0 ? 0 : (h - h0) / (h1 - h0);
  const mix = (a, b) => new THREE.Color(a).lerp(new THREE.Color(b), t);
  const lerp = (a, b) => a + (b - a) * t;
  return { sky: mix(s0, s1), shadow: lerp(w0, w1), sun: mix(c0, c1), sunI: lerp(si0, si1), hemiI: lerp(hi0, hi1), night: lerp(n0, n1) };
}

// ---------- Easing ----------
const easeOutBack = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
};
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

export function createTown(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // Shadows are only recalculated when the town itself changes, not for moving people.
  renderer.shadowMap.autoUpdate = false;
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 300);
  camera.position.set(9, 9, 11);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 4;
  controls.maxDistance = 30;
  controls.minPolarAngle = 0.35;
  controls.maxPolarAngle = 1.2;
  controls.rotateSpeed = 0.6;
  controls.target.set(0, 0.3, 0);
  // A slow drift around the town while you're not touching it.
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  controls.autoRotate = !calm;
  controls.autoRotateSpeed = 0.45;
  let resumeSpin = 0;

  const hemi = new THREE.HemisphereLight('#ffffff', '#c9b79a', 1.2);
  const sun = new THREE.DirectionalLight('#fff3e0', 2.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(hemi, sun, sun.target);

  const materials = {
    body: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }),
    windowDark: new THREE.MeshStandardMaterial({ color: '#36535c', roughness: 0.35 }),
    windowLit: new THREE.MeshStandardMaterial({ color: '#ffe3a3', emissive: '#ffbf55', emissiveIntensity: 1.5 }),
    shutter: new THREE.MeshStandardMaterial({ color: '#a77654', roughness: 0.9 }),
    lampOff: new THREE.MeshStandardMaterial({ color: '#f4efe2', roughness: 0.4 }),
    lampOn: new THREE.MeshStandardMaterial({ color: '#fff0c8', emissive: '#ffd27a', emissiveIntensity: 2 }),
  };

  // An invisible floor under the plot that only catches its shadow.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: 0.14 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.3;
  floor.receiveShadow = true;
  scene.add(floor);

  const landGroup = new THREE.Group();
  const townGroup = new THREE.Group(); // merged chunks
  const tempGroup = new THREE.Group(); // pieces mid-animation
  scene.add(landGroup, townGroup, tempGroup);

  const agents = createAgents(scene, materials.body);
  const sapling = makeSapling(materials);
  scene.add(sapling);

  // A small flock that circles over the town by day.
  const birds = new THREE.Group();
  const flock = Array.from({ length: 6 }, (_, i) => {
    const b = makeBird(materials);
    b.scale.setScalar(2.4);
    birds.add(b);
    return { b, phase: (i / 6) * Math.PI * 2 + (i % 2) * 0.4, lift: 2.6 + (i % 3) * 0.45, wide: 0.32 + (i % 3) * 0.05, speed: 0.11 + (i % 2) * 0.02 };
  });
  scene.add(birds);
  function stepBirds(time) {
    if (!birds.visible) return;
    for (const f of flock) {
      const a = time * f.speed + f.phase;
      const r = radius * f.wide + 1;
      f.b.position.set(Math.cos(a) * r, f.lift + Math.sin(time * 1.3 + f.phase) * 0.18, Math.sin(a) * r);
      f.b.rotation.set(0, -a, Math.sin(time * 9 + f.phase * 3) * 0.35);
    }
  }
  let plotMesh = null;
  let plotSize = 0;

  // Every building and detail is an "item". Items are merged into chunks of
  // CHUNK×CHUNK cells, so a big town is a few hundred draw calls, not thousands.
  const CHUNK = 6;
  const items = new Map(); // id -> { id, kind, sig, chunk, habitId, local, world, floors, feature, temp }
  const chunks = new Map(); // key -> { group, ids, body, glows, glowSig }
  const landChunks = new Map(); // chunk key -> { sig, mesh } for paths
  let radius = 2;
  let framed = false;
  let night = 0;
  let statuses = new Map();
  let insetBottom = 0;

  // ---------- Render loop (on demand) ----------
  const anims = [];
  let activeUntil = 0;
  let running = false;

  function kick(ms = 0) {
    activeUntil = Math.max(activeUntil, performance.now() + ms);
    if (!running) {
      running = true;
      requestAnimationFrame(tick);
    }
  }

  function animate(dur, fn, delay = 0) {
    anims.push({ start: performance.now() + delay, dur, fn });
    kick(dur + delay);
  }

  let lastFrame = 0;
  let paused = false;
  // While another page covers the town, draw nothing at all.
  function setPaused(p) {
    paused = p;
    if (!p) kick(100);
  }

  function tick(now) {
    if (paused) {
      running = false;
      return;
    }
    const busy = anims.length > 0 || now < activeUntil;
    const living = (agents.active() || controls.autoRotate || birds.visible) && document.visibilityState === 'visible';
    // Full speed while something is animating or being touched; a calm 30 fps otherwise.
    if (busy || now - lastFrame >= 33) {
      const dt = Math.min(0.1, (now - lastFrame) / 1000);
      lastFrame = now;
      for (let i = anims.length - 1; i >= 0; i--) {
        const a = anims[i];
        const t = Math.min(1, Math.max(0, (now - a.start) / a.dur));
        if (now >= a.start) a.fn(t);
        if (t >= 1) anims.splice(i, 1);
      }
      if (living) {
        agents.step(dt, now / 1000);
        stepBirds(now / 1000);
      }
      if (!calm && !controls.autoRotate && resumeSpin && now > resumeSpin) controls.autoRotate = true;
      if (anims.length) renderer.shadowMap.needsUpdate = true;
      controls.update(dt);
      renderer.render(scene, camera);
    }
    if (busy || living) requestAnimationFrame(tick);
    else running = false;
  }

  controls.addEventListener('start', () => {
    controls.autoRotate = false; // hands on: stop drifting
    resumeSpin = 0;
    kick(2000);
  });
  controls.addEventListener('change', () => kick(400));
  controls.addEventListener('end', () => {
    resumeSpin = performance.now() + 9000; // drift again after a quiet moment
    kick(1200);
  });

  // ---------- Size ----------
  function resize() {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Shift the picture up so the plot sits above the habit drawer.
    camera.setViewOffset(w, h, 0, insetBottom * 0.42, w, h);
    camera.updateProjectionMatrix();
    kick(50);
  }
  new ResizeObserver(resize).observe(container);

  // ---------- Time of day ----------
  function setTime(date = new Date()) {
    const k = skyAt(date);
    scene.background = k.sky;
    floor.material.opacity = k.shadow;
    sun.color.copy(k.sun);
    sun.intensity = k.sunI;
    hemi.intensity = k.hemiI;
    hemi.color.copy(new THREE.Color('#ffffff').lerp(k.sky, 0.4));
    night = k.night;
    birds.visible = night < 0.5;
    applyLights();
    renderer.shadowMap.needsUpdate = true;
    kick(50);
    return night >= 0.5;
  }

  function glowKey(it) {
    const isNight = night >= 0.5;
    if (it.kind === 'd') return isNight ? 'lampOn' : 'lampOff';
    if (it.kind === 'c') return isNight ? 'windowLit' : 'windowDark';
    const st = statuses.get(it.habitId) || {};
    return st.shut ? 'shutter' : isNight && st.lit ? 'windowLit' : 'windowDark';
  }

  function applyLights() {
    for (const c of chunks.values()) rebuildGlow(c, false);
    for (const it of items.values()) if (it.temp?.userData.glow) it.temp.userData.glow.material = materials[glowKey(it)];
  }

  // ---------- Camera ----------
  let homeDist = 20;
  // Glide back to the starting view.
  function recenter() {
    const fromT = controls.target.clone();
    const home = new THREE.Vector3(0, 0.3, 0);
    const fromP = camera.position.clone();
    const toP = home.clone().add(new THREE.Vector3(9, 9, 11).normalize().multiplyScalar(homeDist));
    animate(900, (t) => {
      const e = easeInOut(t);
      controls.target.lerpVectors(fromT, home, e);
      camera.position.lerpVectors(fromP, toP, e);
    });
    resumeSpin = performance.now() + 4000;
  }

  function frame(r, instant) {
    // Fit the whole plot across the screen width (the tight side on a phone).
    const vTan = Math.tan((camera.fov * Math.PI) / 360);
    const hTan = vTan * Math.min(1, camera.aspect);
    const dist = Math.min(320, Math.max(8, (r * 0.92 + 1.2) / hTan));
    homeDist = dist;
    controls.maxDistance = dist * 1.5;
    camera.far = dist * 4;
    camera.updateProjectionMatrix();
    const dir = camera.position.clone().sub(controls.target).normalize();
    const to = controls.target.clone().add(dir.multiplyScalar(dist));
    if (instant) camera.position.copy(to);
    else {
      const from = camera.position.clone();
      animate(900, (t) => camera.position.lerpVectors(from, to, easeInOut(t)));
    }
    const sr = r + 3;
    Object.assign(sun.shadow.camera, { left: -sr, right: sr, top: sr, bottom: -sr, near: 0.5, far: sr * 4 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.position.set(sr * 0.9, sr * 1.6, sr * 0.6);
  }

  // Swoop in close to new buildings, hold while they rise, then ease back to where you were.
  const FOCUS_IN = 1100;
  const FOCUS_HOLD = 1300;
  function focus(x, z, spread = 0) {
    const fromT = controls.target.clone();
    const offset = camera.position.clone().sub(fromT);
    const fromD = offset.length();
    const dir = offset.normalize();
    const toT = new THREE.Vector3(x, 0.5, z);
    const nearD = Math.min(fromD, Math.max(controls.minDistance + 1.5, 5.5 + homeDist * 0.12, spread * 2.6));
    controls.autoRotate = false;
    resumeSpin = performance.now() + FOCUS_IN + FOCUS_HOLD + 3000;
    const t0 = new THREE.Vector3();
    const put = (d) => {
      controls.target.copy(t0);
      camera.position.copy(t0).addScaledVector(dir, d);
    };
    animate(FOCUS_IN, (t) => {
      const e = easeInOut(t);
      t0.lerpVectors(fromT, toT, e);
      put(fromD + (nearD - fromD) * e);
    });
    animate(1400, (t) => {
      const e = easeInOut(t);
      t0.lerpVectors(toT, fromT, e);
      put(nearD + (fromD - nearD) * e);
    }, FOCUS_IN + FOCUS_HOLD);
  }

  // New pieces rise once the camera has nearly arrived.
  const POP_DELAY = 750;

  // ---------- Items and chunks ----------
  const chunkKey = (x, y) => `${Math.floor(x / CHUNK)},${Math.floor(y / CHUNK)}`;

  function chunkFor(key) {
    let c = chunks.get(key);
    if (!c) {
      c = { group: new THREE.Group(), ids: new Set(), body: null, glows: [], glowSig: '' };
      chunks.set(key, c);
      townGroup.add(c.group);
    }
    return c;
  }

  function worldGeo(it) {
    if (!it.world) {
      const m = it.local.matrix;
      it.world = { body: it.local.body.clone().applyMatrix4(m), glow: it.local.glow?.clone().applyMatrix4(m) || null };
    }
    return it.world;
  }

  const settled = (c) => [...c.ids].map((id) => items.get(id)).filter((it) => it && !it.temp);

  function rebuildBody(c) {
    if (c.body) {
      c.body.geometry.dispose();
      c.body.removeFromParent();
      c.body = null;
    }
    const geos = settled(c).map((it) => worldGeo(it).body);
    if (!geos.length) return;
    c.body = new THREE.Mesh(mergeGeometries(geos), materials.body);
    c.body.castShadow = true;
    c.body.receiveShadow = true;
    c.group.add(c.body);
  }

  function rebuildGlow(c, force) {
    const live = settled(c).filter((it) => it.local.glow);
    const sig = live.map((it) => it.id + glowKey(it)).join(',');
    if (!force && sig === c.glowSig) return;
    c.glowSig = sig;
    c.glows.forEach((m) => {
      m.geometry.dispose();
      m.removeFromParent();
    });
    c.glows = [];
    const byMat = {};
    for (const it of live) (byMat[glowKey(it)] ||= []).push(worldGeo(it).glow);
    for (const [k, geos] of Object.entries(byMat)) {
      const m = new THREE.Mesh(mergeGeometries(geos), materials[k]);
      c.group.add(m);
      c.glows.push(m);
    }
  }

  function rebuildChunk(key) {
    const c = chunks.get(key);
    if (!c) return;
    rebuildBody(c);
    rebuildGlow(c, true);
  }

  function disposeItem(it) {
    it.local.body.dispose();
    it.local.glow?.dispose();
    it.world?.body.dispose();
    it.world?.glow?.dispose();
    it.temp?.removeFromParent();
  }

  // Show an item on its own while it animates; merge it into its chunk afterwards.
  function makeTemp(it) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(it.local.body, materials.body);
    body.castShadow = true;
    g.add(body);
    if (it.local.glow) {
      g.userData.glow = new THREE.Mesh(it.local.glow, materials[glowKey(it)]);
      g.add(g.userData.glow);
    }
    it.local.matrix.decompose(g.position, g.quaternion, g.scale);
    tempGroup.add(g);
    it.temp = g;
    return g;
  }

  function settle(it) {
    if (!it.temp || items.get(it.id) !== it) return;
    it.temp.removeFromParent();
    it.temp = null;
    rebuildChunk(it.chunk);
  }

  // ---------- Keep the scene in step with the layout ----------
  function update(town, newStatuses, { animate: doAnimate = false } = {}) {
    statuses = newStatuses;
    let focusAt = null;
    const growth = []; // new or grown buildings and landmarks, to frame together
    const dirty = new Set();

    // The plot (grows in whole blocks) and the paths on it (chunked)
    if (town.plot !== plotSize) {
      plotSize = town.plot;
      if (plotMesh) {
        plotMesh.geometry.dispose();
        plotMesh.removeFromParent();
      }
      plotMesh = makePlot(plotSize, materials);
      landGroup.add(plotMesh);
      radius = (plotSize + 0.5) * 1.6; // half the diagonal, so the corners stay in view
      frame(radius, !framed);
      framed = true;
    }
    const byChunk = new Map();
    for (const [x, y] of town.paths) {
      const k = chunkKey(x, y);
      if (!byChunk.has(k)) byChunk.set(k, []);
      byChunk.get(k).push([x, y]);
    }
    const paved = town.completions >= 50;
    const has = new Set(town.paths.map((c) => c.join(',')));
    const mask = ([x, y]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => (has.has(`${x + dx},${y + dy}`) ? 1 : 0)).join('');
    for (const [k, cells] of byChunk) {
      const sig = (paved ? 'P' : 'p') + cells.map((c) => c.join(',') + mask(c)).sort().join(';');
      const ex = landChunks.get(k);
      if (ex?.sig === sig) continue;
      if (ex) {
        ex.mesh.geometry.dispose();
        ex.mesh.removeFromParent();
      }
      const m = makeRoads(cells, has, paved, materials);
      landGroup.add(m);
      landChunks.set(k, { sig, mesh: m });
    }
    for (const [k, ex] of landChunks) {
      if (byChunk.has(k)) continue;
      ex.mesh.geometry.dispose();
      ex.mesh.removeFromParent();
      landChunks.delete(k);
    }
    sapling.visible = town.buildings.length === 0;

    const seen = new Set();
    const place = (it, ex, popIn, grewFrom, bounce) => {
      if (ex) {
        chunks.get(ex.chunk)?.ids.delete(ex.id);
        dirty.add(ex.chunk);
        disposeItem(ex);
      }
      items.set(it.id, it);
      chunkFor(it.chunk).ids.add(it.id);
      if (!doAnimate || !(popIn || grewFrom || bounce)) {
        dirty.add(it.chunk);
        return;
      }
      const g = makeTemp(it);
      const done = () => settle(it);
      if (popIn) {
        g.scale.setScalar(0.001);
        animate(650, (t) => {
          g.scale.setScalar(Math.max(0.001, easeOutBack(t)));
          if (t >= 1) done();
        }, POP_DELAY);
      } else if (grewFrom) {
        g.scale.y = grewFrom;
        animate(650, (t) => {
          g.scale.y = grewFrom + (1 - grewFrom) * easeOutBack(t);
          if (t >= 1) done();
        }, POP_DELAY);
      } else {
        animate(600, (t) => {
          g.scale.setScalar(1 + Math.sin(t * Math.PI) * 0.12);
          if (t >= 1) done();
        }, POP_DELAY);
      }
      dirty.add(it.chunk); // merge the rest of the chunk without it
    };

    for (const b of town.buildings) {
      seen.add(b.id);
      const shut = !!statuses.get(b.habitId)?.shut;
      const sig = [b.x, b.y, b.turns, b.style, b.color, b.floors, b.feature, b.variant, b.era, shut].join('|');
      const ex = items.get(b.id);
      if (ex && ex.sig === sig) continue;
      const it = {
        id: b.id, kind: 'b', sig, chunk: chunkKey(b.x, b.y), habitId: b.habitId,
        local: buildingGeometry(b, { shut }), world: null, floors: b.floors, feature: b.feature, era: b.era, temp: null,
      };
      const popIn = !ex;
      const sameEra = ex && ex.era === b.era;
      const grewFrom = sameEra && b.floors > ex.floors ? ex.floors / b.floors : 0;
      const bounce = ex && ((b.feature && !ex.feature) || b.era > ex.era); // upgrades bounce
      if (doAnimate && (popIn || grewFrom || bounce)) growth.push([b.x, b.y]);
      place(it, ex, popIn, grewFrom, bounce);
    }

    for (const d of town.details) {
      seen.add(d.id);
      const sig = [d.x, d.y, d.ox, d.oy, d.kind, d.color].join('|');
      const ex = items.get(d.id);
      if (ex && ex.sig === sig) continue;
      const it = {
        id: d.id, kind: 'd', sig, chunk: chunkKey(d.x, d.y), habitId: d.habitId,
        local: detailGeometry(d), world: null, temp: null,
      };
      if (doAnimate && !ex) focusAt = focusAt || { x: d.x, y: d.y };
      place(it, ex, !ex, 0, false);
    }

    for (const l of town.landmarks) {
      seen.add(l.id);
      const sig = [l.kind, l.x, l.y, l.turns].join('|');
      const ex = items.get(l.id);
      if (ex && ex.sig === sig) continue;
      const it = {
        id: l.id, kind: 'c', sig, chunk: chunkKey(Math.floor(l.x), Math.floor(l.y)), habitId: null,
        local: landmarkGeometry(l), world: null, temp: null,
      };
      if (doAnimate && !ex) growth.push([l.x, l.y]);
      place(it, ex, !ex, 0, false);
    }

    // People from the start; cars once it's a town; buses once it's a city.
    const c = town.completions;
    agents.setRoads(town.buildings.length ? town.paths : [], {
      person: Math.round(3 + town.population / 22),
      car: c >= 150 ? Math.round(3 + (c - 150) / 12) : 0,
      bus: c >= 400 ? Math.round(1 + (c - 400) / 120) : 0,
    });

    for (const [id, it] of items) {
      if (seen.has(id)) continue;
      chunks.get(it.chunk)?.ids.delete(id);
      dirty.add(it.chunk);
      disposeItem(it);
      items.delete(id);
    }

    for (const key of dirty) rebuildChunk(key);
    applyLights();
    if (growth.length) {
      const cx = growth.reduce((n, [x]) => n + x, 0) / growth.length;
      const cz = growth.reduce((n, [, y]) => n + y, 0) / growth.length;
      const spread = Math.max(...growth.map(([x, y]) => Math.hypot(x - cx, y - cz)));
      focus(cx, cz, spread);
    } else if (focusAt) focus(focusAt.x, focusAt.y);
    renderer.shadowMap.needsUpdate = true;
    kick(doAnimate ? 1500 : 50);
  }

  function setInsetBottom(px) {
    insetBottom = px;
    resize();
  }

  setTime();
  resize();
  const skyColor = () => `#${scene.background.getHexString()}`;
  return { update, setTime, setInsetBottom, setPaused, recenter, skyColor, kick };
}
