// World coordinates are 1.25 story metres per unit. Positive z points south.
export const METRES = 1.25;
export const CLOCK = 2.25;
export const SAFE = { x: 0, z: 0 };
export const ROADS = [-60, -30, 0, 30, 60];
export const COLORS = ['#ff964b', '#64d8d7', '#d5b0ff', '#d6df68'];
export const START = [
  { x: -54, z: -60 },
  { x: 60, z: -53 },
  { x: -60, z: 53 },
  { x: 50, z: 60 },
];
export const STAGES = [
  '撤離簡報',
  '城市探索',
  '路線選擇',
  '區域危機',
  '團隊救援',
  '最終撤離',
  '任務結算',
];
export const MINUTES = [0, 5, 12, 20, 28, 35, 38];
export const VEHICLES = {
  walk: ['步行', 4],
  run: ['跑步', 8],
  bike: ['腳踏車', 12],
  scooter: ['電動滑板車', 18],
  bus: ['公車', 24],
  car: ['汽車', 36],
  van: ['救援車', 48],
  heli: ['救援直升機', 72],
};
export const ITEMS = {
  bikeKey: '腳踏車鑰匙',
  carKey: '汽車鑰匙',
  fuel: '燃料桶',
  battery: '電池',
  tool: '維修工具',
  pass: '路線通行證',
  gps: 'GPS',
  radio: '無線電',
  time: '時間延長券',
  gear: '救援裝備',
  hint: '提示卡',
  crate: '團隊補給箱',
};
export const STATIONS = [
  {
    id: 'track',
    name: '海風公園',
    x: -55,
    z: -60,
    color: '#81d489',
    reward: 'run',
    icon: '旗',
  },
  {
    id: 'bike',
    name: '單車驛站',
    x: 60,
    z: -54,
    color: '#f8be54',
    reward: 'bikeKey',
    icon: '輪',
  },
  {
    id: 'depot',
    name: '港西補給站',
    x: -60,
    z: 54,
    color: '#61cdd5',
    reward: 'crate',
    icon: '箱',
  },
  {
    id: 'garage',
    name: '南港車庫',
    x: 52,
    z: 60,
    color: '#ff8d55',
    reward: 'carKey',
    icon: '車',
  },
  {
    id: 'power',
    name: '電力轉運站',
    x: 29,
    z: -32,
    color: '#8fdfbd',
    reward: 'scooter',
    icon: '電',
  },
  {
    id: 'bus',
    name: '潮汐公車站',
    x: -30,
    z: -3,
    color: '#edcf69',
    reward: 'bus',
    icon: '站',
  },
  {
    id: 'fuel',
    name: '島東加油站',
    x: 58,
    z: 0,
    color: '#f28769',
    reward: 'fuel',
    icon: '油',
  },
  {
    id: 'bridge',
    name: '中央橋管制站',
    x: 0,
    z: 6,
    color: '#c5b8fa',
    reward: 'pass',
    icon: '橋',
  },
  {
    id: 'workshop',
    name: '港務維修所',
    x: -30,
    z: 54,
    color: '#f2ab68',
    reward: 'tool',
    icon: '修',
  },
  {
    id: 'rescue',
    name: '河畔救援站',
    x: 29,
    z: 31,
    color: '#ff9486',
    reward: 'gear',
    icon: '援',
  },
  {
    id: 'npc',
    name: '燈塔候援區',
    x: 61,
    z: 32,
    color: '#f6d58e',
    reward: 'resident',
    icon: '人',
  },
  {
    id: 'base',
    name: '撤離中心',
    x: 0,
    z: 0,
    color: '#a5f0a0',
    reward: 'base',
    icon: 'H',
  },
];
export const st = (id) => STATIONS.find((s) => s.id === id);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const buildings = [];
for (let i = 0; i < 4; i++)
  for (let j = 0; j < 4; j++) {
    const x = ROADS[i] + 15,
      z = ROADS[j] + 15;
    if (j === 2 || (i === 0 && j === 0) || (i === 2 && j === 1)) continue;
    for (const side of [-1, 1])
      buildings.push({
        x: x + side * 5.1,
        z: z + (i % 2 ? 2 : -1),
        w: 8,
        d: 13,
        h: 5 + ((i * 3 + j * 7 + (side + 1) * 2) % 12),
        tone: (i * 3 + j + (side + 1)) % 6,
      });
  }
// Personal aircraft cruise above street furniture. The envelope covers the
// rotating main rotor, tail and roof overhang at every heading.
export const HELI_HEIGHT = 8.5;
export const SHUTTLE_HEIGHT = Math.max(...buildings.map(b => b.h)) + 5;
const airRadius = 3.55;
const flightBlocks = buildings.filter(b => b.h + 1.45 >= HELI_HEIGHT).map(b => ({
  x: b.x, z: b.z, halfX: b.w / 2 + airRadius + .3, halfZ: b.d / 2 + airRadius + .3,
}));

// Slab intersection includes thin corners between two valid endpoints.
function hitsBlock(x, z, dx, dz, block) {
  let enter = 0, leave = 1;
  for (const [offset, delta, half] of [
    [x - block.x, dx, block.halfX], [z - block.z, dz, block.halfZ],
  ]) {
    if (delta === 0) {
      if (Math.abs(offset) > half) return false;
    } else {
      const a = (-half - offset) / delta, b = (half - offset) / delta;
      enter = Math.max(enter, Math.min(a, b));
      leave = Math.min(leave, Math.max(a, b));
      if (enter > leave) return false;
    }
  }
  return true;
}
export function flightClear(x, z, toX, toZ) {
  const limit = 66 - airRadius;
  return Math.max(Math.abs(x), Math.abs(z), Math.abs(toX), Math.abs(toZ)) <= limit &&
    !flightBlocks.some(b => hitsBlock(x, z, toX - x, toZ - z, b));
}
export function passable(x, z, closed = false, fly = false) {
  if (Math.abs(x) > 66 || Math.abs(z) > 66) return false;
  if (fly) return flightClear(x, z, x, z);
  if (
    z > 9 &&
    z < 21 &&
    ![-60, 0, 60].some((b) => Math.abs(x - b) < 4.5 && !(closed && b === 0))
  )
    return false;
  return !buildings.some(
    (b) =>
      Math.abs(x - b.x) < b.w / 2 + 0.65 && Math.abs(z - b.z) < b.d / 2 + 0.65,
  );
}
export function traverse(p, dx, dz, closed, fly = false) {
  if (fly && flightClear(p.x, p.z, p.x + dx, p.z + dz)) {
    p.x += dx;
    p.z += dz;
    return;
  }
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.65));
  for (let i = 0; i < n; i++) {
    if (passable(p.x + dx / n, p.z, closed, fly)) p.x += dx / n;
    if (passable(p.x, p.z + dz / n, closed, fly)) p.z += dz / n;
  }
}
const nodes = ROADS.flatMap((z) => ROADS.map((x) => ({ x, z })));
function clear(a, b, closed, fly) {
  if (fly) return flightClear(a.x, a.z, b.x, b.z);
  const n = Math.max(1, Math.ceil(dist(a, b) / 0.65));
  for (let i = 0; i <= n; i++)
    if (
      !passable(
        a.x + ((b.x - a.x) * i) / n,
        a.z + ((b.z - a.z) * i) / n,
        closed,
      )
    )
      return false;
  return true;
}
// Visibility graph around road junctions. Route length and guidance use identical segments.
const networks = new Map();
function network(closed, fly) {
  const key = fly ? 'air' : closed;
  if (networks.has(key)) return networks.get(key);
  const links = nodes.map((a) =>
    nodes
      .map((b, i) => ({ i, w: dist(a, b) }))
      .filter(({ i, w }) => w > 0 && w <= 30.01 && clear(a, nodes[i], closed, fly)),
  );
  networks.set(key, links);
  return links;
}
export function route(a, b = SAFE, closed = false, fly = false) {
  if (clear(a, b, closed, fly))
    return { points: [{ x: a.x, z: a.z }, b], metres: dist(a, b) * METRES };
  const links = network(closed, fly),
    costs = nodes.map((p) => (clear(a, p, closed, fly) ? dist(a, p) : Infinity)),
    prev = nodes.map(() => -1),
    seen = new Set();
  let best = Infinity,
    last = -1;
  while (seen.size < nodes.length) {
    let k = -1;
    for (let i = 0; i < nodes.length; i++)
      if (!seen.has(i) && (k < 0 || costs[i] < costs[k])) k = i;
    if (k < 0 || costs[k] >= best || !Number.isFinite(costs[k])) break;
    seen.add(k);
    if (clear(nodes[k], b, closed, fly) && costs[k] + dist(nodes[k], b) < best) {
      best = costs[k] + dist(nodes[k], b);
      last = k;
    }
    for (const { i, w } of links[k])
      if (costs[k] + w < costs[i]) {
        costs[i] = costs[k] + w;
        prev[i] = k;
      }
  }
  const pts = [b];
  for (let i = last; i >= 0; i = prev[i]) pts.unshift(nodes[i]);
  pts.unshift({ x: a.x, z: a.z });
  return { points: pts, metres: best * METRES };
}
export function eta(metres, kph) {
  return kph > 0 ? (metres * 3.6) / kph : Infinity;
}
