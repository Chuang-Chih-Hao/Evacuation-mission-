import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from '../server.js';
import manifest from '../package.json' with { type: 'json' };
test('Production HTTP routes and health', async (t) => {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.stopGame());
  const url = 'http://127.0.0.1:' + server.address().port;
  for (const path of [
    '/',
    '/teacher',
    '/student',
    '/js/client.js',
    '/vendor/three.core.js',
    '/vendor/three.core.min.js',
  ])
    assert.equal((await fetch(url + path)).status, 200);
  assert.equal((await (await fetch(url + '/health')).json()).version, manifest.version);
  assert.equal((await fetch(url + '/game/math.js')).status, 404);
});
