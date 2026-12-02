import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BANK,
  correct,
  parseAnswer,
  assign,
  publicTask,
} from '../game/math.js';
import {
  roomNew,
  playerNew,
  student,
  teacher,
  tick,
  snapshot,
  trigger,
} from '../game/engine.js';
import {
  STATIONS,
  START,
  SAFE,
  route,
  eta,
  passable,
  traverse,
  METRES,
  CLOCK,
  dist,
  buildings,
} from '../public/js/world.js';
import { csv } from '../server.js';
const setup = (n = 4) => {
  const r = roomNew('123456');
  for (let i = 0; i < n; i++) playerNew(r, '隊員' + i, i).online = true;
  teacher(r, { op: 'start' });
  return r;
};
test('144 unique exercises, reverse checks, topic coverage, independent answer oracle and input units', () => {
  assert.equal(new Set(BANK.map((x) => x.text)).size, 144);
  const oracle = [
    (k) => 2 * (3 + k),
    (k) => 2 * k,
    (k) => 10 * k,
    (k) => (k + 2) * 3.6,
    (k) => 6 * k,
    (k) => 1000 * k,
    (k) => 48 + k * 5,
    (k) => 30 * k,
    (k) => 4 * k + 2,
    (k) => 10 * k + 6,
    (k) => k + 6,
    (k) => 6 * k,
    (k) => 15 * k + 2,
    (k) => 6,
    (k) => 24,
    (k) => (k % 2 === 0 ? 2 : 1),
    (k) => 2 * k + 4,
    (k) => 3 * (12 - k),
  ];
  for (const q of BANK) {
    const [i, k] = q.id.slice(1).split('-').map(Number);
    assert.ok(Math.abs(q.answer - oracle[i - 1](k)) < 1e-6);
    assert.ok(correct(String(q.answer), q));
    assert.ok(!correct(String(q.answer + 1), q));
  }
  const q = { unit: '分鐘', answer: 0.5 };
  for (const a of ['1/2', '０．５分鐘', '0.50 min']) assert.ok(correct(a, q));
  for (const a of ['1/0', '0.5 公里', '', null, 'Infinity', '-1', '1e2'])
    assert.ok(!Number.isFinite(parseAnswer(a, q)));
  const p = setup().players[0];
  const ids = new Set();
  for (let i = 0; i < 12; i++) ids.add(assign(p, 'base', 1).id);
  assert.equal(ids.size, 12);
});
test('Every station and spawn has a walkable way to the centre with either bridge state', () => {
  for (const closed of [true, false])
    for (const p of [...STATIONS, ...START]) {
      const path = route(p, SAFE, closed);
      assert.ok(Number.isFinite(path.metres));
      for (let i = 1; i < path.points.length; i++) {
        const a = path.points[i - 1],
          b = path.points[i],
          n = Math.max(1, Math.ceil(dist(a, b) * 2));
        for (let j = 0; j <= n; j++)
          assert.ok(
            passable(
              a.x + ((b.x - a.x) * j) / n,
              a.z + ((b.z - a.z) * j) / n,
              closed,
            ),
          );
      }
    }
  const p = { x: 0, z: 6 };
  traverse(p, 0, 28, true);
  assert.ok(p.z <= 9);
  const b = buildings[0],
    w = { x: b.x - b.w / 2 - 2, z: b.z };
  traverse(w, b.w + 8, 0, false);
  assert.ok(w.x < b.x - b.w / 2);
  const edge = { x: 65, z: 60 };
  traverse(edge, 99, 0, false);
  assert.ok(edge.x <= 66);
});
test('Movement units, real/sim clock, pause, storm, events, co-op, final plan and records', () => {
  const r = setup(),
    [a, b] = r.players;
  Object.assign(a, { x: 0, z: -40 });
  student(r, a, { op: 'move', dx: 0, dz: 1 });
  const z = a.z;
  tick(r, 0.4);
  assert.ok(Math.abs((a.z - z) * METRES - (4 / 3.6) * CLOCK * 0.4) < 1e-8);
  assert.equal(eta(1000, 4), 900);
  teacher(r, { op: 'pause' });
  const time = r.elapsed;
  tick(r, 1);
  assert.equal(time, r.elapsed);
  teacher(r, { op: 'resume' });
  trigger(r, 'rain');
  assert.equal(snapshot(r, a).players[0].speed, 3);
  trigger(r, 'storm');
  const radius = r.storm;
  tick(r, 0.2);
  assert.ok(r.storm < radius);
  teacher(r, { op: 'give', target: a.id, value: 'fuel' });
  Object.assign(b, { x: a.x, z: a.z });
  student(r, a, { op: 'trade', target: b.id, value: 'fuel' });
  assert.equal(b.items.fuel, 1);
  teacher(r, { op: 'unlock', target: a.id, value: 'van' });
  student(r, a, { op: 'vehicle', value: 'van' });
  student(r, b, { op: 'ride', target: a.id });
  tick(r, 0.1);
  assert.equal(b.x, a.x);
  teacher(r, { op: 'phase', value: 4 });
  Object.assign(a, STATIONS.find((s) => s.id === 'npc') && { x: 61, z: 32 });
  teacher(r, { op: 'give', target: a.id, value: 'gear' });
  student(r, a, { op: 'interact', value: 'npc' });
  assert.ok(!Object.hasOwn(publicTask(a.task), 'answer'));
  student(r, a, { op: 'answer', qid: a.task.qid, value: '9999' });
  assert.ok(a.task);
  student(r, a, { op: 'hint' });
  student(r, a, { op: 'answer', qid: a.task.qid, value: a.task.answer });
  assert.ok(a.carry);
  Object.assign(a, SAFE);
  student(r, a, { op: 'interact', value: 'base' });
  assert.equal(r.rescues, 1);
  teacher(r, { op: 'phase', value: 5 });
  for (const p of r.players) {
    student(r, p, { op: 'final' });
    assert.ok(r.plan.flight <= r.plan.window);
    assert.ok(snapshot(r, p).plan.rows.every((row) => !Object.hasOwn(row, 'air')));
    assert.equal(snapshot(r, null, true).plan.rows[p.slot].air, p.task.answer);
    for (let i = 0; i < 2; i++)
      student(r, p, { op: 'answer', qid: p.task.qid, value: p.task.answer });
    assert.ok(p.ready);
  }
  for (const p of r.players) {
    Object.assign(p, SAFE);
    student(r, p, { op: 'interact', value: 'base' });
  }
  assert.ok(r.players.every((x) => x.evacuated));
  assert.equal(r.status, 'ended');
  assert.match(csv(r), /來|居民/);
});
test('Clock traverses all seven phases in 40 minutes; extension shifts deadlines and retains scalable ETA', () => {
  const r = setup();
  r.auto = false;
  const seen = new Set([r.stage]);
  for (let i = 0; i < 2400; i++) {
    tick(r, 1);
    seen.add(r.stage);
  }
  assert.deepEqual([...seen], [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(r.status, 'ended');
  assert.equal(r.elapsed, 2400);
  const s = setup();
  teacher(s, { op: 'time', value: 120 });
  for (let i = 0; i < 301; i++) tick(s, 1);
  assert.equal(s.stage, 0);
  assert.equal(s.duration, 2520);
});
test('Four-seat aircraft collects the actual team and lands, within its feasible window', () => {
  const r = setup();
  r.auto = false;
  teacher(r, { op: 'phase', value: 5 });
  r.rescues = 1;
  const [driver, rider] = r.players;
  Object.assign(driver, { vehicle: 'van', fuel: 5 });
  Object.assign(rider, { x: driver.x, z: driver.z, onboard: driver.id });
  for (const p of r.players) {
    student(r, p, { op: 'final' });
    while (p.task)
      student(r, p, { op: 'answer', value: p.task.answer, qid: p.task.qid });
  }
  const [drive, ride] = r.plan.rows;
  assert.equal(drive.energy, ride.energy);
  assert.ok(drive.walkMetres > 0);
  assert.equal(ride.ground, drive.ground);
  assert.equal(drive.ground, Math.ceil(eta(5 / 0.12, 48) + eta(drive.m - 5 / 0.12, 4)));
  student(r, r.players[0], { op: 'dispatch' });
  const seen = new Set();
  let seconds = 0;
  for (; seconds < 90 && r.flight; seconds += 0.1) {
    tick(r, 0.1);
    for (const id of r.flight?.onboard || []) seen.add(id);
  }
  assert.equal(seen.size, 4);
  assert.equal(r.status, 'ended');
  assert.ok(seconds * CLOCK < r.plan.window);
  assert.ok(r.players.every((p) => p.evacuated && dist(p, SAFE) === 0));
});
test('Mistake categories guide teachers without disclosing answers or grading unit errors as correct', async () => {
  const { errorFeedback } = await import('../game/math.js');
  const q = BANK.find((q) => q.id === 'Q01-1');
  assert.equal(errorFeedback('480', q).kind, '時間單位換算');
  assert.equal(errorFeedback('8000', q).kind, '距離單位換算');
  assert.equal(errorFeedback('8分鐘', q).kind, '答案格式或單位');
  const r = setup();
  const p = r.players[0];
  teacher(r, { op: 'assign', target: p.id, value: q.id });
  student(r, p, { op: 'answer', qid: p.task.qid, value: '480' });
  assert.equal(
    snapshot(r, null, true).players[0].summary.mistakes['時間單位換算'],
    1,
  );
});
test('Inventory utilities, signal requests, private difficulty, bridge control, power and timed effects', () => {
  const r = setup();
  const [p, other] = r.players;
  const give = (value) => teacher(r, { op: 'give', target: p.id, value });
  const use = (value) => student(r, p, { op: 'use', value });
  give('bikeKey');
  use('bikeKey');
  assert.equal(p.vehicle, 'bike');
  give('carKey');
  use('carKey');
  assert.equal(p.vehicle, 'car');
  trigger(r, 'fault');
  assert.equal(p.vehicle, 'walk');
  assert.ok(p.damaged);
  use('tool');
  assert.ok(!p.damaged);
  p.fuel = 1;
  give('fuel');
  use('fuel');
  assert.equal(p.fuel, 100);
  p.battery = 1;
  give('battery');
  use('battery');
  assert.equal(p.battery, 100);
  teacher(r, { op: 'road', value: true });
  give('pass');
  use('pass');
  assert.ok(!r.closed);
  use('gps');
  assert.ok(p.gps);
  use('radio');
  assert.ok(p.request);
  const limit = r.duration;
  give('time');
  use('time');
  assert.equal(r.duration, limit + 60);
  trigger(r, 'supply');
  give('crate');
  use('crate');
  assert.ok(p.items.gear && p.items.time);
  teacher(r, { op: 'difficulty', target: p.id, value: 3 });
  assert.equal(p.level, 3);
  assert.equal(other.level, 1);
  teacher(r, { op: 'assign', target: p.id, value: 'Q16-2' });
  use('hint');
  assert.ok(p.task.hints);
  teacher(r, { op: 'freeze', target: p.id });
  assert.throws(() => student(r, p, { op: 'move', dx: 1, dz: 0 }));
  teacher(r, { op: 'freeze', target: p.id });
  student(r, p, { op: 'cancelTask' });
  teacher(r, { op: 'unlock', target: p.id, value: 'bus' });
  trigger(r, 'delay');
  student(r, p, { op: 'vehicle', value: 'bus' });
  assert.ok(p.wait > 8);
  for (let i = 0; i < 21; i++) tick(r, 1);
  assert.equal(p.wait, 0);
  r.storm = 5;
  r.weather = 0;
  assert.equal(snapshot(r, p).players[0].speed, 16.8);
});
test('Field estimates use the current road network and freeze their answer while conditions change',()=>{
 const r=setup(),p=r.players[0];
 teacher(r,{op:'phase',value:2});const bus=STATIONS.find(v=>v.id==='bus');Object.assign(p,{x:bus.x,z:bus.z});
 trigger(r,'rain');trigger(r,'delay');student(r,p,{op:'interact',value:'bus'});
 const q=p.task;assert.match(q.id,/^FIELD-BUS/);assert.equal(q.unit,'秒');
 const m=Math.ceil(route(p,SAFE,false).metres);
 assert.equal(q.answer,26+Math.ceil(m/5));assert.ok(!Object.hasOwn(publicTask(q),'answer'));
 r.weather=r.delay=0;student(r,p,{op:'answer',qid:q.qid,value:q.answer});assert.equal(p.vehicle,'bus');
 const b=STATIONS.find(v=>v.id==='bridge'),destination=STATIONS.find(v=>v.id==='rescue');
 Object.assign(p,{x:b.x,z:b.z});teacher(r,{op:'road',value:true});teacher(r,{op:'difficulty',value:2,target:p.id});
 student(r,p,{op:'interact',value:'bridge'});const bridge=p.task;assert.match(bridge.id,/^FIELD-BRIDGE/);
 const secs=closed=>Math.ceil(Math.ceil(route(p,destination,closed).metres)/(48/3.6));
 assert.equal(bridge.answer,secs(true)-secs(false));student(r,p,{op:'answer',qid:bridge.qid,value:bridge.answer});assert.equal(r.closed,false);
 teacher(r,{op:'road',value:true});student(r,p,{op:'interact',value:'bridge'});assert.ok(!p.task.id.startsWith('FIELD-'));
 student(r,p,{op:'cancelTask'});p.topic='求時間';student(r,p,{op:'interact',value:'bridge'});assert.equal(p.task.topic,'求時間');
});

test('An empty room waits, and rosters of one, two, three or four can complete rescue and extraction', () => {
  const empty = roomNew('000001');
  assert.throws(() => teacher(empty, { op: 'start' }));
  assert.throws(() => teacher(empty, { op: 'phase', value: 5 }));
  playerNew(empty, '尚未連線', 0);
  assert.throws(() => teacher(empty, { op: 'start' }));

  for (const headcount of [1, 2, 3, 4]) {
    const room = setup(headcount);
    const rescuer = room.players[0];
    room.auto = false;
    function solve(p) {
      const task = p.task;
      assert.ok(task);
      student(room, p, { op: 'answer', qid: task.qid, value: task.answer });
    }
    function walkTo(stationId) {
      const station = STATIONS.find((s) => s.id === stationId);
      const path = route(rescuer, station, room.closed);
      for (const waypoint of path.points.slice(1)) {
        for (let i = 0; i < 4000 && dist(rescuer, waypoint) > 0.15; i++) {
          const dx = waypoint.x - rescuer.x, dz = waypoint.z - rescuer.z;
          const length = Math.hypot(dx, dz);
          student(room, rescuer, { op: 'move', dx: dx / length, dz: dz / length });
          tick(room, 0.05);
        }
        assert.ok(dist(rescuer, waypoint) <= 0.15, 'reachable: ' + stationId);
      }
      student(room, rescuer, { op: 'move', dx: 0, dz: 0 });
      student(room, rescuer, { op: 'interact', value: stationId });
    }
    teacher(room, { op: 'phase', value: 4 });
    walkTo('rescue');
    solve(rescuer);
    assert.equal(rescuer.items.gear, 1);
    walkTo('npc');
    solve(rescuer);
    assert.equal(rescuer.carry, true);
    walkTo('base');
    assert.equal(room.rescues, 1);
    for (const member of room.players.slice(1)) {
      assert.equal(room.teamUnlock, false);
      teacher(room, { op: 'assign', target: member.id, value: 'Q01-1' });
      solve(member);
    }
    assert.equal(room.teamUnlock, true);
    teacher(room, { op: 'phase', value: 5 });
    for (const member of room.players) {
      assert.throws(() => student(room, rescuer, { op: 'dispatch' }));
      student(room, member, { op: 'final' });
      solve(member);
      solve(member);
      assert.ok(member.ready);
    }
    assert.equal(room.plan.rows.length, headcount);
    student(room, rescuer, { op: 'dispatch' });
    assert.equal(room.flight.order.length, headcount);
    for (let i = 0; room.flight && i < 2000; i++) tick(room, 0.1);
    assert.equal(room.status, 'ended');
    assert.ok(room.players.every((member) => member.evacuated));
  }
});
