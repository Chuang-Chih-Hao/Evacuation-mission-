import test from 'node:test';
import assert from 'node:assert/strict';
import { createMotion } from '../public/js/motion.js';
import {
  VEHICLES,
  METRES,
  CLOCK,
  flightClear,
  passable,
  route,
  traverse,
  SAFE,
  START,
  STATIONS,
} from '../public/js/world.js';
import {
  roomNew,
  playerNew,
  student,
  teacher,
  tick,
  snapshot,
} from '../game/engine.js';

test('Every travel mode advances smoothly between simulation ticks at its prescribed speed', () => {
  const room = roomNew('123456'),
    player = playerNew(room, '隊員', 0);
  player.online = true;
  teacher(room, { op: 'start' });
  for (const [vehicle, [, speed]] of Object.entries(VEHICLES)) {
    teacher(room, { op: 'unlock', target: player.id, value: vehicle });
    teacher(room, { op: 'safe', target: player.id });
    student(room, player, { op: 'vehicle', value: vehicle });
    if (vehicle === 'bus') tick(room, 8 / CLOCK);
    const motion = createMotion(),
      start = room.clock * 1000,
      arrival = 13000;
    for (let i = 0; i <= 7; i++) {
      const s = snapshot(room, player);
      motion.push(s, arrival + i * 60 + (i % 2 ? 12 : 0));
      student(room, player, { op: 'move', dx: 0, dz: -1 });
      tick(room, 0.06);
    }
    const velocity = ((speed / 3.6) * CLOCK) / METRES;
    for (let ms = 180; ms <= 390; ms += 10) {
      const p = motion.sample(player.id, arrival + 95 + ms);
      assert.ok(
        Math.abs(p.z + (velocity * ms) / 1000) < 0.00001,
        vehicle + ' at ' + ms,
      );
    }
    assert.ok(start < room.clock * 1000);
    teacher(room, { op: 'safe', target: player.id });
    motion.push(snapshot(room, player), arrival + 480);
    assert.equal(motion.sample(player.id, arrival + 480).z, 0);
  }
});
test('Low flight stops the whole aircraft at tall walls and permits open water and low roofs', () => {
  const p = { x: -60, z: -16 };
  assert.ok(flightClear(p.x, p.z, p.x, p.z));
  traverse(p, 80, 0, true, true);
  assert.ok(p.x <= -50.1 - 4 - 3.55);
  assert.ok(flightClear(p.x, p.z, p.x, p.z));
  const bank = { x: 29, z: 6 };
  traverse(bank, 0, 18, true, true);
  assert.equal(bank.z, 24);
  assert.ok(passable(-20.1, 47, false, true));
  assert.ok(!passable(-20.1, 47, false, false));
  const cornerX = -50.1 - 4 - 3.85,
    cornerZ = -16 - 6.5 - 3.85;
  assert.equal(
    flightClear(cornerX - 0.1, cornerZ + 0.2, cornerX + 0.2, cornerZ - 0.1),
    false,
  );
  const around = route({ x: -60, z: -16 }, { x: 0, z: -16 }, true, true);
  assert.ok(around.points.length > 2);
  for (const dest of [...START, ...STATIONS]) {
    const { points, metres } = route(SAFE, dest, true, true);
    assert.ok(Number.isFinite(metres));
    for (let i = 1; i < points.length; i++)
      assert.ok(
        flightClear(points[i - 1].x, points[i - 1].z, points[i].x, points[i].z),
      );
  }
});
test('A failed takeoff or landing preserves the pilot and vehicle', () => {
  const room = roomNew('123457'),
    p = playerNew(room, '飛行員', 0);
  p.online = true;
  teacher(room, { op: 'start' });
  teacher(room, { op: 'unlock', target: p.id, value: 'heli' });
  Object.assign(p, { x: -56, z: -16 });
  assert.throws(
    () => student(room, p, { op: 'vehicle', value: 'heli' }),
    /空間不足/,
  );
  assert.equal(p.vehicle, 'walk');
  Object.assign(p, SAFE);
  student(room, p, { op: 'vehicle', value: 'heli' });
  Object.assign(p, { x: 12, z: 15 });
  assert.throws(
    () => student(room, p, { op: 'vehicle', value: 'walk' }),
    /降落/,
  );
  assert.equal(p.vehicle, 'heli');
  assert.equal(p.x, 12);
});
