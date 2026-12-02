// Optional single-instance checkpoint on the operator's own persistent volume.
import {
  existsSync,
  readFileSync,
  writeFileSync,
  renameSync,
  mkdirSync,
} from 'node:fs';
import { dirname } from 'node:path';
import { passable, START } from '../public/js/world.js';
export function openStorage(file, teacherFingerprint) {
  const rooms = new Map();
  if (!file) return { rooms, save() {} };
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  if (existsSync(file)) {
    const doc = JSON.parse(readFileSync(file, 'utf8'));
    if (doc.version !== 1) throw Error('Unsupported room checkpoint version');
    if (doc.owner === teacherFingerprint)
      for (const room of doc.rooms) {
        if (Date.now() - (room.touched || 0) > 7200000) continue;
        if (room.status === 'playing') room.status = 'paused';
        room.teacherOnline = false;
        room.receipts = new Set(room.receipts || []);
        for (const p of room.players) {
          if (p.vehicle === 'heli' && !room.flight?.onboard.includes(p.id) &&
              !passable(p.x, p.z, room.closed, true))
            Object.assign(p, START[p.slot]);
          p.online = false;
          p.dx = p.dz = 0;
          p.hold = 0;
          p.receipts = new Set(p.receipts || []);
        }
        rooms.set(room.code, room);
      }
  }
  return {
    rooms,
    save() {
      const temp = file + '.tmp';
      const data = JSON.stringify(
        { version: 1, owner: teacherFingerprint, rooms: [...rooms.values()] },
        (key, val) =>
          key === 'cachedRoute'
            ? undefined
            : val instanceof Set
              ? [...val]
              : val,
      );
      writeFileSync(temp, data, { mode: 0o600 });
      renameSync(temp, file);
    },
  };
}
