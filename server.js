import http from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { randomInt, createHash, timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import {
  roomNew,
  playerNew,
  teacher,
  student,
  tick,
  snapshot,
  summary,
} from './game/engine.js';
import { openStorage } from './game/storage.js';
import { BANK } from './game/math.js';

const VERSION = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version;
const pages = new Map(),
  root = new URL('./public/', import.meta.url);
function asset(path, type, url) {
  pages.set(path, { type, body: readFileSync(url) });
}
for (const [path, file] of [
  ['/', 'index'],
  ['/teacher', 'teacher'],
  ['/student', 'student'],
])
  asset(path, 'text/html', new URL(file + '.html', root));
asset('/style.css', 'text/css', new URL('style.css', root));
for (const file of readdirSync(new URL('js/', root)))
  if (file.endsWith('.js'))
    asset('/js/' + file, 'text/javascript', new URL('js/' + file, root));
for (const [path, file] of [
  ['three.module.js', 'three.module.min.js'],
  ['three.core.js', 'three.core.min.js'],
  ['three.core.min.js', 'three.core.min.js'],
])
  asset(
    '/vendor/' + path,
    'text/javascript',
    new URL('./node_modules/three/build/' + file, import.meta.url),
  );
const hash = (v) => createHash('sha256').update(v).digest();
const send = (ws, data) => {
  if (ws.readyState === 1 && ws.bufferedAmount < 300000)
    ws.send(JSON.stringify(data));
};
const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[\s]*[=+@\-]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
};
export function csv(r) {
  const rows = [
    [
      '學生',
      '題型',
      '題號',
      '題目',
      '提交值',
      '正確答案',
      '單位',
      '結果',
      '可能需要複習',
      '首次提交',
      '累計作答秒數',
      '提示次數',
    ],
  ];
  for (const p of r.players)
    for (const a of p.answers)
      rows.push([
        p.name,
        a.topic,
        a.id,
        a.text,
        a.input,
        a.expected,
        a.unit,
        a.ok ? '答對' : '待修正',
        a.mistake || '',
        a.first ? '是' : '否',
        a.time,
        a.hints,
      ]);
  rows.push(
    [],
    [
      '學生',
      '任務數',
      '答題次數',
      '正確次數',
      '首次答對',
      '不同題次',
      '提示',
      '救援居民',
      '協助隊友',
      '需加強',
    ],
  );
  for (const p of r.players) {
    const s = summary(p);
    rows.push([
      p.name,
      s.done,
      s.n,
      s.right,
      s.first,
      s.ids,
      s.hints,
      s.rescues,
      s.help,
      s.focus,
    ]);
  }
  return '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}
export function createServer({
  teacherKey = process.env.TEACHER_KEY,
  stepMs = 60,
  statePath = process.env.ROOM_STATE_PATH,
} = {}) {
  const storage = openStorage(
    statePath,
    hash(teacherKey || '').toString('hex'),
  );
  const rooms = storage.rooms,
    failures = new Map();
  const save = () => {
    try {
      storage.save();
    } catch {
      console.error('Room checkpoint could not be saved');
    }
  };
  const server = http.createServer((req, res) => {
    const path = (req.url || '/').split('?')[0],
      headers = {
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'same-origin',
        'Cache-Control': 'no-cache',
        'Content-Security-Policy':
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' wss:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      };
    const reply = (code, type, body) => {
      res.writeHead(code, {
        ...headers,
        'Content-Type': type + '; charset=utf-8',
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    if (!['GET', 'HEAD'].includes(req.method))
      return reply(405, 'text/plain', 'Method not allowed');
    if (path === '/health')
      return reply(
        200,
        'application/json',
        JSON.stringify({
          status: 'ok',
          version: VERSION,
          commit: process.env.RENDER_GIT_COMMIT || null,
        }),
      );
    const file = pages.get(path);
    if (!file) return reply(404, 'text/plain', '找不到頁面');
    reply(200, file.type, file.body);
  });
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 8192,
    perMessageDeflate: false,
  });
  server.on('upgrade', (req, socket, head) => {
    let valid = false;
    try {
      valid =
        !req.headers.origin ||
        new URL(req.headers.origin).host === req.headers.host;
    } catch {}
    if (!valid || req.url !== '/live') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) =>
      wss.emit('connection', ws, req),
    );
  });
  const broadcast = (r) => {
    const cache = new Map();
    for (const ws of wss.clients)
      if (ws.room === r) {
        const who = ws.player || null;
        if (!cache.has(who)) cache.set(who, snapshot(r, who, !who));
        send(ws, { type: 'state', state: cache.get(who) });
      }
  };
  wss.on('connection', (ws, req) => {
    ws.alive = true;
    ws.on('pong', () => (ws.alive = true));
    const ip =
      req.socket.remoteAddress +
      '|' +
      String(req.headers['x-forwarded-for'] || '')
        .split(',')
        .at(-1)
        ?.trim();
    let burst = 0,
      epoch = Date.now(),
      last = 0;
    ws.on('error', () => {});
    ws.on('message', (raw) => {
      let m;
      try {
        if (Date.now() - epoch > 1000) {
          burst = 0;
          epoch = Date.now();
        }
        if (++burst > 65) throw Error('操作太頻繁，請稍候');
        m = JSON.parse(raw);
        if (!m || typeof m !== 'object') throw Error('訊息格式錯誤');
        if (!ws.room) {
          let r,
            p = null;
          if (m.op === 'create') {
            const f = failures.get(ip);
            if (f && f.count >= 14 && Date.now() - f.at < 60000)
              throw Error('驗證次數過多，請稍後再試');
            if (
              !teacherKey ||
              typeof m.key !== 'string' ||
              !timingSafeEqual(hash(m.key), hash(teacherKey))
            ) {
              failures.set(ip, {
                at: Date.now(),
                count: (f && Date.now() - f.at < 60000 ? f.count : 0) + 1,
              });
              throw Error('教師授權碼錯誤，請至 Render 環境設定確認');
            }
            if (rooms.size >= 100) throw Error('房間已滿，請稍後再試');
            let code;
            do {
              code = String(randomInt(100000, 1000000));
            } while (rooms.has(code));
            r = roomNew(code);
            rooms.set(code, r);
          } else {
            r = rooms.get(String(m.code));
            if (!r) throw Error('找不到房間，請確認六位代碼或向老師取得新代碼');
            if (m.op === 'join')
              p = playerNew(r, String(m.name || ''), m.avatar);
            else if (m.op === 'reconnect') {
              if (m.token !== r.teacher) {
                p = r.players.find((x) => x.token === m.token);
                if (!p) throw Error('連線憑證已失效');
              }
            } else throw Error('請先加入房間');
          }
          for (const old of wss.clients)
            if (old !== ws && old.room === r && old.player === p) {
              old.room = null;
              old.close(4002, 'session replaced');
            }
          ws.room = r;
          ws.player = p;
          r.touched = Date.now();
          if (p) p.online = true;
          else r.teacherOnline = true;
          send(ws, {
            type: 'session',
            code: r.code,
            id: p?.id || 'teacher',
            token: p?.token || r.teacher,
          });
          if (!p) send(ws, { type: 'bank', bank: BANK });
          broadcast(r);
          return;
        }
        const r = ws.room,
          p = ws.player;
        r.touched = Date.now();
        if (m.op === 'sync') {
          send(ws, { type: 'state', state: snapshot(r, p, !p) });
          return;
        }
        if (!Number.isSafeInteger(m.seq) || m.seq <= last) return;
        last = m.seq;
        if (m.op !== 'move') {
          const actor = p || r;
          actor.receipts ||= new Set();
          if (typeof m.rid !== 'string' || m.rid.length > 80)
            throw Error('請重新送出有效的操作');
          if (actor.receipts.has(m.rid)) {
            send(ws, { type: 'ack', op: m.op });
            return;
          }
          actor.receipts.add(m.rid);
          if (actor.receipts.size > 512)
            actor.receipts.delete(actor.receipts.values().next().value);
        }
        if (!p && m.op === 'csv') {
          send(ws, { type: 'csv', text: csv(r) });
          return;
        }
        if (p) student(r, p, m);
        else teacher(r, m);
        if (m.op !== 'move') {
          if (!p && m.op === 'clear')
            for (const client of wss.clients)
              if (client.room === r && client.player) {
                client.room = null;
                client.close(4003, 'roster cleared');
              }
          send(ws, { type: 'ack', op: m.op });
          broadcast(r);
          save();
        }
      } catch (e) {
        if (m?.op !== 'move')
          send(ws, { type: 'error', message: e.message, op: m?.op });
      }
    });
    ws.on('close', () => {
      if (!ws.room) return;
      const r = ws.room;
      if (ws.player) {
        ws.player.online = false;
        ws.player.dx = ws.player.dz = 0;
        ws.player.onboard = null;
      } else {
        r.teacherOnline = false;
        if (r.status === 'playing') teacher(r, { op: 'pause' });
      }
      broadcast(r);
    });
  });
  let clock = Date.now(),
    lastPush = 0,
    heartbeat = 0,
    saved = 0;
  const timer = setInterval(() => {
    const now = Date.now(),
      dt = Math.min(0.4, (now - clock) / 1000);
    clock = now;
    for (const [code, r] of rooms) {
      tick(r, dt);
      if (now - lastPush >= 180) broadcast(r);
      else if (r.status === 'playing') {
        // Motion uses each physics tick. Questions, inventory and logs stay on the slower channel.
        const frame = {
          type: 'motion', motionTime: r.clock * 1000, generation: r.generation, status: r.status,
          players: r.players.map(p => ({
            id: p.id, x: p.x, z: p.z, dir: p.dir, poseVersion: p.poseVersion || 0,
            vehicle: r.players.find(driver => driver.id === p.onboard)?.vehicle || p.vehicle,
          })),
          flight: r.flight && { x: r.flight.x, z: r.flight.z, dir: r.flight.dir, onboard: r.flight.onboard },
        };
        for (const ws of wss.clients) if (ws.room === r) send(ws, frame);
      }
      if (
        !r.teacherOnline &&
        !r.players.some((x) => x.online) &&
        now - r.touched > 7200000
      )
        rooms.delete(code);
    }
    if (now - lastPush >= 180) lastPush = now;
    if (now - saved >= 15000 && rooms.size) {
      save();
      saved = now;
    }
    if (now - heartbeat > 25000) {
      heartbeat = now;
      for (const [ip, f] of failures)
        if (now - f.at > 60000) failures.delete(ip);
      for (const ws of wss.clients) {
        if (!ws.alive) ws.terminate();
        else {
          ws.alive = false;
          ws.ping();
        }
      }
    }
  }, stepMs);
  timer.unref();
  server.on('close', () => {
    clearInterval(timer);
    wss.close();
  });
  server.stopGame = () => {
    save();
    for (const ws of wss.clients) ws.terminate();
    server.close();
  };
  return server;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const server = createServer();
  server.listen(Number(process.env.PORT || 3000), '0.0.0.0', () =>
    console.log('Evacuation Mission ready on port', server.address().port),
  );
  process.on('SIGTERM', () => server.stopGame());
}
