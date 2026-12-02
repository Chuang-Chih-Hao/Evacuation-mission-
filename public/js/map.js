import { ROADS, STATIONS, COLORS, buildings, route } from './world.js';
const paths = new WeakMap();
export function animateMaps(paint, isPlaying) {
  let last = -Infinity;
  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden || now - last < (isPlaying() ? 1000 / 30 - 1 : 150)) return;
    last = now;
    paint(now);
  }
  requestAnimationFrame(frame);
}
export function drawMap(canvas, state, who, goal, large = false, motion, now, preset) {
  if (!canvas || !canvas.clientWidth) return;
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    d = preset === 'cpu' ? 1 : Math.min(preset === 'low' ? 1.25 : 1.75, devicePixelRatio);
  if (
    canvas.width !== Math.round(w * d) ||
    canvas.height !== Math.round(h * d)
  ) {
    canvas.width = Math.round(w * d);
    canvas.height = Math.round(h * d);
  }
  const g = canvas.getContext('2d');
  g.setTransform(d, 0, 0, d, 0, 0);
  g.fillStyle = '#18393c';
  g.fillRect(0, 0, w, h);
  const scale = Math.min(w, h) / 149,
    ox = w / 2,
    oy = h / 2,
    xy = (x, z) => [ox + x * scale, oy + z * scale];
  function rect(x, z, ww, hh, c) {
    g.fillStyle = c;
    g.fillRect(ox + x * scale, oy + z * scale, ww * scale, hh * scale);
  }
  function line(points, c, width) {
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.strokeStyle = c;
    g.lineWidth = width;
    g.stroke();
  }
  rect(-68, -68, 136, 136, '#4b685a');
  for (const t of ROADS) {
    rect(t - 2, -67, 4, 134, '#899487');
    rect(-67, t - 2, 134, 4, '#899487');
  }
  rect(-68, 9, 136, 12, '#508996');
  for (const b of [-60, 0, 60])
    rect(b - 2.8, 9, 5.6, 12, b === 0 && state.closed ? '#d16f49' : '#cbba91');
  for (const b of buildings)
    rect(b.x - b.w / 2, b.z - b.d / 2, b.w, b.d, '#677a73');
  const me = state.players.find((p) => p.id === who);
  if (me && goal) {
    const key = [me.x, me.z, goal.id, me.vehicle, state.closed].join('/');
    if (paths.get(canvas)?.key !== key) paths.set(canvas, {
      key, points: route(me, goal, state.closed, me.vehicle === 'heli').points,
    });
    const pts = paths.get(canvas).points;
    g.setLineDash([3, 3]);
    line(
      pts.map((p) => xy(p.x, p.z)),
      '#ffe789',
      large ? 3 : 1.5,
    );
    g.setLineDash([]);
  }
  g.save();
  g.beginPath();
  g.rect(0, 0, w, h);
  g.arc(ox, oy, state.storm * scale, 0, Math.PI * 2, true);
  g.fillStyle = '#5879ad45';
  g.fill('evenodd');
  g.restore();
  g.beginPath();
  g.arc(ox, oy, state.storm * scale, 0, Math.PI * 2);
  g.strokeStyle = '#9fc3e5';
  g.lineWidth = 1;
  g.stroke();
  for (const s of STATIONS) {
    let [x, y] = xy(s.x, s.z);
    g.fillStyle = s.color;
    const sz = s.id === 'base' ? 5 : 3;
    g.fillRect(x - sz, y - sz, sz * 2, sz * 2);
    if (large) {
      g.fillStyle = '#102c2c';
      g.font = 'bold 11px system-ui';
      const tx = Math.max(2, Math.min(w - 64, x + 5));
      g.fillRect(tx - 1, y - 13, g.measureText(s.name).width + 4, 14);
      g.fillStyle = '#fff5d7';
      g.fillText(s.name, tx, y - 2);
    }
  }
  for (const p of state.players) {
    const pos = motion?.sample(p.id, now) || p;
    const [x, y] = xy(pos.x, pos.z);
    g.save();
    g.translate(x, y);
    g.rotate(-pos.dir);
    g.fillStyle = COLORS[p.slot];
    g.strokeStyle = p.id === who ? '#fff' : '#163036';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, 7);
    g.lineTo(-5, -4);
    g.lineTo(5, -4);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
    if (large) {
      g.font = 'bold 12px system-ui';
      g.fillStyle = '#fff';
      g.fillText(p.name, x - 4, y + 17);
    }
  }
  g.fillStyle = '#e4f2db';
  g.font = 'bold 11px monospace';
  g.fillText('N ↑', 6, 15);
}
