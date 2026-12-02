import test from 'node:test';
import assert from 'node:assert/strict';
import {
  roomNew,
  playerNew,
  teacher,
  student,
  snapshot,
  tick,
  EVENTS,
} from '../game/engine.js';

function classroom() {
  const r = roomNew('123456');
  const students = ['甲', '乙'].map((name) => playerNew(r, name, 0));
  for (const p of students) p.online = true;
  teacher(r, { op: 'start' });
  return r;
}
const publish = (r, kind) => teacher(r, { op: 'event', value: kind });
const open = (r, p) =>
  student(r, p, { op: 'reportIncident', value: r.incident.brief.id });
const solve = (r, p) =>
  student(r, p, { op: 'answer', qid: p.task.qid, value: p.task.answer });

test('Only teachers can select events, change roads, or dispatch. Passing time never picks a classroom event', () => {
  const r = classroom(),
    [p] = r.players;
  for (const op of ['event', 'road', 'auto', 'dispatch']) {
    assert.throws(() => student(r, p, { op, value: 'bridge' }), /只有老師/);
  }
  teacher(r, { op: 'phase', value: 2 });
  tick(r, 250);
  assert.equal(r.incident, null);
  assert.equal(r.closed, false);
  assert.throws(
    () => student(r, p, { op: 'reportIncident', value: 'rain' }),
    /更新/,
  );
  assert.throws(() => publish(r, 'bogus'), /事件不存在/);
});

test('Seven event reports keep their snapshot, grant the promised outcome, and prevent duplicate rewards', () => {
  for (const kind of Object.keys(EVENTS)) {
    const r = classroom(),
      [p, other] = r.players;
    if (kind === 'fault')
      Object.assign(other, { vehicle: 'car', vehicles: ['walk', 'car'] });
    publish(r, kind);
    const { id } = r.incident.brief;
    assert.equal(snapshot(r, p).incident.id, id);
    assert.ok(!Object.hasOwn(snapshot(r, p).incident, 'question'));
    open(r, p);
    const q = p.task;
    assert.ok(
      q.purpose &&
        q.reward &&
        !Object.hasOwn(snapshot(r, p).players[0].task, 'answer'),
    );
    student(r, p, { op: 'answer', qid: q.qid, value: -1 });
    student(r, p, { op: 'cancelTask' });
    open(r, p);
    assert.equal(p.task.tries, 1);
    assert.equal(p.task.qid, q.qid);
    solve(r, p);
    assert.equal(p.reportedIncident, id);
    assert.equal(
      snapshot(r, null, true).players.filter((s) => s.reportDone).length,
      1,
    );
    assert.throws(() => open(r, p), /完成/);
    assert.throws(() =>
      student(r, p, { op: 'answer', qid: q.qid, value: q.answer }),
    );
    if (kind === 'bridge') assert.equal(r.closed, false);
    if (kind === 'rain') assert.ok(p.gps);
    if (kind === 'npc') assert.ok(p.items.gear);
    if (kind === 'delay') assert.ok(p.vehicles.includes('bus'));
    if (kind === 'supply') assert.ok(p.items.crate);
    if (kind === 'storm') assert.ok(p.items.time);
    if (kind === 'fault') assert.ok(!other.damaged && p.items.tool);
    open(r, other);
    assert.equal(other.task.answer, q.answer);
    solve(r, other);
  }
});

test('New dispatch supersedes only previous incident work, including delayed messages', () => {
  const r = classroom(),
    [p, peer] = r.players;
  teacher(r, { op: 'assign', target: peer.id, value: 'Q16-2' });
  const ordinary = peer.task;
  publish(r, 'fault');
  assert.match(r.incident.brief.impact, /改派/);
  open(r, p);
  const old = p.task;
  publish(r, 'npc');
  assert.equal(peer.task, ordinary);
  assert.equal(p.task, null);
  assert.throws(
    () => student(r, p, { op: 'reportIncident', value: old.incidentId }),
    /更新/,
  );
  assert.throws(() =>
    student(r, p, { op: 'answer', qid: old.qid, value: old.answer }),
  );
  assert.throws(() => open(r, peer), /先完成/);
  solve(r, peer);
  open(r, peer);
  assert.equal(peer.task.incidentId, r.incident.brief.id);
  teacher(r, { op: 'restart' });
  assert.equal(r.incident, null);
});
