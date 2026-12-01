import { readdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { BANK } from '../game/math.js';
for (const dir of ['game', 'public/js', 'scripts'])
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.js')))
    execFileSync(process.execPath, ['--check', dir + '/' + f]);
execFileSync(process.execPath, ['--check', 'server.js']);
for (const name of ['index', 'student', 'teacher'])
  if (!readFileSync('public/' + name + '.html', 'utf8').includes('zh-Hant-TW'))
    throw Error('Missing locale');
if (BANK.length < 60) throw Error('Question bank incomplete');
console.log(
  'Browser modules, server, pages and ' +
    BANK.length +
    ' dispatch exercises validated.',
);
