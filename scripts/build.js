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

// A release operator can verify an already-live commit from a separate Render build.
// The production credential stays in Render; ordinary builds run only local checks.
if (
  process.env.RENDER_GIT_COMMIT &&
  process.env.VERIFY_PUBLIC_COMMIT === process.env.RENDER_GIT_COMMIT
) {
  const { verifyClassroom } = await import('./verify-classroom.js');
  await verifyClassroom({
    teacherKey: process.env.TEACHER_KEY,
    expectedCommit: process.env.RENDER_GIT_COMMIT,
  });
  if (['yes','distributed'].includes(process.env.VERIFY_PUBLIC_BROWSER))
    execFileSync('bash', ['scripts/verify-browser.sh'], {
      stdio: 'inherit',
      timeout: 540000,
    });
}
