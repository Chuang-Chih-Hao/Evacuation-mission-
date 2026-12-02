// The compatibility view projects world-space faces onto Canvas 2D. No WebGL context is needed.
import {
  buildings,
  ROADS,
  STATIONS,
  COLORS,
  HELI_HEIGHT,
  SHUTTLE_HEIGHT,
  route,
} from './world.js';

const palette = [
  '#bd8670',
  '#7f9c92',
  '#a7a083',
  '#d4af8d',
  '#869fab',
  '#b48e89',
];
const sides = [
  [0, 1, 5, 4],
  [1, 2, 6, 5],
  [2, 3, 7, 6],
  [3, 0, 4, 7],
  [4, 5, 6, 7],
];
const tones = new Map();
function shades(color) {
  if (!tones.has(color)) {
    const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
    tones.set(
      color,
      [0.84, 0.72, 0.94, 0.79, 1.08].map(
        (k) =>
          'rgb(' +
          rgb.map((c) => Math.min(255, Math.round(c * k))).join(',') +
          ')',
      ),
    );
  }
  return tones.get(color);
}
function quad(x, z, w, d, y, color) {
  return {
    points: [
      [x - w / 2, y, z - d / 2],
      [x + w / 2, y, z - d / 2],
      [x + w / 2, y, z + d / 2],
      [x - w / 2, y, z + d / 2],
    ],
    color,
  };
}
function block(faces, x, y, z, w, h, d, color, angle = 0) {
  const sn = Math.sin(angle),
    cs = Math.cos(angle);
  const points = [];
  for (const height of [y, y + h]) {
    for (const [u, v] of [
      [-w / 2, -d / 2],
      [w / 2, -d / 2],
      [w / 2, d / 2],
      [-w / 2, d / 2],
    ]) {
      points.push([x + u * cs + v * sn, height, z - u * sn + v * cs]);
    }
  }
  const colors = shades(color);
  sides.forEach((indices, i) =>
    faces.push({ points: indices.map((k) => points[k]), color: colors[i] }),
  );
}
function island() {
  const ground = [
      quad(0, 0, 141, 141, -0.2, '#c4aa7c'),
      quad(0, 0, 136, 136, 0, '#98af80'),
    ],
    solid = [];
  for (const t of ROADS) {
    ground.push(
      quad(t, 0, 7.6, 134, 0.1, '#626e72'),
      quad(0, t, 134, 7.6, 0.1, '#626e72'),
    );
    for (let n = -64; n <= 64; n += 7) {
      if (ROADS.every((v) => Math.abs(v - n) > 4))
        ground.push(
          quad(t, n, 0.25, 2, 0.13, '#ead69e'),
          quad(n, t, 2, 0.25, 0.13, '#ead69e'),
        );
    }
  }
  ground.push(quad(0, 15, 136, 12, 0.2, '#61a2af'));
  for (const x of [-60, 0, 60]) {
    ground.push(quad(x, 15, 9, 14, 0.3, '#8e877b'));
    for (const side of [-4.3, 4.3])
      block(solid, x + side, 0.3, 15, 0.25, 0.65, 13, '#ddae6f');
  }
  for (const b of buildings) {
    block(solid, b.x, 0, b.z, b.w, b.h, b.d, palette[b.tone]);
    block(solid, b.x, b.h, b.z, b.w + 0.48, 0.42, b.d + 0.48, '#e9cfaa');
    for (const side of [-1, 1]) {
      const y = b.h * 0.58,
        z = b.z + side * (b.d / 2 + 0.06),
        x = b.x + side * (b.w / 2 + 0.06);
      for (const k of [-1, 1]) {
        const u = b.x + k * 1.65,
          v = b.z + k * 2.9;
        solid.push(
          {
            points: [
              [u - 1, y, z],
              [u + 1, y, z],
              [u + 1, y + 1.45, z],
              [u - 1, y + 1.45, z],
            ],
            color: '#476874',
          },
          {
            points: [
              [x, y, v - 1.2],
              [x, y, v + 1.2],
              [x, y + 1.5, v + 1.2],
              [x, y + 1.5, v - 1.2],
            ],
            color: '#526f75',
          },
        );
      }
    }
  }
  for (const s of STATIONS) {
    ground.push(quad(s.x, s.z, 3.1, 3.1, 0.35, s.color));
    const x = s.x + (s.x > 0 ? -2.8 : 2.8);
    if (s.id === 'base') {
      ground.push(
        quad(0, 0, 9.5, 9.5, 0.38, '#45827b'),
        quad(-1, 0, 0.6, 3, 0.4, '#fff1be'),
        quad(1, 0, 0.6, 3, 0.4, '#fff1be'),
        quad(0, 0, 2.5, 0.6, 0.4, '#fff1be'),
      );
    } else if (['bus', 'fuel', 'power'].includes(s.id)) {
      for (const a of [-1.5, 1.5])
        block(solid, x + a, 0, s.z, 0.23, 3, 0.23, '#526a68');
      block(solid, x, 3, s.z, 4.4, 0.4, 3, s.color);
    } else if (s.id === 'npc') {
      block(solid, s.x + 2.3, 0, s.z + 2, 2.2, 5, 2.2, '#f1dcba');
      block(solid, s.x + 2.3, 3.6, s.z + 2, 2.3, 1, 2.3, '#c36348');
      block(solid, s.x + 2.3, 5, s.z + 2, 2.8, 0.6, 2.8, '#c36348');
    } else block(solid, x, 0, s.z, 1.4, 1.5, 1.5, s.color);
  }
  for (let i = 0; i < 13; i++) {
    const x = -54 + (i % 5) * 2.3,
      z = -51 + Math.floor(i / 5) * 3.1;
    block(solid, x, 0, z, 0.45, 2, 0.45, '#866d52');
    block(solid, x, 1.7, z, 1.9, 1.8 + (i % 3) * 0.3, 1.9, '#64916f');
  }
  return { ground, solid };
}

function character(faces, x, y, z, color, heading, step, avatar = 0) {
  const part = (u, v, height, w, h, d, c) =>
    block(
      faces,
      x + u * Math.cos(heading) + v * Math.sin(heading),
      y + height,
      z - u * Math.sin(heading) + v * Math.cos(heading),
      w,
      h,
      d,
      c,
      heading,
    );
  for (const side of [-1, 1])
    part(side * 0.21, side * step, 0, 0.31, 0.8, 0.36, '#344458');
  part(0, 0, 0.77, 0.92, 1.02, 0.64, color);
  part(
    0,
    0,
    1.78,
    0.61,
    0.58,
    0.56,
    ['#dfb18d', '#bd8566', '#edc6a1', '#c79777'][avatar] || '#ddb693',
  );
  part(0, 0.05, 2.32, 0.76, 0.17, 0.72, color);
  part(0, -0.35, 0.96, 0.62, 0.64, 0.32, '#445e62');
}
function transport(faces, x, y, z, id, heading, color) {
  const part = (u, v, height, w, h, d, c) =>
    block(
      faces,
      x + u * Math.cos(heading) + v * Math.sin(heading),
      y + height,
      z - u * Math.sin(heading) + v * Math.cos(heading),
      w,
      h,
      d,
      c,
      heading,
    );
  if (id === 'bike' || id === 'scooter') {
    const h = id === 'bike' ? 0.68 : 0.4;
    for (const v of [-0.8, 0.8]) part(0, v, 0.1, 0.22, h, h, '#293f42');
    part(0, 0, h, 0.24, 0.15, 1.8, color);
    part(0, 0.7, h, 0.14, 0.85, 0.14, '#718d90');
    part(0, 0.7, h + 0.81, 0.85, 0.12, 0.14, '#344756');
  } else if (id === 'heli') {
    part(0, 0, 0.55, 1.9, 1.35, 2.9, '#e9ad48');
    part(0, 1.1, 1.25, 1.5, 0.58, 0.75, '#80c4cd');
    part(0, -2.2, 1.1, 0.4, 0.35, 2.5, '#cc9245');
    part(0, -3.1, 1.2, 0.22, 0.85, 0.55, '#ddad50');
    part(0, 0, 1.85, 0.18, 0.48, 0.18, '#45535a');
    part(0, 0, 2.33, 5.7, 0.11, 0.27, '#405159');
  } else {
    const length = id === 'bus' ? 4.9 : id === 'van' ? 3.9 : 3.1;
    const paint = id === 'bus' ? '#efa946' : id === 'van' ? '#e8e2c6' : color;
    for (const u of [-0.84, 0.84])
      for (const v of [-length * 0.3, length * 0.3])
        part(u, v, 0.06, 0.32, 0.65, 0.65, '#344349');
    part(0, 0, 0.48, 1.85, 0.86, length, paint);
    part(0, -0.12, 1.34, 1.58, 0.66, length * 0.7, '#6796a1');
    part(0, -0.12, 2, 1.64, 0.18, length * 0.73, paint);
    if (id === 'van') part(0, 0, 2.18, 0.78, 0.22, 0.4, '#db7145');
  }
}

// Clip at the near plane before perspective division, including roads under the camera.
function clipped(points) {
  const near = 0.22,
    out = [];
  let prev = points.at(-1);
  for (const p of points) {
    if (prev[2] >= near !== p[2] >= near) {
      const t = (near - prev[2]) / (p[2] - prev[2]);
      out.push([
        prev[0] + (p[0] - prev[0]) * t,
        prev[1] + (p[1] - prev[1]) * t,
        near,
      ]);
    }
    if (p[2] >= near) out.push(p);
    prev = p;
  }
  return out;
}

export function makeCpuScene(
  canvas,
  { overview = false, reduced = false, pose, motion } = {},
) {
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw Error('此瀏覽器無法建立畫面');
  const city = island(),
    actors = new Map();
  let state = null,
    who = null,
    goal = null,
    quiet = reduced,
    first = pose?.target,
    yaw = pose?.yaw ?? 0.45,
    pitch = pose?.pitch ?? 0.58,
    frame = 0,
    last = 0,
    dirty = true;
  let path = [],
    pathKey = '';
  function render(now) {
    if (!overview) frame = requestAnimationFrame(render);
    if (
      document.hidden ||
      (!dirty &&
        now - last < (state?.status === 'playing' ? 1000 / 60 - 1 : 150))
    )
      return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const scale = Math.min(1, 800 / w, 500 / h);
    const width = Math.max(1, Math.round(w * scale)),
      height = Math.max(1, Math.round(h * scale));
    if (width !== canvas.width || height !== canvas.height) {
      canvas.width = width;
      canvas.height = height;
    }
    last = now;
    dirty = false;
    const bodies = [];
    for (const p of state?.players || []) {
      let a = actors.get(p.id);
      if (!a) {
        a = { x: p.x, z: p.z };
        actors.set(p.id, a);
      }
      const aboard = state.flight?.onboard.includes(p.id);
      const pos = motion.sample(aboard ? 'shuttle' : p.id, now) || p;
      const gap = Math.hypot(a.x - pos.x, a.z - pos.z);
      a.x = pos.x;
      a.z = pos.z;
      const y = aboard
          ? SHUTTLE_HEIGHT
          : p.vehicle === 'heli'
            ? HELI_HEIGHT
            : a.z > 9 && a.z < 21
              ? 0.65
              : 0.3,
        color = COLORS[p.slot];
      a.labelY = y + (p.vehicle === 'heli' ? 3.8 : 3.1);
      if (aboard) continue;
      if (!['walk', 'run'].includes(p.vehicle))
        transport(bodies, a.x, y, a.z, p.vehicle, pos.dir, color);
      if (['walk', 'run', 'bike', 'scooter'].includes(p.vehicle))
        character(
          bodies,
          a.x,
          y + (['bike', 'scooter'].includes(p.vehicle) ? 0.42 : 0),
          a.z,
          color,
          pos.dir,
          !quiet && gap > 0.001 ? Math.sin(now * 0.014) * 0.22 : 0,
          p.avatar,
        );
      if (p.carry) character(bodies, a.x + 1.1, y, a.z, '#f4c457', pos.dir, 0);
    }
    const active = actors.get(who);
    if (active && first !== who) {
      yaw = Math.atan2(active.x, active.z);
      first = who;
    }
    const angle = active ? yaw : -0.65,
      tilt = active ? pitch : 0.57,
      cs = Math.cos(angle),
      sn = Math.sin(angle),
      ct = Math.cos(tilt),
      st = Math.sin(tilt);
    const target = active
      ? [active.x, active.labelY - 1.3, active.z]
      : [0, 0, 0];
    let arm = active ? 13.5 : 174;
    if (active) {
      const d = arm;
      for (let i = 1; i <= 12; i++) {
        const t = (d * i) / 12,
          x = target[0] + sn * ct * t,
          z = target[2] + cs * ct * t,
          y = target[1] + st * t;
        if (
          buildings.some(
            (b) =>
              Math.abs(x - b.x) < b.w / 2 + 0.35 &&
              Math.abs(z - b.z) < b.d / 2 + 0.35 &&
              y < b.h + 1,
          )
        ) {
          arm = Math.max(2.4, (d * (i - 1)) / 12);
          break;
        }
      }
    }
    const camera = [
      target[0] + sn * ct * arm,
      target[1] + st * arm,
      target[2] + cs * ct * arm,
    ];
    const focal = height / (2 * Math.tan(((active ? 58 : 42) * Math.PI) / 360));
    function transform([x, y, z]) {
      x -= camera[0];
      y -= camera[1];
      z -= camera[2];
      const radial = sn * x + cs * z;
      return [cs * x - sn * z, ct * y - st * radial, -ct * radial - st * y];
    }
    function project(p) {
      return [
        width / 2 + (focal * p[0]) / p[2],
        height / 2 - (focal * p[1]) / p[2],
      ];
    }
    function face(points, color) {
      const verts = clipped(points.map(transform));
      if (verts.length < 3) return null;
      const screen = verts.map(project);
      if (
        screen.every((p) => p[0] < 0) ||
        screen.every((p) => p[0] > width) ||
        screen.every((p) => p[1] < 0) ||
        screen.every((p) => p[1] > height)
      )
        return null;
      return {
        vertices: screen,
        color,
        depth: verts.reduce((sum, p) => sum + p[2], 0) / verts.length,
      };
    }
    function draw(f) {
      if (!f) return;
      ctx.fillStyle = f.color;
      ctx.beginPath();
      f.vertices.forEach(([x, y], i) =>
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y),
      );
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = state?.weather > 0 ? '#889ca5' : '#bdd6d3';
    ctx.fillRect(0, 0, width, height);
    const water = quad(0, 0, 2300, 2300, -1.8, '#60929a');
    draw(face(water.points, water.color));
    for (const f of city.ground) draw(face(f.points, f.color));
    function line3(a, b, color, weight) {
      const ends = [transform(a), transform(b)],
        near = 0.22;
      if (ends.every((p) => p[2] < near)) return;
      const behind = ends.find((p) => p[2] < near);
      if (behind) {
        const front = behind === ends[0] ? ends[1] : ends[0];
        const t = (near - behind[2]) / (front[2] - behind[2]);
        behind[0] += (front[0] - behind[0]) * t;
        behind[1] += (front[1] - behind[1]) * t;
        behind[2] = near;
      }
      const [x, y] = project(ends[0]),
        [u, v] = project(ends[1]);
      ctx.strokeStyle = color;
      ctx.lineWidth = weight;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(u, v);
      ctx.stroke();
    }
    for (let i = 1; i < path.length; i++)
      line3(
        [path[i - 1].x, 0.8, path[i - 1].z],
        [path[i].x, 0.8, path[i].z],
        '#ffe8a2',
        2,
      );
    if (state) {
      for (let i = 0; i < 40; i++) {
        const t = (i * Math.PI) / 20,
          u = ((i + 1) * Math.PI) / 20,
          r = state.storm;
        line3(
          [r * Math.cos(t), 0.8, r * Math.sin(t)],
          [r * Math.cos(u), 0.8, r * Math.sin(u)],
          '#9aa6f0',
          2,
        );
      }
      character(bodies, 61, 0.3, 32, '#f2c560', -0.45, 0);
      if (state.closed)
        for (let i = -3; i <= 3; i++)
          block(
            bodies,
            i,
            0.55,
            9,
            0.98,
            0.9,
            0.4,
            i % 2 ? '#e98c4e' : '#394f58',
          );
      if (state.flight) {
        const pos = motion.sample('shuttle', now) || state.flight;
        transport(
          bodies,
          pos.x,
          SHUTTLE_HEIGHT,
          pos.z,
          'heli',
          pos.dir,
          '#e6b34b',
        );
      }
      if (goal) block(bodies, goal.x, 2.5, goal.z, 0.5, 0.76, 0.5, '#ffdc71');
    }
    const visible = [];
    for (const item of [city.solid, bodies]) {
      for (const f of item) {
        const out = face(f.points, f.color);
        if (out) visible.push(out);
      }
    }
    visible.sort((a, b) => b.depth - a.depth).forEach(draw);
    function name(text, x, y, z, color, maxDepth) {
      const cam = transform([x, y, z]);
      if (cam[2] < 1 || cam[2] > maxDepth) return;
      const [u, v] = project(cam);
      if (u < 0 || u > width || v < 8 || v > height) return;
      ctx.font = 'bold 12px system-ui,sans-serif';
      ctx.textAlign = 'center';
      const length = ctx.measureText(text).width + 10;
      ctx.fillStyle = '#17393e';
      ctx.fillRect(u - length / 2, v - 12, length, 16);
      ctx.fillStyle = color;
      ctx.fillText(text, u, v);
    }
    if (active) {
      const sorted = STATIONS.map((s) => ({
        s,
        d: Math.hypot(s.x - active.x, s.z - active.z),
      })).sort((a, b) => b.d - a.d);
      for (const { s, d } of sorted)
        if (d < 20 || s.id === goal?.id)
          name(s.name, s.x, 4.4, s.z, s.color, 64);
      for (const p of state.players) {
        const a = actors.get(p.id);
        name(p.name, a.x, a.labelY, a.z, '#fff3d4', 45);
      }
    }
  }
  // The landing preview needs a single draw per resize, including returning from a hidden tab.
  const resize = new ResizeObserver(() => {
    dirty = true;
    if (overview) render(performance.now());
  });
  const show = () => {
    if (!document.hidden && overview) {
      dirty = true;
      render(performance.now());
    }
  };
  resize.observe(canvas);
  document.addEventListener('visibilitychange', show);
  if (!overview) frame = requestAnimationFrame(render);
  return {
    get yaw() {
      return yaw;
    },
    get pose() {
      return { yaw, pitch, target: first };
    },
    drag(dx, dy) {
      yaw -= dx * 0.008;
      pitch = Math.min(1.05, Math.max(0.23, pitch + dy * 0.004));
      dirty = true;
    },
    quality(_preset, r) {
      quiet = r;
    },
    set(s, id, dest) {
      state = s;
      who = id;
      goal = dest;
      for (const key of actors.keys())
        if (!s.players.some((p) => p.id === key)) actors.delete(key);
      const me = s.players.find((p) => p.id === id);
      const key =
        me?.gps && dest
          ? [me.x, me.z, me.vehicle, s.closed, dest.id].join('/')
          : '';
      if (key !== pathKey) {
        pathKey = key;
        path = key
          ? route(me, dest, s.closed, me.vehicle === 'heli').points
          : [];
      }
    },
    destroy() {
      cancelAnimationFrame(frame);
      resize.disconnect();
      document.removeEventListener('visibilitychange', show);
    },
  };
}
