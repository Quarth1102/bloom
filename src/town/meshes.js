// Shapes for the town, all built from simple primitives in code (no model files).
// Each object merges its parts into one mesh with vertex colors, plus one small
// "glow" mesh (windows or lamp bulbs) whose material switches for day/night.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE } from '../habits.js';

export const FLOOR_H = 0.42;
const ROOFS = ['#ff6a4d', '#f2553b', '#ff8a45', '#e8473a'];
const STONE = '#d6cdbd';
const WOOD = '#8a5c3b';
const GREENS = ['#4fc457', '#6fd65a', '#3aaa4c'];
const GREY = new THREE.Color('#9aa3a4');

// ---------- Helpers ----------
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
function mat4(x, y, z, ry = 0, rx = 0, rz = 0) {
  return new THREE.Matrix4().compose(v3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), v3(1, 1, 1));
}

// Primitive shapes are built once per size and cloned, which keeps big towns fast.
const cache = new Map();
function cached(keyStr, make) {
  let g = cache.get(keyStr);
  if (!g) {
    g = make();
    g = g.index ? g.toNonIndexed() : g;
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    cache.set(keyStr, g);
  }
  return g;
}

// Prepare a part: a copy of a cached shape, moved into place, painted one color.
function part(geo, color, matrix) {
  const g = geo.clone();
  if (matrix) g.applyMatrix4(matrix);
  const c = color instanceof THREE.Color ? color : new THREE.Color(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(arr, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

const rbox = (w, h, d, r = 0.05) =>
  cached(`rb${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)},${r}`, () =>
    new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2) * 0.99));
const ico = (r, detail = 1) => cached(`ico${r},${detail}`, () => new THREE.IcosahedronGeometry(r, detail));
const cyl = (a, b, h, n) => cached(`cy${a},${b},${h},${n}`, () => new THREE.CylinderGeometry(a, b, h, n));
const cone = (r, h, n) => cached(`co${r},${h},${n}`, () => new THREE.ConeGeometry(r, h, n));
const sphere = (r, a, b) => cached(`sp${r},${a},${b}`, () => new THREE.SphereGeometry(r, a, b));

function gable(w, h, d) {
  return cached(`ga${w},${h},${d}`, () => gableRaw(w, h, d));
}
function gableRaw(w, h, d) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(0, h);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
  g.translate(0, 0, -d / 2);
  return g;
}

function pyramid(w, h) {
  return cached(`py${w},${h}`, () => pyramidRaw(w, h));
}
function pyramidRaw(w, h) {
  const g = new THREE.ConeGeometry((w / Math.SQRT2) * 1.08, h, 4, 1);
  g.rotateY(Math.PI / 4);
  g.translate(0, h / 2, 0);
  return g;
}

export function mesh(parts, material, { shadow = true } = {}) {
  const m = new THREE.Mesh(mergeGeometries(parts), material);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

// ---------- Buildings ----------
const STYLE = {
  house: { w: 0.78, d: 0.7, fh: FLOOR_H },
  tower: { w: 0.54, d: 0.54, fh: FLOOR_H * 1.12 },
  hall: { w: 0.88, d: 0.8, fh: FLOOR_H * 0.96 },
  garden: { w: 0.74, d: 0.74, fh: FLOOR_H * 0.9 },
};

// Window positions on one face: returns local [x, z, rotY] for each window.
function faceWindows(face, w, d, count) {
  const out = [];
  const span = face % 2 === 0 ? w : d;
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0 : (i / (count - 1) - 0.5) * span * 0.5;
    if (face === 0) out.push([t, d / 2 + 0.012, 0]);
    if (face === 2) out.push([t, -d / 2 - 0.012, Math.PI]);
    if (face === 1) out.push([w / 2 + 0.012, t, Math.PI / 2]);
    if (face === 3) out.push([-w / 2 - 0.012, t, -Math.PI / 2]);
  }
  return out;
}

/**
 * b: { style, color, floors, feature, turns, variant }
 * Returns local geometries { body, glow } (glow = windows) and the placement matrix.
 */
export function buildingGeometry(b, { shut }) {
  if (b.era === 2) return highRiseGeometry(b, { shut });
  if (b.era === 1) return townhouseGeometry(b, { shut });
  const s = STYLE[b.style] || STYLE.house;
  const { w, d, fh } = s;
  let wall = new THREE.Color(PALETTE[b.color] || PALETTE[0]);
  if (shut) wall = wall.clone().lerp(GREY, 0.45);
  const trim = wall.clone().multiplyScalar(0.86);
  const roof = ROOFS[b.variant % ROOFS.length];
  const body = [];
  const glow = [];
  const base = 0.06;
  const top = base + fh * b.floors;

  body.push(part(rbox(w + 0.08, 0.08, d + 0.08, 0.03), STONE, mat4(0, 0.04, 0)));
  body.push(part(rbox(w, fh * b.floors, d, 0.06), wall, mat4(0, base + (fh * b.floors) / 2, 0)));
  for (let f = 1; f < b.floors; f++) {
    body.push(part(rbox(w + 0.035, 0.035, d + 0.035, 0.015), trim, mat4(0, base + fh * f, 0)));
  }

  // Door on the local +z side.
  body.push(part(rbox(0.15, 0.24, 0.04, 0.03), WOOD, mat4(0, base + 0.12, d / 2 + 0.01)));

  // Windows: 1 or 2 per face per floor, none beside the door on the ground floor's front.
  const perFace = w > 0.7 ? 2 : 1;
  const win = () => rbox(0.11, 0.15, 0.03, 0.02);
  for (let f = 0; f < b.floors; f++) {
    const y = base + fh * f + fh * 0.55;
    for (let face = 0; face < 4; face++) {
      if (f === 0 && face === 0) continue;
      const span = face % 2 === 0 ? w : d;
      for (const [x, z, ry] of faceWindows(face, w, d, span > 0.7 ? perFace : 1)) {
        glow.push(part(win(), '#ffffff', mat4(x, y, z, ry)));
      }
    }
  }

  // Roof by style.
  if (b.style === 'tower') {
    body.push(part(pyramid(w + 0.1, 0.5), roof, mat4(0, top, 0)));
  } else if (b.style === 'hall') {
    body.push(part(pyramid(w + 0.1, 0.3), roof, mat4(0, top, 0)));
  } else if (b.style === 'garden') {
    body.push(part(rbox(w + 0.06, 0.07, d + 0.06, 0.03), STONE, mat4(0, top + 0.035, 0)));
    body.push(part(rbox(w - 0.06, 0.06, d - 0.06, 0.03), '#7fd35a', mat4(0, top + 0.09, 0)));
    const g1 = ico(0.11, 1);
    body.push(part(g1, GREENS[b.variant % 3], mat4(-w * 0.22, top + 0.18, -d * 0.18)));
    body.push(part(ico(0.08, 1), GREENS[(b.variant + 1) % 3], mat4(w * 0.2, top + 0.15, d * 0.15)));
  } else {
    body.push(part(gable(w + 0.12, 0.34, d + 0.1), roof, mat4(0, top, 0)));
  }

  // Roof feature, earned by long streaks.
  if (b.feature) {
    const flag = wall.clone().multiplyScalar(0.75);
    if (b.style === 'garden') {
      body.push(part(cyl(0.03, 0.04, 0.25, 6), WOOD, mat4(0, top + 0.22, 0)));
      body.push(part(ico(0.2, 1), GREENS[0], mat4(0, top + 0.45, 0)));
    } else {
      const roofTop = top + (b.style === 'tower' ? 0.5 : b.style === 'hall' ? 0.3 : 0.34);
      body.push(part(cone(0.07, 0.36, 8), roof, mat4(0, roofTop + 0.12, 0)));
      body.push(part(cyl(0.01, 0.01, 0.3, 4), '#5b4a3f', mat4(0, roofTop + 0.42, 0)));
      body.push(part(rbox(0.16, 0.1, 0.012, 0.005), flag, mat4(0.08, roofTop + 0.51, 0)));
      body.push(part(sphere(0.03, 8, 6), '#ffd36b', mat4(0, roofTop + 0.58, 0)));
    }
  }

  return {
    body: mergeGeometries(body),
    glow: mergeGeometries(glow),
    matrix: mat4(b.x, 0, b.y, (b.turns * Math.PI) / 2),
  };
}

// ---------- Details (from partial logs) ----------
export function detailGeometry(dt) {
  const body = [];
  const glow = [];
  const color = PALETTE[dt.color] || PALETTE[0];
  if (dt.kind === 'tree') {
    body.push(part(cyl(0.03, 0.04, 0.2, 6), WOOD, mat4(0, 0.1, 0)));
    body.push(part(ico(0.15, 1), GREENS[Math.floor(dt.rot) % 3], mat4(0, 0.3, 0)));
  } else if (dt.kind === 'bush') {
    body.push(part(ico(0.1, 1), GREENS[2], mat4(0, 0.08, 0)));
    body.push(part(ico(0.07, 1), GREENS[1], mat4(0.08, 0.06, 0.03)));
  } else if (dt.kind === 'lamp') {
    body.push(part(cyl(0.015, 0.02, 0.4, 6), '#3d4a4f', mat4(0, 0.2, 0)));
    body.push(part(cone(0.06, 0.05, 6), '#3d4a4f', mat4(0, 0.46, 0)));
    glow.push(part(sphere(0.045, 10, 8), '#ffffff', mat4(0, 0.41, 0)));
  } else if (dt.kind === 'bench') {
    body.push(part(rbox(0.28, 0.03, 0.1, 0.01), WOOD, mat4(0, 0.1, 0)));
    body.push(part(rbox(0.28, 0.08, 0.025, 0.01), WOOD, mat4(0, 0.16, -0.045)));
    body.push(part(rbox(0.03, 0.09, 0.09, 0.01), '#3d4a4f', mat4(-0.11, 0.045, 0)));
    body.push(part(rbox(0.03, 0.09, 0.09, 0.01), '#3d4a4f', mat4(0.11, 0.045, 0)));
  } else {
    // flowers: a planter with blooms in the habit's color
    body.push(part(rbox(0.22, 0.08, 0.12, 0.02), WOOD, mat4(0, 0.04, 0)));
    for (const x of [-0.065, 0, 0.065]) {
      body.push(part(ico(0.035, 0), color, mat4(x, 0.11, 0)));
    }
    body.push(part(ico(0.04, 0), GREENS[0], mat4(0, 0.09, 0.03)));
  }
  return {
    body: mergeGeometries(body),
    glow: glow.length ? mergeGeometries(glow) : null,
    matrix: mat4(dt.x + dt.ox, 0, dt.y + dt.oy, dt.rot),
  };
}

// ---------- Townhouse (era 1): flat roof, parapet, awning ----------
function wallColor(b, shut) {
  const c = new THREE.Color(PALETTE[b.color] || PALETTE[0]);
  return shut ? c.lerp(GREY, 0.45) : c;
}

function townhouseGeometry(b, { shut }) {
  const w = b.style === 'tower' ? 0.66 : 0.84;
  const d = 0.8;
  const fh = 0.4;
  const floors = b.floors + 1;
  const wall = wallColor(b, shut);
  const trim = wall.clone().multiplyScalar(0.84);
  const body = [];
  const glow = [];
  const base = 0.06;
  const top = base + fh * floors;
  body.push(part(rbox(w + 0.08, 0.08, d + 0.08, 0.03), STONE, mat4(0, 0.04, 0)));
  body.push(part(rbox(w, fh * floors, d, 0.04), wall, mat4(0, base + (fh * floors) / 2, 0)));
  for (let f = 1; f < floors; f++) body.push(part(rbox(w + 0.03, 0.03, d + 0.03, 0.01), trim, mat4(0, base + fh * f, 0)));
  // parapet roof
  body.push(part(rbox(w + 0.07, 0.07, d + 0.07, 0.02), STONE, mat4(0, top + 0.035, 0)));
  body.push(part(rbox(w - 0.08, 0.04, d - 0.08, 0.01), '#b9b2a6', mat4(0, top + 0.07, 0)));
  // door + awning
  body.push(part(rbox(0.16, 0.25, 0.04, 0.02), WOOD, mat4(0, base + 0.125, d / 2 + 0.01)));
  body.push(part(rbox(0.3, 0.03, 0.12, 0.01), trim, mat4(0, base + 0.29, d / 2 + 0.06)));
  const win = rbox(0.12, 0.2, 0.03, 0.015);
  for (let f = 0; f < floors; f++) {
    const y = base + fh * f + fh * 0.55;
    for (let face = 0; face < 4; face++) {
      const span = face % 2 === 0 ? w : d;
      const n = f === 0 && face === 0 ? 0 : span > 0.7 ? 2 : 1;
      for (const [x, z, ry] of faceWindows(face, w, d, n)) glow.push(part(win, '#ffffff', mat4(x, y, z, ry)));
    }
  }
  if (b.feature) {
    body.push(part(cyl(0.012, 0.012, 0.34, 4), '#5b4a3f', mat4(w * 0.3, top + 0.24, -d * 0.3)));
    body.push(part(rbox(0.16, 0.1, 0.012, 0.005), trim, mat4(w * 0.3 + 0.08, top + 0.34, -d * 0.3)));
    body.push(part(cyl(0.09, 0.09, 0.14, 10), '#9a8a78', mat4(-w * 0.2, top + 0.17, d * 0.1)));
    body.push(part(cone(0.1, 0.06, 10), '#7d6f60', mat4(-w * 0.2, top + 0.27, d * 0.1)));
  }
  return { body: mergeGeometries(body), glow: mergeGeometries(glow), matrix: mat4(b.x, 0, b.y, (b.turns * Math.PI) / 2) };
}

// ---------- High-rise (era 2): podium, glass bands, setback roof ----------
// Not every tower is the same height: each spot gets a fixed roll, so about one
// in four is a tall tower and about one in ten a supertall, and towers near the
// middle of the city stand a little taller, giving the skyline a peak.
function spotRoll(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}
export function towerFloors(b) {
  const r = spotRoll(b.x, b.y);
  const extra = r < 0.1 ? 11 + Math.round(r * 50) : r < 0.32 ? 4 + Math.round(r * 9) : 0;
  const central = Math.max(0, Math.round((6 - Math.hypot(b.x, b.y)) * 0.7));
  return b.floors * 2 + 4 + extra + central;
}
// How tall a building stands, for the camera to frame it.
export function buildingHeight(b) {
  if (b.era === 2) return 0.26 + 0.3 * towerFloors(b) + 0.4;
  if (b.era === 1) return 0.3 * (b.floors + 1) + 0.5;
  return b.floors * FLOOR_H + (b.feature ? 0.4 : 0) + 0.3;
}
function highRiseGeometry(b, { shut }) {
  const floors = towerFloors(b);
  const supertall = floors >= 18;
  const slim = supertall || b.style === 'tower' || b.style === 'garden';
  const w = supertall ? 0.58 : slim ? 0.62 : 0.76;
  const d = supertall ? 0.58 : slim ? 0.62 : 0.72;
  const fh = 0.3;
  const wall = wallColor(b, shut).lerp(new THREE.Color('#ffffff'), 0.12);
  const body = [];
  const glow = [];
  const podium = 0.26;
  const top = podium + fh * floors;
  body.push(part(rbox(w + 0.14, podium, d + 0.14, 0.04), '#cfc8bc', mat4(0, podium / 2, 0)));
  body.push(part(rbox(w, fh * floors, d, 0.05), wall, mat4(0, podium + (fh * floors) / 2, 0)));
  // glass entrance
  glow.push(part(rbox(0.3, 0.18, 0.03, 0.01), '#ffffff', mat4(0, 0.1, (d + 0.14) / 2 + 0.005)));
  // a band of glass around every floor
  const bandW = rbox(w * 0.86, fh * 0.48, 0.025, 0.01);
  const bandD = rbox(d * 0.86, fh * 0.48, 0.025, 0.01);
  for (let f = 0; f < floors; f++) {
    const y = podium + fh * f + fh * 0.52;
    glow.push(part(bandW, '#ffffff', mat4(0, y, d / 2 + 0.01)));
    glow.push(part(bandW, '#ffffff', mat4(0, y, -d / 2 - 0.01, Math.PI)));
    glow.push(part(bandD, '#ffffff', mat4(w / 2 + 0.01, y, 0, Math.PI / 2)));
    glow.push(part(bandD, '#ffffff', mat4(-w / 2 - 0.01, y, 0, -Math.PI / 2)));
  }
  // setback crown
  body.push(part(rbox(w * 0.7, 0.22, d * 0.7, 0.04), wall.clone().multiplyScalar(0.92), mat4(0, top + 0.11, 0)));
  body.push(part(rbox(w * 0.4, 0.12, d * 0.4, 0.03), '#b9b2a6', mat4(0, top + 0.28, 0)));
  if (supertall) {
    // a slender spire with a beacon on the very top
    body.push(part(cyl(0.014, 0.045, 1.1, 6), '#a9a6a1', mat4(0, top + 0.89, 0)));
    body.push(part(sphere(0.04, 8, 6), '#ff7a5c', mat4(0, top + 1.46, 0)));
  } else if (b.feature) {
    body.push(part(cyl(0.012, 0.03, 0.7, 6), '#8d8a86', mat4(0, top + 0.69, 0)));
    body.push(part(sphere(0.035, 8, 6), '#ff7a5c', mat4(0, top + 1.05, 0)));
  }
  return { body: mergeGeometries(body), glow: mergeGeometries(glow), matrix: mat4(b.x, 0, b.y, (b.turns * Math.PI) / 2) };
}

// ---------- The plot: a floating slab of grass and soil ----------
export function makePlot(size, materials) {
  const span = size * 2 + 1;
  const body = [];
  body.push(part(rbox(span, 0.16, span, 0.08), '#9ddc6a', mat4(0, -0.08, 0)));
  body.push(part(rbox(span - 0.04, 0.42, span - 0.04, 0.06), '#b48c69', mat4(0, -0.36, 0)));
  body.push(part(rbox(span - 0.1, 0.22, span - 0.1, 0.06), '#93704f', mat4(0, -0.66, 0)));
  const m = mesh(body, materials.body);
  m.castShadow = true;
  return m;
}

// ---------- Streets ----------
// Hamlets have paving-stone paths. From village size on, they become asphalt
// roads with sidewalks, lane dashes and proper intersections.
const ROAD_W = 0.56;
export function makeRoads(cells, has, paved, materials) {
  const parts = [];
  const tile = rbox(0.98, 0.04, 0.98, 0.02);
  const m3 = (n) => ((n % 3) + 3) % 3;
  for (const [x, y] of cells) {
    if (!paved) {
      parts.push(part(tile, '#eadfca', mat4(x, 0.01, y)));
      continue;
    }
    parts.push(part(tile, '#d9d5ce', mat4(x, 0.01, y))); // sidewalk
    const vertical = m3(x) === 0 && m3(y) !== 0;
    const horizontal = m3(y) === 0 && m3(x) !== 0;
    const asphalt = '#565a62';
    if (vertical || horizontal) {
      const g = vertical ? rbox(ROAD_W, 0.02, 1.0, 0.005) : rbox(1.0, 0.02, ROAD_W, 0.005);
      parts.push(part(g, asphalt, mat4(x, 0.04, y)));
      const dash = vertical ? rbox(0.035, 0.012, 0.18, 0.004) : rbox(0.18, 0.012, 0.035, 0.004);
      for (const t of [-0.25, 0.25]) parts.push(part(dash, '#f4f1e8', mat4(vertical ? x : x + t, 0.052, vertical ? y + t : y)));
    } else {
      // Intersection: a center square plus an arm toward each connected road.
      parts.push(part(rbox(ROAD_W, 0.02, ROAD_W, 0.005), asphalt, mat4(x, 0.04, y)));
      const arm = 0.5 - ROAD_W / 2 + 0.01;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!has.has(`${x + dx},${y + dy}`)) continue;
        const g = dx ? rbox(arm, 0.02, ROAD_W, 0.005) : rbox(ROAD_W, 0.02, arm, 0.005);
        const off = ROAD_W / 2 + arm / 2 - 0.005;
        parts.push(part(g, asphalt, mat4(x + dx * off, 0.04, y + dy * off)));
      }
    }
  }
  return mesh(parts, materials.body, { shadow: false });
}

// ---------- Landmarks ----------
// Each returns { body, glow } in local space; glow = windows or floodlights.
const L = {
  white: '#f7f4ee', stone: '#e4dccd', brick: '#d9573f', red: '#e8473a', glass: '#ffffff',
  lawn: '#8fdc5a', water: '#5ec8ff', path: '#efe6d4', yellow: '#ffcf33', blue: '#56a8ff',
};

function lawn(body, w = 0.94, d = 0.94) {
  body.push(part(rbox(w, 0.06, d, 0.03), L.lawn, mat4(0, 0.03, 0)));
}
function tree(body, x, z, r = 0.13, i = 0) {
  body.push(part(cyl(0.025, 0.035, 0.18, 6), WOOD, mat4(x, 0.15, z)));
  body.push(part(ico(r, 1), GREENS[i % 3], mat4(x, 0.27 + r * 0.6, z)));
}
function windowsRow(glow, w, d, y, perFace, size = [0.1, 0.13]) {
  const win = rbox(size[0], size[1], 0.03, 0.012);
  for (let face = 0; face < 4; face++) {
    const span = face % 2 === 0 ? w : d;
    for (const [x, z, ry] of faceWindows(face, w, d, Math.max(1, Math.round(span * perFace)))) glow.push(part(win, L.glass, mat4(x, y, z, ry)));
  }
}

const LANDMARK_BUILDERS = {
  park(body) {
    lawn(body);
    body.push(part(rbox(0.94, 0.012, 0.16, 0.005), L.path, mat4(0, 0.066, 0)));
    body.push(part(rbox(0.16, 0.012, 0.94, 0.005), L.path, mat4(0, 0.066, 0)));
    tree(body, -0.26, -0.26, 0.14, 0);
    tree(body, 0.27, -0.24, 0.12, 1);
    tree(body, -0.25, 0.27, 0.11, 2);
    body.push(part(rbox(0.2, 0.03, 0.07, 0.01), WOOD, mat4(0.26, 0.11, 0.25)));
  },
  pond(body) {
    lawn(body);
    body.push(part(cyl(0.3, 0.3, 0.02, 20), L.water, mat4(0.04, 0.07, 0.02)));
    body.push(part(ico(0.06, 0), '#b8b2a8', mat4(-0.24, 0.08, 0.2)));
    body.push(part(ico(0.045, 0), '#a39d93', mat4(0.3, 0.075, -0.18)));
    tree(body, -0.3, -0.3, 0.12, 0);
    tree(body, 0.32, 0.3, 0.1, 2);
  },
  playground(body) {
    body.push(part(rbox(0.94, 0.05, 0.94, 0.03), '#f0d9a8', mat4(0, 0.025, 0)));
    // slide
    body.push(part(rbox(0.14, 0.24, 0.14, 0.02), L.red, mat4(-0.2, 0.17, -0.1)));
    body.push(part(rbox(0.1, 0.02, 0.36, 0.01), L.yellow, mat4(-0.2, 0.17, 0.12, 0, -0.55)));
    // swings
    for (const x of [0.08, 0.38]) body.push(part(cyl(0.012, 0.012, 0.3, 4), L.blue, mat4(x, 0.2, 0.2)));
    body.push(part(cyl(0.012, 0.012, 0.32, 4), L.blue, mat4(0.23, 0.35, 0.2, 0, 0, Math.PI / 2)));
    tree(body, 0.3, -0.3, 0.12, 1);
  },
  school(body, glow) {
    body.push(part(rbox(0.9, 0.06, 0.9, 0.03), '#ece4d4', mat4(0, 0.03, 0)));
    body.push(part(rbox(0.84, 0.66, 0.5, 0.04), L.yellow, mat4(0, 0.39, -0.12)));
    body.push(part(gable(0.92, 0.26, 0.56), ROOFS[1], mat4(0, 0.72, -0.12)));
    body.push(part(rbox(0.16, 0.22, 0.04, 0.02), WOOD, mat4(0, 0.17, 0.14)));
    windowsRow(glow, 0.84, 0.5, 0.26, 3);
    windowsRow(glow, 0.84, 0.5, 0.54, 3);
    for (const g of glow) g.translate(0, 0, -0.12);
    body.push(part(cyl(0.01, 0.01, 0.6, 4), '#8d8a86', mat4(0.36, 0.36, 0.34)));
    body.push(part(rbox(0.16, 0.1, 0.01, 0.004), L.red, mat4(0.44, 0.6, 0.34)));
  },
  plaza(body) {
    body.push(part(rbox(0.94, 0.05, 0.94, 0.03), L.stone, mat4(0, 0.025, 0)));
    body.push(part(cyl(0.26, 0.28, 0.1, 20), '#cfc6b6', mat4(0, 0.1, 0)));
    body.push(part(cyl(0.22, 0.22, 0.02, 20), L.water, mat4(0, 0.15, 0)));
    body.push(part(cyl(0.04, 0.05, 0.22, 10), '#cfc6b6', mat4(0, 0.26, 0)));
    body.push(part(sphere(0.06, 10, 8), L.water, mat4(0, 0.39, 0)));
    for (const [x, z] of [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36]]) tree(body, x, z, 0.08, 1);
  },
  market(body) {
    body.push(part(rbox(0.92, 0.05, 0.92, 0.03), L.stone, mat4(0, 0.025, 0)));
    for (const [x, z] of [[-0.38, -0.38], [0.38, -0.38], [-0.38, 0.38], [0.38, 0.38]]) body.push(part(cyl(0.03, 0.03, 0.42, 6), L.white, mat4(x, 0.26, z)));
    body.push(part(pyramid(0.98, 0.26), ROOFS[0], mat4(0, 0.47, 0)));
    const awnings = [L.red, L.yellow, L.blue, '#3fcf9e'];
    awnings.forEach((c, i) => {
      const x = -0.24 + (i % 2) * 0.48;
      const z = -0.18 + Math.floor(i / 2) * 0.36;
      body.push(part(rbox(0.26, 0.12, 0.16, 0.02), WOOD, mat4(x, 0.11, z)));
      body.push(part(rbox(0.3, 0.025, 0.2, 0.01), c, mat4(x, 0.22, z)));
    });
  },
  hospital(body, glow) {
    body.push(part(rbox(1.9, 0.06, 1.9, 0.04), '#ece8e0', mat4(0, 0.03, 0)));
    body.push(part(rbox(1.5, 1.5, 1.0, 0.05), L.white, mat4(0, 0.81, -0.2)));
    body.push(part(rbox(0.9, 0.5, 0.5, 0.04), L.white, mat4(-0.2, 0.31, 0.55)));
    for (let f = 0; f < 4; f++) windowsRow(glow, 1.5, 1.0, 0.3 + f * 0.33, 6);
    for (const g of glow) g.translate(0, 0, -0.2);
    body.push(part(rbox(0.5, 0.04, 0.25, 0.01), '#5ec8ff', mat4(-0.2, 0.6, 0.9)));
    // red cross on the roof + helipad
    body.push(part(rbox(0.3, 0.04, 0.09, 0.01), L.red, mat4(-0.35, 1.58, -0.2)));
    body.push(part(rbox(0.09, 0.04, 0.3, 0.01), L.red, mat4(-0.35, 1.58, -0.2)));
    body.push(part(cyl(0.24, 0.24, 0.03, 24), '#7e848c', mat4(0.35, 1.57, -0.2)));
    body.push(part(rbox(0.04, 0.035, 0.2, 0.01), L.white, mat4(0.29, 1.59, -0.2)));
    body.push(part(rbox(0.04, 0.035, 0.2, 0.01), L.white, mat4(0.41, 1.59, -0.2)));
    body.push(part(rbox(0.12, 0.035, 0.04, 0.01), L.white, mat4(0.35, 1.59, -0.2)));
    tree(body, 0.65, 0.65, 0.12, 0);
    tree(body, 0.4, 0.75, 0.1, 1);
  },
  library(body, glow) {
    body.push(part(rbox(0.9, 0.1, 0.8, 0.03), L.stone, mat4(0, 0.05, 0)));
    body.push(part(rbox(0.78, 0.5, 0.56, 0.03), L.stone, mat4(0, 0.35, -0.08)));
    for (let i = 0; i < 5; i++) body.push(part(cyl(0.03, 0.03, 0.44, 8), L.white, mat4(-0.3 + i * 0.15, 0.32, 0.26)));
    body.push(part(rbox(0.84, 0.06, 0.24, 0.02), L.white, mat4(0, 0.57, 0.18)));
    body.push(part(gable(0.86, 0.18, 0.78), '#cbbfa8', mat4(0, 0.6, -0.02)));
    windowsRow(glow, 0.78, 0.56, 0.36, 2, [0.08, 0.22]);
    for (const g of glow) g.translate(0, 0, -0.08);
  },
  firestation(body, glow) {
    body.push(part(rbox(0.9, 0.06, 0.9, 0.03), '#e4ded3', mat4(0, 0.03, 0)));
    body.push(part(rbox(0.7, 0.56, 0.62, 0.04), L.brick, mat4(-0.06, 0.34, -0.06)));
    for (const x of [-0.22, 0.1]) body.push(part(rbox(0.24, 0.3, 0.03, 0.02), L.white, mat4(x, 0.21, 0.26)));
    body.push(part(rbox(0.16, 0.9, 0.16, 0.03), L.brick, mat4(0.34, 0.51, -0.28)));
    body.push(part(pyramid(0.22, 0.14), '#7e848c', mat4(0.34, 0.96, -0.28)));
    body.push(part(rbox(0.72, 0.05, 0.64, 0.02), '#b84330', mat4(-0.06, 0.645, -0.06)));
    windowsRow(glow, 0.7, 0.62, 0.48, 2);
    for (const g of glow) g.translate(-0.06, 0, -0.06);
  },
  townhall(body, glow) {
    body.push(part(rbox(0.92, 0.08, 0.92, 0.03), L.stone, mat4(0, 0.04, 0)));
    body.push(part(rbox(0.84, 0.5, 0.6, 0.03), '#f1e6d2', mat4(0, 0.33, -0.06)));
    body.push(part(gable(0.9, 0.2, 0.66), '#5c7a8a', mat4(0, 0.58, -0.06)));
    body.push(part(rbox(0.24, 0.5, 0.24, 0.02), '#f1e6d2', mat4(0, 0.95, -0.06)));
    body.push(part(cyl(0.08, 0.08, 0.02, 16), L.white, mat4(0, 1.02, 0.07, 0, Math.PI / 2)));
    body.push(part(pyramid(0.3, 0.3), '#5c7a8a', mat4(0, 1.2, -0.06)));
    body.push(part(rbox(0.2, 0.26, 0.04, 0.02), WOOD, mat4(0, 0.21, 0.25)));
    windowsRow(glow, 0.84, 0.6, 0.36, 3, [0.09, 0.18]);
    for (const g of glow) g.translate(0, 0, -0.06);
  },
  stadium(body, glow) {
    body.push(part(rbox(1.92, 0.06, 1.92, 0.04), '#d9d5ce', mat4(0, 0.03, 0)));
    body.push(part(rbox(1.2, 0.08, 0.8, 0.02), '#4fc457', mat4(0, 0.1, 0)));
    for (const z of [-0.2, 0.2]) body.push(part(rbox(1.1, 0.01, 0.015, 0.004), L.white, mat4(0, 0.145, z)));
    body.push(part(rbox(0.015, 0.01, 0.76, 0.004), L.white, mat4(0, 0.145, 0)));
    // two tiers of stands all the way round
    const N = 28;
    for (let tier = 0; tier < 2; tier++) {
      const rx = 0.74 + tier * 0.14;
      const rz = 0.52 + tier * 0.14;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        const seat = tier === 0 ? (i % 2 ? L.blue : L.white) : (i % 2 ? L.red : L.white);
        body.push(part(rbox(0.2, 0.16 + tier * 0.14, 0.13, 0.02), seat, mat4(Math.cos(a) * rx, 0.14 + tier * 0.07, Math.sin(a) * rz, -a + Math.PI / 2)));
      }
    }
    // floodlights
    for (const [x, z] of [[-0.86, -0.86], [0.86, -0.86], [-0.86, 0.86], [0.86, 0.86]]) {
      body.push(part(cyl(0.015, 0.02, 0.9, 6), '#8d8a86', mat4(x, 0.5, z)));
      glow.push(part(rbox(0.14, 0.08, 0.04, 0.01), L.glass, mat4(x, 0.97, z, Math.atan2(-x, -z))));
    }
  },
  museum(body, glow) {
    body.push(part(rbox(1.9, 0.08, 1.9, 0.04), L.stone, mat4(0, 0.04, 0)));
    body.push(part(rbox(1.5, 0.56, 1.1, 0.04), L.white, mat4(0, 0.36, -0.1)));
    for (let i = 0; i < 8; i++) body.push(part(cyl(0.035, 0.035, 0.5, 8), L.white, mat4(-0.6 + i * 0.17, 0.33, 0.52)));
    body.push(part(rbox(1.5, 0.08, 0.2, 0.02), L.stone, mat4(0, 0.62, 0.48)));
    body.push(part(cyl(0.34, 0.36, 0.14, 24), L.stone, mat4(0, 0.71, -0.1)));
    glow.push(part(cached('dome', () => new THREE.SphereGeometry(0.32, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2)), L.glass, mat4(0, 0.78, -0.1)));
    windowsRow(glow, 1.5, 1.1, 0.36, 4, [0.08, 0.22]);
    for (const g of glow.slice(1)) g.translate(0, 0, -0.1);
    tree(body, -0.75, 0.75, 0.11, 0);
    tree(body, 0.75, 0.75, 0.11, 2);
  },
  centralpark(body) {
    body.push(part(rbox(1.92, 0.06, 1.92, 0.04), L.lawn, mat4(0, 0.03, 0)));
    body.push(part(cyl(0.44, 0.44, 0.02, 28), L.water, mat4(0.25, 0.07, 0.25)));
    body.push(part(rbox(1.9, 0.012, 0.14, 0.005), L.path, mat4(0, 0.066, -0.45)));
    body.push(part(rbox(0.14, 0.012, 1.9, 0.005), L.path, mat4(-0.45, 0.066, 0)));
    const spots = [[-0.75, -0.75], [-0.2, -0.8], [0.4, -0.75], [0.8, -0.2], [-0.8, -0.1], [-0.8, 0.5], [-0.2, 0.8], [0.8, 0.8], [0.1, -0.1]];
    spots.forEach(([x, z], i) => tree(body, x, z, 0.12 + (i % 3) * 0.02, i));
    body.push(part(cyl(0.1, 0.12, 0.14, 10), L.white, mat4(0.25, 0.13, 0.25)));
  },
  arena(body, glow) {
    body.push(part(rbox(1.92, 0.06, 1.92, 0.04), '#d9d5ce', mat4(0, 0.03, 0)));
    body.push(part(cyl(0.86, 0.9, 0.5, 32), '#e8e4dc', mat4(0, 0.31, 0)));
    body.push(part(cyl(0.88, 0.88, 0.08, 32), L.blue, mat4(0, 0.45, 0)));
    glow.push(part(cached('arenaRoof', () => new THREE.SphereGeometry(0.8, 32, 10, 0, Math.PI * 2, 0, Math.PI / 4)), L.glass, mat4(0, 0, 0).premultiply(new THREE.Matrix4().makeScale(1, 0.5, 1)).premultiply(mat4(0, 0.36, 0))));
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      glow.push(part(rbox(0.12, 0.12, 0.03, 0.01), L.glass, mat4(Math.cos(a) * 0.885, 0.26, Math.sin(a) * 0.885, -a + Math.PI / 2)));
    }
  },
};

export function landmarkGeometry(l) {
  const body = [];
  const glow = [];
  (LANDMARK_BUILDERS[l.kind] || LANDMARK_BUILDERS.park)(body, glow);
  return {
    body: mergeGeometries(body),
    glow: glow.length ? mergeGeometries(glow) : null,
    matrix: mat4(l.x, 0, l.y, (l.turns * Math.PI) / 2),
  };
}

// A lone sapling on the empty plot, waiting for the first habit.
export function makeSapling(materials) {
  const body = [];
  body.push(part(cyl(0.02, 0.03, 0.22, 6), WOOD, mat4(0, 0.11, 0)));
  body.push(part(ico(0.12, 1), GREENS[0], mat4(0, 0.28, 0)));
  body.push(part(ico(0.08, 1), GREENS[1], mat4(0.08, 0.22, 0.04)));
  return mesh(body, materials.body);
}

// ---------- Birds ----------
export function makeBird(materials) {
  const body = [];
  body.push(part(rbox(0.16, 0.012, 0.05, 0.005), '#5d6673', mat4(-0.07, 0, 0, 0, 0, 0.35)));
  body.push(part(rbox(0.16, 0.012, 0.05, 0.005), '#5d6673', mat4(0.07, 0, 0, 0, 0, -0.35)));
  return mesh(body, materials.body, { shadow: false });
}
