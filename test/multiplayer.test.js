import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { createServer } from '../server.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
async function client(url) {
  const ws = new WebSocket(url),
    backlog = [],
    waiters = [];
  let seq = 0;
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    const i = waiters.findIndex((w) => w.match(m));
    if (i >= 0) waiters.splice(i, 1)[0].resolve(m);
    else {
      backlog.push(m);
      if (backlog.length > 80) backlog.shift();
    }
  });
  await once(ws, 'open');
  return {
    ws,
    send(op, extra = {}) {
      ws.send(
        JSON.stringify({ op, seq: ++seq, rid: crypto.randomUUID(), ...extra }),
      );
    },
    wait(match) {
      const i = backlog.findIndex(match);
      if (i >= 0) return Promise.resolve(backlog.splice(i, 1)[0]);
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(
          () => reject(Error('missing expected response')),
          5000,
        );
        waiters.push({
          match,
          resolve: (m) => {
            clearTimeout(timeout);
            resolve(m);
          },
        });
      });
    },
  };
}
test('Independent rooms, role permissions, duplicate receipts, refreshing, replacing sessions and checkpoint restore', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'evac-test-')),
    file = join(dir, 'state.json'),
    opts = { teacherKey: 'local-only', statePath: file };
  let server = createServer(opts);
  const listen = async () => {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    return 'ws://127.0.0.1:' + server.address().port + '/live';
  };
  let url = await listen();
  const all = [];
  const open = async (op, data) => {
    const c = await client(url);
    all.push(c);
    c.send(op, data);
    return c;
  };
  t.after(async () => {
    for (const c of all) c.ws.terminate();
    server.stopGame();
    rmSync(dir, { recursive: true, force: true });
  });
  const bad = await open('create', { key: 'wrong' });
  assert.equal((await bad.wait((m) => m.type === 'error')).op, 'create');
  const t1 = await open('create', { key: 'local-only' }),
    a = await t1.wait((m) => m.type === 'session');
  const t2 = await open('create', { key: 'local-only' }),
    b = await t2.wait((m) => m.type === 'session');
  assert.notEqual(a.code, b.code);
  const joiner = await open('join', { code: a.code, name: '一' }),
    ss = await joiner.wait((m) => m.type === 'session');
  for (const name of ['二', '三', '四']) {
    const c = await open('join', { code: a.code, name });
    await c.wait((m) => m.type === 'session');
  }
  t1.send('start');
  await t1.wait((m) => m.type === 'ack' && m.op === 'start');
  joiner.send('pause');
  await joiner.wait((m) => m.type === 'error' && m.op === 'pause');
  const unique = crypto.randomUUID();
  for (let i = 0; i < 2; i++)
    t1.send('give', { target: ss.id, value: 'fuel', rid: unique });
  await t1.wait(
    (m) => m.type === 'state' && m.state.players[0]?.items?.fuel === 1,
  );
  const outsider = await open('reconnect', { code: b.code, token: ss.token });
  await outsider.wait((m) => m.type === 'error');
  const replaced = once(joiner.ws, 'close');
  const again = await open('reconnect', { code: a.code, token: ss.token });
  await again.wait((m) => m.type === 'session');
  assert.equal((await replaced)[0], 4002);
  const close = once(server, 'close');
  server.stopGame();
  await close;
  server = createServer(opts);
  url = await listen();
  const restored = await open('reconnect', { code: a.code, token: a.token });
  const state = (await restored.wait((m) => m.type === 'state')).state;
  assert.equal(state.players.length, 4);
  assert.equal(state.status, 'paused');
  assert.equal(state.players[0].items.fuel, 1);
  const other = await open('reconnect', { code: b.code, token: b.token });
  assert.equal(
    (await other.wait((m) => m.type === 'state')).state.players.length,
    0,
  );
});
