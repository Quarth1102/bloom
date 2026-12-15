// Shapes for the town, all built from simple primitives in code (no model files).
// Each object merges its parts into one mesh with vertex colors, plus one small
// "glow" mesh (windows or lamp bulbs) whose material switches for day/night.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE } from '../habits.js';

export const FLOOR_H = 0.42;
const ROOFS = ['#e9785b', '#d9674f', '#ef8f62', '#cf6a50'];
const STONE = '#d6cdbd';
const WOOD = '#8a5c3b';
const GREENS = ['#7cc576', '#8fd27f', '#6bb86a'];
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
    body.push(part(rbox(w - 0.06, 0.06, d - 0.06, 0.03), '#9ccf7f', mat4(0, top + 0.09, 0)));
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

// ---------- Land ----------
const LAND = {
  street: '#ece2cf',
  lot: '#e2d6bf',
  grass: '#bfe0a0',
  sand: '#f3e3c3',
  cliff: '#c4b59a',
};

// cells: the tiles to build; has: every land cell in the town (for finding edges).
export function makeLand(cells, has, occupied, isStreet, materials) {
  const top = [];
  const under = [];
  const foam = [];
  const tile = rbox(0.98, 0.3, 0.98, 0.07);
  const cliff = rbox(1.02, 0.5, 1.02, 0.08);
  const halo = cached('halo', () => new THREE.BoxGeometry(1.5, 0.02, 1.5));
  for (const [x, y] of cells) {
    const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !has.has(`${x + dx},${y + dy}`));
    let color = LAND.grass;
    if (occupied.has(`${x},${y}`)) color = LAND.lot;
    else if (edge) color = LAND.sand;
    else if (isStreet(x, y)) color = LAND.street;
    top.push(part(tile, color, mat4(x, -0.15, y)));
    under.push(part(cliff, LAND.cliff, mat4(x, -0.48, y)));
    if (edge) foam.push(part(halo, '#ffffff', mat4(x, -0.29, y)));
  }
  const group = new THREE.Group();
  const t = mesh(top, materials.body, { shadow: false });
  const u = mesh(under, materials.body, { shadow: false });
  group.add(t, u);
  if (foam.length) {
    const f = new THREE.Mesh(mergeGeometries(foam), materials.foam);
    group.add(f);
  }
  return group;
}

// ---------- Dock (shown before the first building) ----------
export function makeDock(materials) {
  const body = [];
  for (let i = 0; i < 4; i++) {
    body.push(part(rbox(0.5, 0.05, 0.16, 0.02), '#b7835a', mat4(0, 0.03, 1.55 + i * 0.19)));
  }
  for (const [x, z] of [[-0.2, 1.6], [0.2, 1.6], [-0.2, 2.1], [0.2, 2.1]]) {
    body.push(part(cyl(0.04, 0.04, 0.5, 6), WOOD, mat4(x, -0.2, z)));
  }
  return mesh(body, materials.body);
}

// ---------- Birds ----------
export function makeBird(materials) {
  const body = [];
  body.push(part(rbox(0.16, 0.012, 0.05, 0.005), '#ffffff', mat4(-0.07, 0, 0, 0, 0, 0.35)));
  body.push(part(rbox(0.16, 0.012, 0.05, 0.005), '#ffffff', mat4(0.07, 0, 0, 0, 0, -0.35)));
  return mesh(body, materials.body, { shadow: false });
}
