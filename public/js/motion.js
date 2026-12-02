// Paint between authoritative simulation ticks, independent of HUD updates.
// Use the earliest recent arrival offset so network jitter does not alter speed.
import { flightClear, traverse } from './world.js';

export function createMotion() {
  const tracks = new Map();
  let offsets = [],
    clockOffset = 0,
    generation,
    playing,
    lastArrival = -Infinity;
  return {
    push(frame, now = performance.now()) {
      const time = frame.motionTime;
      if (!Number.isFinite(time)) return;
      if (
        generation !== frame.generation ||
        playing !== (frame.status === 'playing') ||
        now - lastArrival > 500
      ) {
        tracks.clear();
        offsets = [];
      }
      generation = frame.generation;
      playing = frame.status === 'playing';
      lastArrival = now;
      offsets.push(now - time);
      if (offsets.length > 30) offsets.shift();
      clockOffset = Math.min(...offsets);
      const samples = frame.flight
        ? [...frame.players, { ...frame.flight, id: 'shuttle' }]
        : frame.players;
      for (const id of tracks.keys())
        if (!samples.some((p) => p.id === id)) tracks.delete(id);
      for (const p of samples) {
        const mode = frame.flight?.onboard?.includes(p.id)
          ? 'shuttle'
          : p.vehicle;
        let history = tracks.get(p.id);
        const last = history?.at(-1);
        if (
          !last ||
          last.mode !== mode ||
          last.version !== p.poseVersion ||
          !playing ||
          time < last.time ||
          Math.hypot(last.x - p.x, last.z - p.z) > 16
        ) {
          history = [];
          tracks.set(p.id, history);
        } else if (time === last.time) history.pop();
        history.push({
          time,
          x: p.x,
          z: p.z,
          dir: p.dir,
          mode,
          version: p.poseVersion,
        });
        if (history.length > 12) history.shift();
      }
    },
    sample(id, now = performance.now()) {
      const points = tracks.get(id);
      if (!points?.length) return null;
      const t = now - clockOffset - 95;
      if (t <= points[0].time) return points[0];
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1],
          b = points[i];
        if (b.time < t) continue;
        const f = (t - a.time) / (b.time - a.time);
        const dx = (b.x - a.x) * f,
          dz = (b.z - a.z) * f;
        const result = {
          x: a.x + dx,
          z: a.z + dz,
          dir:
            a.dir +
            f * Math.atan2(Math.sin(b.dir - a.dir), Math.cos(b.dir - a.dir)),
        };
        if (a.mode === 'heli' && !flightClear(a.x, a.z, result.x, result.z)) {
          result.x = a.x;
          result.z = a.z;
          traverse(result, dx, dz, false, true);
        }
        return result;
      }
      return points.at(-1);
    },
  };
}
