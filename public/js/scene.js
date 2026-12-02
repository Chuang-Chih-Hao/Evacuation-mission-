import * as T from '/vendor/three.module.js';
import {
  buildings,
  ROADS,
  STATIONS,
  COLORS,
  HELI_HEIGHT,
  SHUTTLE_HEIGHT,
  route,
  dist,
} from './world.js';
const TAU = 2 * Math.PI,
  box = new T.BoxGeometry(1, 1, 1),
  round = new T.CylinderGeometry(1, 1, 1, 12),
  cone = new T.ConeGeometry(1, 1, 7),
  sphere = new T.IcosahedronGeometry(1, 0);
const palette = [
  '#c18e78',
  '#8ba99d',
  '#b6af89',
  '#e6c6a0',
  '#8ca4b1',
  '#c59d92',
];
const colorMat = new Map();
function mat(c) {
  if (!colorMat.has(c))
    colorMat.set(
      c,
      new T.MeshStandardMaterial({
        color: c,
        flatShading: true,
        roughness: 0.93,
      }),
    );
  return colorMat.get(c);
}
function shape(parent, g, c, x, y, z, w, h, d, rz = 0, rx = 0) {
  const m = new T.Mesh(g, mat(c));
  m.position.set(x, y, z);
  m.scale.set(w, h, d);
  m.rotation.set(rx, 0, rz);
  parent.add(m);
  return m;
}
function label(text, color, scale = 1) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = '#163335';
  g.fillRect(8, 10, 496, 76);
  g.fillStyle = color;
  g.fillRect(8, 10, 10, 76);
  g.font = 'bold 47px system-ui,sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 256, 48, 465);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  const s = new T.Sprite(
    new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }),
  );
  s.scale.set(8 * scale, 1.5 * scale, 1);
  return s;
}
function actor(color, avatar) {
  const g = new T.Group(),
    body = new T.Group();
  g.add(body);
  shape(g, round, '#59685b', 0, 0.025, 0, 0.64, 0.03, 0.46);
  const legs = [-1, 1].map((sign) =>
    shape(body, box, '#344454', sign * 0.22, 0.43, 0, 0.32, 0.85, 0.36),
  );
  shape(body, box, color, 0, 1.23, 0, 0.91, 0.93, 0.59);
  shape(body, box, '#ffe7ae', 0, 1.3, 0.31, 0.89, 0.14, 0.04);
  shape(body, box, '#32585b', 0, 1.28, -0.36, 0.58, 0.66, 0.32);
  shape(
    body,
    box,
    ['#dba885', '#b9805c', '#e0ae8b', '#b88f76'][avatar] || '#deb190',
    0,
    2,
    0,
    0.57,
    0.56,
    0.54,
  );
  shape(body, round, color, 0, 2.29, 0.01, 0.43, 0.18, 0.42);
  if (avatar === 1)
    shape(body, box, '#e6c78b', 0, 2.34, 0.33, 0.57, 0.08, 0.36);
  if (avatar === 2)
    shape(body, box, '#698583', 0, 1.25, -0.55, 0.74, 0.74, 0.33);
  if (avatar === 3) shape(body, box, '#f5e9c8', 0, 2.38, 0, 0.16, 0.08, 0.8);
  shape(body, box, '#293c41', 0, 2.05, 0.28, 0.44, 0.11, 0.035);
  for (const side of [-1, 1])
    shape(
      body,
      box,
      color,
      0.56 * side,
      1.19,
      0.02,
      0.21,
      0.72,
      0.32,
      side * 0.08,
    );
  return { g, body, legs, vehicle: '', rig: null, color };
}
function vehicle(id, c) {
  const g = new T.Group();
  const b = (col, x, y, z, w, h, d) => shape(g, box, col, x, y, z, w, h, d);
  const wheel = (x, z, r = 0.48) =>
    shape(g, round, '#293a42', x, r, z, r, 0.22, r, Math.PI / 2);
  if (id === 'bike' || id === 'scooter') {
    const bike = id === 'bike';
    for (const z of [-0.85, 0.85]) wheel(0, z, bike ? 0.51 : 0.32);
    b(c, 0, 0.55, 0, 0.22, 0.22, 1.7);
    b(c, 0, 0.97, 0.7, 0.16, 0.94, 0.16);
    b('#304347', 0, 1.45, 0.72, 0.94, 0.13, 0.12);
    if (bike) {
      for (const [z, angle] of [
        [-0.47, -0.75],
        [0.32, 0.65],
      ])
        shape(g, box, c, 0, 0.76, z, 0.13, 0.84, 0.13, 0, angle);
      b(c, 0, 0.86, -0.15, 0.16, 0.62, 0.2);
      b('#343944', 0, 1.22, -0.22, 0.55, 0.15, 0.4);
    }
  } else if (id === 'heli') {
    shape(g, sphere, '#e4b34c', 0, 1.35, 0.2, 1.3, 1.05, 2.1);
    shape(g, sphere, '#83d6d6', 0, 1.5, 1.16, 1.05, 0.75, 1);
    b(c, 0, 1.45, -1.95, 0.35, 0.39, 2.4);
    b(c, 0, 1.9, -3, 0.2, 1, 0.72);
    b('#34454c', 0, 2.5, 0, 0.15, 0.55, 0.15);
    g.userData.rotor = b('#283e43', 0, 2.85, 0, 6.6, 0.09, 0.23);
    for (const x of [-0.85, 0.85]) b('#43555b', x, 0.47, 0.1, 0.12, 0.14, 2.7);
  } else {
    const len = id === 'bus' ? 4.8 : id === 'van' ? 3.9 : 3.1;
    b(
      id === 'bus' ? '#f0aa36' : id === 'van' ? '#e7e4cb' : c,
      0,
      0.83,
      0,
      1.8,
      0.93,
      len,
    );
    b('#557e83', 0, 1.6, -0.15, 1.54, 0.7, len * 0.62);
    b(id === 'van' ? '#ed7f4c' : c, 0, 2, -0.16, 1.68, 0.15, len * 0.66);
    for (const x of [-0.92, 0.92])
      for (const z of [-len * 0.3, len * 0.3]) wheel(x, z);
    for (const x of [-0.65, 0.65])
      b('#ffecae', x, 0.9, len * 0.5, 0.34, 0.2, 0.05);
    if (id === 'van') {
      b('#e8804d', 0, 2.17, 0, 0.68, 0.25, 0.3);
      b('#e17650', 0, 1, -len * 0.505, 0.9, 0.21, 0.04);
    }
  }
  return g;
}
function staticCity(scene, overview) {
  const groups = new Map(),
    dummy = new T.Object3D();
  function add(geom, col, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    const key = geom.uuid + '|' + col;
    if (!groups.has(key)) groups.set(key, { geom, col, ms: [] });
    dummy.position.set(x, y, z);
    dummy.rotation.set(rx, ry, rz);
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    groups.get(key).ms.push(dummy.matrix.clone());
  }
  const b = (...v) => add(box, ...v);
  b('#5795a1', 0, -3.5, 0, 560, 2, 560);
  b('#bc936a', 0, -1.65, 0, 142, 3.3, 143);
  b('#8fa675', 0, 0.01, 0, 137, 0.24, 137);
  for (const x of ROADS)
    for (const z of ROADS) {
      if (Math.abs(x) < 40 && Math.abs(z) < 65) {
        for (let k = -2; k <= 2; k++)
          b('#c5c8b3', x + k * 1.1, 0.313, z + 5, 0.66, 0.026, 1.55);
      }
      const lx = x + 4.6,
        lz = z - 4.55;
      b('#5d6968', lx, 2.15, lz, 0.16, 4.2, 0.16);
      b('#657673', lx - 0.58, 4.19, lz, 1.3, 0.13, 0.17);
      b('#ffe4a6', lx - 1, 4.05, lz, 0.66, 0.13, 0.4);
    }
  for (const q of ROADS) {
    b('#566466', q, 0.18, 0, 7.5, 0.16, 134);
    b('#566466', 0, 0.19, q, 134, 0.16, 7.5);
    for (let u = -64; u <= 64; u += 5) {
      if (ROADS.some((v) => Math.abs(v - u) < 5)) continue;
      b('#eacda0', q, 0.31, u, 0.15, 0.03, 1.8);
      b('#eacda0', u, 0.32, q, 1.8, 0.03, 0.15);
    }
  }
  b('#508e97', 0, 0.47, 15, 137, 0.4, 12);
  for (const x of [-60, 0, 60]) {
    b('#827f76', x, 0.79, 15, 9, 0.6, 14);
    for (const side of [-4.2, 4.2]) {
      b('#e5b06e', x + side, 1.55, 15, 0.22, 0.22, 14);
      for (const z of [9, 13, 17, 21])
        b('#d3ad7f', x + side, 1.14, z, 0.22, 0.9, 0.22);
    }
  }
  for (const a of buildings) {
    b('#a69c87', a.x, 0.2, a.z, a.w + 1, 0.4, a.d + 1);
    b(palette[a.tone], a.x, a.h / 2 + 0.36, a.z, a.w, a.h, a.d);
    b('#e1c597', a.x, a.h + 0.48, a.z, a.w + 0.6, 0.5, a.d + 0.6);
    b('#7d8a87', a.x + 1, a.h + 1.04, a.z - 2, 2.3, 0.8, 2.9);
    for (let h = 2; h < a.h; h += 3.1)
      for (let k = -1; k <= 1; k++) {
        for (const f of [-1, 1]) {
          b(
            (k + a.tone) % 3 === 0 ? '#eed7a0' : '#4d6c74',
            a.x + k * 2.25,
            h,
            a.z + f * (a.d / 2 + 0.03),
            1.35,
            1.25,
            0.07,
          );
          b(
            '#56777b',
            a.x + f * (a.w / 2 + 0.025),
            h,
            a.z + k * 3.5,
            0.07,
            1.2,
            1.45,
          );
        }
      }
  }
  for (let i = 0; i < 100; i++) {
    const x = Math.sin(i * 132.61) * 66,
      z = Math.cos(i * 79.41) * 66;
    if (
      ROADS.some((t) => Math.abs(x - t) < 5 || Math.abs(z - t) < 5) ||
      Math.abs(z - 15) < 7 ||
      buildings.some(
        (a) =>
          Math.abs(a.x - x) < a.w / 2 + 1 && Math.abs(a.z - z) < a.d / 2 + 1,
      )
    )
      continue;
    const h = 2 + (i % 4) * 0.5;
    b('#89684c', x, h / 2, z, 0.55, h, 0.55);
    add(
      sphere,
      ['#688e68', '#799a68', '#558477'][i % 3],
      x,
      h + 1.1,
      z,
      2.4,
      2.8,
      2.2,
    );
  }
  // Sea wall and container quay at the southern waterfront.
  for (let i = -5; i <= 5; i++) {
    b('#a38e72', i * 9, 0.32, 66, 8.7, 0.7, 2.7);
    b('#596965', i * 9, 1.12, 65.3, 0.4, 1.4, 0.4);
  }
  for (let i = 0; i < 11; i++) {
    const cx = -51 + (i % 4) * 4,
      cz = 43 + Math.floor(i / 4) * 3.3;
    b(['#c37a55', '#6d9391', '#d3ae70'][i % 3], cx, 1.25, cz, 3.7, 2.3, 2.65);
  }
  for (let i = 0; i < 9; i++) {
    const xx = -46 + i * 3;
    add(sphere, '#718b65', xx, 0.45, -47 + Math.sin(i) * 2, 1.5, 0.7, 1.4);
  }
  for (let i = 0; i < 26; i++) {
    const a = (i * TAU) / 26,
      r = 133 + (i % 4) * 14;
    add(
      cone,
      ['#9baeb0', '#76989b', '#93a392'][i % 3],
      Math.sin(a) * r,
      -3,
      Math.cos(a) * r,
      16 + (i % 4) * 5,
      16 + (i % 5) * 6,
      21,
      0,
      a,
    );
  }
  // Recognisable facilities beside each beacon.
  for (const s of STATIONS) {
    const x = s.x,
      z = s.z,
      c = s.color,
      side = x > 0 ? -1 : 1;
    add(round, '#485f60', x, 0.46, z, 1.6, 0.35, 1.6);
    add(round, c, x, 0.65, z, 1.4, 0.07, 1.4);
    if (s.id === 'base') {
      add(round, '#42766f', x, 0.5, z, 5, 0.45, 5);
      for (const a of [-1.25, 1.25])
        b('#fff5c9', x + a, 0.75, z, 0.58, 0.05, 3.6);
      b('#fff5c9', x, 0.76, z, 2.5, 0.05, 0.57);
    }
    if (s.id === 'bus' || s.id === 'fuel' || s.id === 'power') {
      b(c, x + side * 3, 3.35, z, 5, 0.45, 3);
      for (const a of [-1.7, 1.7])
        b('#446066', x + side * 3 + a, 1.7, z, 0.22, 3.2, 0.22);
      b('#eecb96', x + side * 3, 1, z, 2.5, 0.25, 0.8);
    }
    if (['depot', 'garage', 'workshop', 'rescue'].includes(s.id)) {
      for (let i = 0; i < 3; i++) {
        b(
          i % 2 ? c : '#d0aa77',
          x + side * (2.4 + (i % 2)),
          0.9 + Math.floor(i / 2) * 1.4,
          z - 1.4,
          1.45,
          1.3,
          1.4,
        );
      }
    }
    if (s.id === 'npc') {
      add(round, '#f4cf9b', x + 2.3, 3.2, z + 2, 1.25, 6, 1.25);
      add(round, '#bd6551', x + 2.3, 4.1, z + 2, 1.26, 1.1, 1.26);
      add(cone, '#b96049', x + 2.3, 7, z + 2, 1.7, 1.5, 1.7);
    }
    if (!overview) {
      const title = label(s.name, c, 0.68);
      title.position.set(x, 5.4, z);
      scene.add(title);
    }
  }
  for (const { geom, col, ms } of groups.values()) {
    const mesh = new T.InstancedMesh(geom, mat(col), ms.length);
    ms.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }
}
export function makeScene(
  canvas,
  { overview = false, low = false, reduced = false, motion, pose } = {},
) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: !low,
    alpha: false,
    powerPreference: 'low-power',
  });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.setClearColor('#b6cbc5');
  const scene = new T.Scene();
  scene.fog = new T.FogExp2('#afc3bd', 0.0052);
  const camera = new T.PerspectiveCamera(overview ? 39 : 58, 1, 0.15, 460);
  scene.add(new T.HemisphereLight('#fff1d1', '#a6b9aa', 2.3));
  const sun = new T.DirectionalLight('#ffddab', 2.6);
  sun.position.set(-65, 84, -40);
  scene.add(sun);
  staticCity(scene, overview);
  const ring = new T.Mesh(
    new T.CylinderGeometry(1, 1, 7, 80, 1, true),
    new T.MeshBasicMaterial({
      color: '#71add7',
      transparent: true,
      opacity: 0.13,
      side: T.DoubleSide,
      depthWrite: false,
    }),
  );
  ring.position.y = 3.7;
  scene.add(ring);
  const shuttle = vehicle('heli', '#e6b34b');
  scene.add(shuttle);
  const barricade = new T.Group();
  for (let i = -3; i <= 3; i++)
    shape(
      barricade,
      box,
      i % 2 ? '#ec9856' : '#3e4e50',
      i,
      1,
      9,
      1,
      0.74,
      0.35,
    );
  scene.add(barricade);
  const npc = actor('#f1c759', 2);
  npc.g.position.set(61, 0, 32);
  scene.add(npc.g);
  const mark = new T.Mesh(
    new T.TorusGeometry(1.55, 0.11, 6, 32),
    new T.MeshBasicMaterial({ color: '#ffda7b' }),
  );
  mark.rotation.x = Math.PI / 2;
  scene.add(mark);
  const pin = new T.Mesh(
    new T.OctahedronGeometry(0.56),
    new T.MeshStandardMaterial({ color: '#fbc764', emissive: '#aa6c2d' }),
  );
  scene.add(pin);
  const rainPos = new Float32Array(180 * 3);
  for (let i = 0; i < 180; i++) {
    rainPos[i * 3] = Math.sin(i * 74) * 30;
    rainPos[i * 3 + 1] = (i * 7) % 24;
    rainPos[i * 3 + 2] = Math.cos(i * 54) * 30;
  }
  const rainGeo = new T.BufferGeometry();
  rainGeo.setAttribute('position', new T.BufferAttribute(rainPos, 3));
  const rain = new T.Points(
    rainGeo,
    new T.PointsMaterial({ color: '#c9e4e3', size: 0.12 }),
  );
  scene.add(rain);
  const actors = new Map(),
    focus = new T.Vector3(),
    camPos = new T.Vector3();
  let state = null,
    who = null,
    goal = null,
    yaw = pose?.yaw ?? 0.45,
    pitch = pose?.pitch ?? 0.58,
    frame = 0,
    prev = performance.now(),
    lowQ = low,
    quiet = reduced,
    trackLine = null,
    pathKey = '';
  let lastW = 0,
    lastH = 0,
    lastDpr = 0,
    firstTarget = pose?.target;
  function render(now) {
    frame = requestAnimationFrame(render);
    const sinceFrame = (now-prev)/1000;
    const resting = state && ['lobby','paused','ended'].includes(state.status);
    if (document.hidden) return;
    const minFrame = resting && lowQ ? 0.12 : 0;
    if (sinceFrame < minFrame) return;
    prev = now;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = lowQ ? 0.75 : Math.min(devicePixelRatio, 1.45);
    if (w !== lastW || h !== lastH || dpr !== lastDpr) {
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      lastW = w;
      lastH = h;
      lastDpr = dpr;
    }
    const active = state?.players?.find((p) => p.id === who);
    for (const p of state?.players || []) {
      let a = actors.get(p.id);
      if (!a) {
        a = actor(COLORS[p.slot], p.avatar);
        a.g.position.set(p.x, 0.4, p.z);
        a.g.add(label(p.name, COLORS[p.slot], 0.43));
        a.g.children.at(-1).position.y = 3.7;
        actors.set(p.id, a);
        scene.add(a.g);
      }
      const aboard = state.flight?.onboard.includes(p.id);
      const pos = motion.sample(aboard ? 'shuttle' : p.id, now) || p;
      const ground = aboard ? SHUTTLE_HEIGHT : p.vehicle === 'heli' ? HELI_HEIGHT :
        (pos.z > 8 && pos.z < 22 ? 1.05 : 0.35);
      a.g.visible = !aboard;
      if (p.carry && !a.passenger) {
        a.passenger = actor('#efd074', 2);
        a.passenger.g.scale.setScalar(0.8);
        a.passenger.g.position.set(0.82, 0, -1.2);
        a.g.add(a.passenger.g);
      }
      if (a.passenger) a.passenger.g.visible = p.carry;
      const delta = Math.hypot(pos.x - a.g.position.x, pos.z - a.g.position.z);
      a.g.position.set(pos.x, ground, pos.z);
      a.g.rotation.y = pos.dir;
      if (p.vehicle !== a.vehicle) {
        if (a.rig) a.g.remove(a.rig);
        a.vehicle = p.vehicle;
        a.rig = null;
        if (!['walk', 'run'].includes(p.vehicle)) {
          a.rig = vehicle(p.vehicle, a.color);
          a.g.add(a.rig);
        }
        a.body.visible = ['walk', 'run', 'bike', 'scooter'].includes(p.vehicle);
        a.body.position.y = ['bike', 'scooter'].includes(p.vehicle) ? 0.42 : 0;
      }
      a.legs.forEach(
        (l, i) =>
          (l.rotation.x =
            !quiet && delta > 0.001 && a.body.visible
              ? Math.sin(now * 0.015 + i * Math.PI) * 0.5
              : 0),
      );
      if (a.rig?.userData.rotor && !quiet)
        a.rig.userData.rotor.rotation.y = now * 0.019;
    }
    const center = active && actors.get(active.id)?.g.position;
    if (center) {
      if (firstTarget !== active.id) {
        yaw = Math.atan2(center.x, center.z);
        firstTarget = active.id;
      }
      focus.set(center.x, center.y + 1.5, center.z);
      const arm = 13.5 * Math.cos(pitch);
      camPos.set(
        focus.x + Math.sin(yaw) * arm,
        focus.y + 13.5 * Math.sin(pitch),
        focus.z + Math.cos(yaw) * arm,
      );
      // Shorten the arm when a building lies between the player and the camera.
      for (let j = 1; j <= 12; j++) {
        const t = j / 12,
          x = focus.x + (camPos.x - focus.x) * t,
          z = focus.z + (camPos.z - focus.z) * t,
          y = focus.y + (camPos.y - focus.y) * t;
        if (
          buildings.some(
            (b) =>
              Math.abs(x - b.x) < b.w / 2 + 0.35 &&
              Math.abs(z - b.z) < b.d / 2 + 0.35 &&
              y < b.h + 1,
          )
        ) {
          camPos.lerpVectors(focus, camPos, Math.max(0.18, (j - 1) / 12));
          camPos.y += 1.2;
          break;
        }
      }
      camera.position.copy(camPos);
      camera.lookAt(focus);
    } else {
      const a = overview
        ? -0.65 + (quiet ? 0 : Math.sin(now * 0.00005) * 0.16)
        : -0.7;
      camera.position.set(
        Math.sin(a) * 139,
        overview ? 87 : 113,
        Math.cos(a) * 139,
      );
      camera.lookAt(0, 0, 0);
    }
    const radius = state?.storm ?? 110;
    ring.scale.set(radius, 1, radius);
    ring.visible = !!state;
    shuttle.visible = !!state?.flight;
    if (state?.flight) {
      const pos = motion.sample('shuttle', now) || state.flight;
      shuttle.position.set(pos.x, SHUTTLE_HEIGHT, pos.z);
      shuttle.rotation.y = pos.dir;
      if (!quiet) shuttle.userData.rotor.rotation.y = now * 0.019;
    }
    barricade.visible = !!state?.closed;
    rain.visible = !quiet && state?.weather > 0;
    if (rain.visible) {
      rain.position.set(focus.x, (now * -0.012) % 8, focus.z);
      scene.fog.density = 0.013;
    } else scene.fog.density = 0.0052;
    mark.visible = pin.visible = !!goal;
    if (goal) {
      mark.position.set(goal.x, 0.82, goal.z);
      pin.position.set(
        goal.x,
        3 + (quiet ? 0 : Math.sin(now * 0.003) * 0.4),
        goal.z,
      );
    }
    renderer.render(scene, camera);
  }
  frame = requestAnimationFrame(render);
  return {
    drag(dx, dy) {
      yaw -= dx * 0.008;
      pitch = Math.max(0.23, Math.min(1.05, pitch + dy * 0.004));
    },
    get pose() { return { yaw, pitch, target: firstTarget }; },
    get yaw() {
      return yaw;
    },
    set(s, id, target) {
      state = s;
      who = id;
      goal = target;
      for (const [k, a] of actors)
        if (!s.players.some((p) => p.id === k)) {
          scene.remove(a.g);
          actors.delete(k);
        }
      const me = s.players.find((p) => p.id === id);
      const key = me?.gps && target ? [me.x, me.z, me.vehicle, s.closed, target.id].join('/') : '';
      if (key === pathKey) return;
      pathKey = key;
      if (trackLine) {
        scene.remove(trackLine);
        trackLine.geometry.dispose();
        trackLine.material.dispose();
        trackLine = null;
      }
      if (me?.gps && target) {
        const path = route(me, target, s.closed, me.vehicle === 'heli');
        const geo = new T.BufferGeometry().setFromPoints(
          path.points.map((p) => new T.Vector3(p.x, 1, p.z)),
        );
        trackLine = new T.Line(
          geo,
          new T.LineBasicMaterial({ color: '#ffe172' }),
        );
        scene.add(trackLine);
      }
    },
    quality(l, r) {
      lowQ = l;
      quiet = r;
    },
    destroy() {
      cancelAnimationFrame(frame);
      scene.traverse(object => {
        if (object.isInstancedMesh) object.dispose();
        object.geometry?.dispose();
        object.material?.map?.dispose();
        object.material?.dispose();
      });
      renderer.dispose();
      renderer.forceContextLoss();
    },
    renderer,
  };
}
