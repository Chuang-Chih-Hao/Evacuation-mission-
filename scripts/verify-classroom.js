import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket } from 'ws';

const production = 'https://evacuation-mission.onrender.com';

async function waitFor(read, label, seconds = 12) {
  const expires = Date.now() + seconds * 1000;
  while (Date.now() < expires) {
    const result = read();
    if (result) return result;
    await delay(75);
  }
  throw Error('Timed out checking ' + label);
}

async function connection(origin, clients) {
  const socket = new WebSocket(origin.replace(/^http/, 'ws') + '/live', {
    origin,
    handshakeTimeout: 15000,
    followRedirects: false,
  });
  const feed = { state: null, session: null, bank: [], errors: [], csv: null };
  let seq = 0;
  clients.push(socket);
  socket.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.type === 'session') feed.session = m;
    if (m.type === 'state') feed.state = m.state;
    if (m.type === 'bank') feed.bank = m.bank;
    if (m.type === 'error') feed.errors.push(m.op);
    if (m.type === 'csv') feed.csv = m.text;
  });
  await once(socket, 'open');
  return {
    socket,
    feed,
    send(op, data = {}) {
      socket.send(
        JSON.stringify({ op, seq: ++seq, rid: randomUUID(), ...data }),
      );
    },
  };
}

export async function verifyClassroom({
  origin = production,
  teacherKey,
  expectedCommit,
}) {
  const url = new URL(origin);
  assert.ok(
    origin === production ||
      (url.protocol === 'http:' &&
        ['127.0.0.1', 'localhost'].includes(url.hostname)),
    'Unexpected verification origin',
  );
  assert.ok(teacherKey, 'Teacher environment variable is required');
  const get = async (path) => {
    const response = await fetch(origin + path, {
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
    });
    assert.equal(response.status, 200);
    return response.text();
  };
  const health = JSON.parse(await get('/health'));
  if (expectedCommit)
    assert.equal(
      health.commit,
      expectedCommit,
      'The public release differs from requested commit',
    );
  const pages = await Promise.all(['/', '/teacher', '/student'].map(get));
  assert.match(pages[0], /極速撤離行動/);
  assert.match(pages[1], /教師授權碼/);
  assert.match(pages[2], /房間代碼/);
  const clients = [];
  let host;
  try {
    host = await connection(origin, clients);
    host.send('create', { key: teacherKey });
    const room = await waitFor(
      () => host.feed.session,
      'teacher authentication',
    );
    const students = await Promise.all(
      Array.from({ length: 4 }, async (_, i) => {
        const c = await connection(origin, clients);
        c.send('join', {
          code: room.code,
          name: '驗收隊員' + (i + 1),
          avatar: i,
        });
        await waitFor(() => c.feed.session, 'individual admission');
        return c;
      }),
    );
    await waitFor(
      () => host.feed.state?.players.length === 4,
      'four registrations',
    );
    const fifth = await connection(origin, clients);
    fifth.send('join', { code: room.code, name: '滿房檢查' });
    await waitFor(() => fifth.feed.errors.includes('join'), 'capacity');
    host.send('start');
    await waitFor(
      () => students.every((c) => c.feed.state?.status === 'playing'),
      'game start',
    );
    const [p, peer] = students,
      id = p.feed.session.id;
    const mine = (c) => c.feed.state?.players.find((x) => x.id === id);
    p.send('pause');
    await waitFor(() => p.feed.errors.includes('pause'), 'role protection');
    host.send('assign', { target: id, value: 'Q01-1' });
    await waitFor(() => mine(p)?.task?.id === 'Q01-1', 'assigned question');
    const q = mine(p).task;
    assert.ok(!Object.hasOwn(q, 'answer'));
    assert.ok(!Object.hasOwn(mine(peer), 'task'));
    p.send('answer', { qid: q.qid, value: '99' });
    await waitFor(() => mine(host)?.task?.tries === 1, 'wrong submission');
    p.send('hint');
    await waitFor(() => mine(p)?.task?.hint, 'hint');
    p.send('answer', { qid: q.qid, value: '8' });
    await waitFor(() => mine(host)?.done === 1, 'correct submission');
    const request = randomUUID();
    for (let i = 0; i < 2; i++)
      host.send('give', { target: id, value: 'bikeKey', rid: request });
    await waitFor(() => mine(p)?.items?.bikeKey === 1, 'received bicycle key');
    p.send('use', { value: 'bikeKey' });
    await waitFor(() => mine(host)?.vehicle === 'bike', 'vehicle change');
    const before = mine(peer).x;
    p.send('move', { dx: before > 0 ? -1 : 1, dz: 0 });
    await waitFor(
      () => Math.abs(mine(peer).x - before) > 0.25,
      'peer movement',
    );
    host.send('pause');
    await waitFor(
      () => students.every((c) => c.feed.state.status === 'paused'),
      'pause',
    );
    const frozen = mine(peer).x,
      elapsed = peer.feed.state.elapsed;
    await delay(480);
    assert.equal(mine(peer).x, frozen);
    assert.equal(peer.feed.state.elapsed, elapsed);
    const token = p.feed.session.token;
    const closed = once(p.socket, 'close');
    p.socket.close();
    await closed;
    const restored = await connection(origin, clients);
    restored.send('reconnect', { code: room.code, token });
    await waitFor(
      () => mine(restored)?.vehicle === 'bike' && mine(restored)?.done === 1,
      'reconnection',
    );
    host.send('csv');
    await waitFor(() => host.feed.csv?.includes('Q01-1'), 'CSV export');
    host.send('clear');
    await waitFor(
      () => host.feed.state.players.length === 0,
      'test room cleanup',
    );
    console.log(
      'CLASSROOM_VERIFY_OK ' +
        (expectedCommit || 'local') +
        ' HTTP=4x200 WSS=teacher+4 capacity roles math reward movement pause reconnect csv cleanup',
    );
  } finally {
    if (host?.socket.readyState === 1 && host.feed.state?.players?.length) {
      host.send('clear');
      await delay(250);
    }
    for (const socket of clients) socket.terminate();
  }
}
