// Little people, cars and buses moving along the town's streets.
// Each type is one InstancedMesh, so a busy city is still only a few draw calls.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const SHIRTS = ['#ff6a4d', '#56a8ff', '#ffcf33', '#3fcf9e', '#a87bff', '#ff6fae', '#ffffff', '#2f3640', '#ffa23d'];
const SKIN = ['#f6d3b3', '#e0ac85', '#c68863', '#8d5a3c', '#f1c7a1'];
const CARS = ['#ff4d4d', '#56a8ff', '#ffffff', '#ffcf33', '#2f3640', '#3fcf9e', '#c9ced6'];
const BUSES = ['#ffb020', '#ff6a4d'];

function painted(geo, color, matrix) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal') g.deleteAttribute(n);
  if (matrix) g.applyMatrix4(matrix);
  const c = new THREE.Color(color);
  const arr = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < arr.length; i += 3) c.toArray(arr, i);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}
const at = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);

// White parts take the instance color; dark parts (wheels, windows) stay dark.
function personBody() {
  return mergeGeometries([
    painted(new RoundedBoxGeometry(0.05, 0.075, 0.035, 2, 0.015), '#ffffff', at(0, 0.075, 0)),
    painted(new RoundedBoxGeometry(0.045, 0.04, 0.03, 2, 0.01), '#3b4049', at(0, 0.02, 0)),
  ]);
}
const personHead = () => painted(new THREE.SphereGeometry(0.022, 8, 6), '#ffffff', at(0, 0.135, 0));

function car() {
  const wheel = new THREE.CylinderGeometry(0.025, 0.025, 0.02, 8).rotateZ(Math.PI / 2);
  return mergeGeometries([
    painted(new RoundedBoxGeometry(0.13, 0.06, 0.26, 2, 0.02), '#ffffff', at(0, 0.055, 0)),
    painted(new RoundedBoxGeometry(0.11, 0.05, 0.13, 2, 0.02), '#ffffff', at(0, 0.1, -0.01)),
    painted(new RoundedBoxGeometry(0.115, 0.03, 0.12, 2, 0.01), '#2c3440', at(0, 0.105, -0.01)),
    ...[[-0.06, 0.08], [0.06, 0.08], [-0.06, -0.08], [0.06, -0.08]].map(([x, z]) => painted(wheel, '#222222', at(x, 0.025, z))),
  ]);
}

function bus() {
  const wheel = new THREE.CylinderGeometry(0.03, 0.03, 0.02, 8).rotateZ(Math.PI / 2);
  return mergeGeometries([
    painted(new RoundedBoxGeometry(0.15, 0.13, 0.46, 2, 0.025), '#ffffff', at(0, 0.095, 0)),
    painted(new RoundedBoxGeometry(0.155, 0.04, 0.4, 2, 0.01), '#2c3440', at(0, 0.12, 0)),
    ...[[-0.07, 0.15], [0.07, 0.15], [-0.07, -0.15], [0.07, -0.15]].map(([x, z]) => painted(wheel, '#222222', at(x, 0.03, z))),
  ]);
}

const KINDS = {
  person: { speed: 0.32, lane: 0.38, max: 120 },
  car: { speed: 1.1, lane: 0.13, max: 40 },
  bus: { speed: 0.75, lane: 0.13, max: 8 },
};

export function createAgents(scene, material) {
  const meshes = {
    person: new THREE.InstancedMesh(personBody(), material, KINDS.person.max),
    head: new THREE.InstancedMesh(personHead(), material, KINDS.person.max),
    car: new THREE.InstancedMesh(car(), material, KINDS.car.max),
    bus: new THREE.InstancedMesh(bus(), material, KINDS.bus.max),
  };
  for (const m of Object.values(meshes)) {
    m.count = 0;
    m.frustumCulled = false;
    scene.add(m);
  }
  const agents = { person: [], car: [], bus: [] };
  let roads = new Set();
  let cells = [];
  let elevated = 0.05; // height of road surface
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  const neighbors = (x, y) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [x + dx, y + dy]).filter(([a, b]) => roads.has(`${a},${b}`));

  function spawn(kind, i) {
    const [x, y] = cells[Math.floor(Math.random() * cells.length)];
    const next = neighbors(x, y);
    const to = next.length ? next[Math.floor(Math.random() * next.length)] : [x, y];
    const a = { from: [x, y], to, t: Math.random(), speed: KINDS[kind].speed * (0.8 + Math.random() * 0.4), side: Math.random() < 0.5 ? -1 : 1, phase: Math.random() * 10 };
    if (kind === 'person') {
      meshes.person.setColorAt(i, color.set(SHIRTS[i % SHIRTS.length]));
      meshes.head.setColorAt(i, color.set(SKIN[(i * 7) % SKIN.length]));
    } else meshes[kind].setColorAt(i, color.set((kind === 'car' ? CARS : BUSES)[i % (kind === 'car' ? CARS.length : BUSES.length)]));
    return a;
  }

  function setRoads(pathCells, counts) {
    cells = pathCells;
    roads = new Set(pathCells.map(([x, y]) => `${x},${y}`));
    for (const kind of Object.keys(agents)) {
      const want = cells.length ? Math.min(KINDS[kind].max, counts[kind] || 0) : 0;
      const list = agents[kind];
      // Drop agents standing on roads that no longer exist.
      for (let i = 0; i < list.length; i++) if (!roads.has(list[i].from.join(','))) list[i] = spawn(kind, i);
      while (list.length < want) list.push(spawn(kind, list.length));
      list.length = want;
      if (kind === 'person') meshes.person.count = meshes.head.count = want;
      else meshes[kind].count = want;
      for (const m of Object.values(meshes)) if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  function step(dt, time) {
    for (const kind of Object.keys(agents)) {
      const list = agents[kind];
      const { lane } = KINDS[kind];
      list.forEach((a, i) => {
        a.t += a.speed * dt;
        while (a.t >= 1) {
          a.t -= 1;
          const [x, y] = a.to;
          const back = a.from;
          let options = neighbors(x, y).filter(([nx, ny]) => nx !== back[0] || ny !== back[1]);
          if (!options.length) options = [back];
          a.from = [x, y];
          a.to = options[Math.floor(Math.random() * options.length)];
        }
        const dx = a.to[0] - a.from[0];
        const dz = a.to[1] - a.from[1];
        // People keep to one sidewalk; vehicles drive in the lane on their right.
        const off = kind === 'person' ? a.side * lane : lane;
        const px = a.from[0] + dx * a.t - dz * off;
        const pz = a.from[1] + dz * a.t + dx * off;
        const bob = kind === 'person' ? Math.abs(Math.sin(time * 9 + a.phase)) * 0.012 : 0;
        dummy.position.set(px, elevated + bob, pz);
        dummy.rotation.set(0, Math.atan2(dx, dz), 0);
        dummy.updateMatrix();
        if (kind === 'person') {
          meshes.person.setMatrixAt(i, dummy.matrix);
          meshes.head.setMatrixAt(i, dummy.matrix);
        } else meshes[kind].setMatrixAt(i, dummy.matrix);
      });
    }
    for (const m of Object.values(meshes)) m.instanceMatrix.needsUpdate = true;
  }

  const active = () => cells.length > 0 && (agents.person.length || agents.car.length || agents.bus.length);
  return { setRoads, step, active };
}
