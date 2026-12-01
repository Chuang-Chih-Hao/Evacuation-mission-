import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from '../server.js';
test('HTTP routes, preparation status, health and missing path',async t => {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server,'listening');
  t.after(() => server.close());
  const root = 'http://127.0.0.1:' + server.address().port;
  for (const path of ['/','/teacher','/student']) {
    const response = await fetch(root + path);
    assert.equal(response.status,200);
    assert.match(await response.text(),/遊戲準備中/);
  }
  assert.equal((await (await fetch(root+'/health')).json()).status,'ok');
  assert.equal((await fetch(root+'/missing')).status,404);
});
