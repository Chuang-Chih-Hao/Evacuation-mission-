import { randomUUID } from 'node:crypto';
import { SAFE, eta, route, st } from '../public/js/world.js';

function busEstimate(room, player, effectiveSpeed) {
  if (!room.weather && !room.delay) return null;
  const metres = Math.ceil(route(player, SAFE, room.closed).metres);
  if (!Number.isFinite(metres) || metres <= 0) return null;
  const speed = Math.round(effectiveSpeed(room, { ...player, vehicle: 'bus', wait: 0 }) * 100) / 100;
  const wait = Math.ceil(8 + room.delay);
  const driving = Math.ceil(eta(metres, speed));
  const answer = wait + driving;
  return {
    id: 'FIELD-BUS-' + [metres, wait, Math.round(speed * 100)].join('-'),
    station: 'bus', topic: '等候與行車時間', goal: '確認現場公車班次', unit: '秒', answer,
    text: `【現場班次快照】從你的位置沿可通行道路到撤離中心約 ${metres} 公尺。此刻還要候車 ${wait} 秒。依目前${room.weather ? '雨勢' : '路況'}，公車預估時速 ${speed} 公里。按這個速率估算，從現在到抵達共需多少個模擬秒？先將行車秒數無條件進位，再加候車時間。`,
    hint: '先用「時速 ÷ 3.6」換算秒速，再用距離求行車時間。等車時也在倒數。',
    steps: `行車約 ${metres} ÷ (${speed} ÷ 3.6) 秒，無條件進位為 ${driving} 秒。加上候車 ${wait} 秒，共 ${answer} 秒。`,
  };
}

function bridgeEstimate(room, player, effectiveSpeed) {
  if (!room.closed) return null;
  const destination = st('rescue');
  const detour = Math.ceil(route(player, destination, true).metres);
  const direct = Math.ceil(route(player, destination, false).metres);
  if (!Number.isFinite(detour) || !Number.isFinite(direct) || direct >= detour) return null;
  const speed = Math.round(effectiveSpeed(room, { ...player, vehicle: 'van', wait: 0 }) * 100) / 100;
  const advanced = player.level >= 2;
  const t1 = Math.ceil(eta(detour, speed)), t2 = Math.ceil(eta(direct, speed));
  const answer = advanced ? t1 - t2 : detour - direct;
  const premise = `【中央橋現場勘查】目的地是河畔救援站。從你的位置繞行仍開放的橋，共 ${detour} 公尺；若讓中央橋恢復通行，路程是 ${direct} 公尺。`;
  return {
    id: 'FIELD-BRIDGE-' + [detour, direct, Math.round(speed * 100), +advanced].join('-'),
    station: 'bridge', topic: advanced ? '繞行時間比較' : '路線距離比較',
    goal: '回報繞行差異，開放中央橋', unit: advanced ? '秒' : '公尺', answer,
    text: premise + (advanced
      ? `以救援車目前預估時速 ${speed} 公里行駛，不計施工時間。兩條路的行車秒數各自無條件進位後，復通可省幾個模擬秒？`
      : '開放中央橋後，每趟單程少走幾公尺？'),
    hint: advanced ? '兩種方案使用相同速率。先求各自的行車秒數，再求差。' : '把繞行的距離減去復通後的距離。',
    steps: advanced
      ? `秒速為 ${speed} ÷ 3.6。兩案各用距離除以秒速，進位後分別是 ${t1} 秒、${t2} 秒，可省 ${answer} 秒。`
      : `${detour} − ${direct} = ${answer} 公尺。`,
  };
}

export function fieldTask(room, player, station, effectiveSpeed) {
  if (room.stage < 2 || room.stage > 4 || player.topic) return null;
  const make = { bus: busEstimate, bridge: bridgeEstimate }[station];
  const q = make?.(room, player, effectiveSpeed);
  if (!q || player.history.slice(-12).includes(q.id)) return null;
  player.history = [...player.history, q.id].slice(-60);
  return { ...q, level: player.level, qid: randomUUID(), age: 0, tries: 0, hints: 0 };
}
