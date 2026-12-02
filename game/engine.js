import { fieldTask } from './field-tasks.js';
import { EVENT_NAMES, prepareIncident } from './incident.js';
import { randomUUID } from 'node:crypto';
import {
  BANK,
  LEVELS,
  assign,
  correct,
  errorFeedback,
  publicTask,
} from './math.js';
import {
  STATIONS,
  st,
  SAFE,
  START,
  STAGES,
  MINUTES,
  VEHICLES,
  ITEMS,
  METRES,
  CLOCK,
  dist,
  eta,
  route,
  traverse,
  passable,
} from '../public/js/world.js';
export const EVENTS = EVENT_NAMES;
const itemIds = Object.keys(ITEMS),
  vehIds = Object.keys(VEHICLES);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const key = () => randomUUID();
function demand(condition, message) {
  if (!condition) throw Error(message);
}
function note(room, msg, to = null) {
  room.seq++;
  room.log.push({ id: room.seq, msg, to, at: Math.round(room.elapsed) });
  if (room.log.length > 120) room.log.shift();
}
function starting(i) {
  return {
    ...START[i],
    dir: 0,
    dx: 0,
    dz: 0,
    vehicle: 'walk',
    vehicles: ['walk'],
    items: { radio: 1, hint: 1, gps: 1 },
    fuel: 100,
    battery: 100,
    hold: 0,
    wait: 0,
    damaged: false,
    onboard: null,
    carry: false,
    rescues: 0,
    help: 0,
    done: 0,
    answers: [],
    history: [],
    recentTopics: [],
    task: null,
    feedback: null,
    hints: 0,
    request: '',
    level: 1,
    topic: '',
    frozen: false,
    ready: false,
    evacuated: false,
    idle: 0,
    gps: false,
    session: 0,
    lastCmd: 0,
  };
}
export function roomNew(code) {
  return {
    code,
    teacher: key(),
    teacherOnline: false,
    players: [],
    status: 'lobby',
    elapsed: 0,
    duration: 2400,
    incident: null,
    stage: 0,
    flight: null,
    rescueOpen: false,
    deadlines: MINUTES.map((n) => n * 60),
    closed: false,
    weather: 0,
    delay: 0,
    supply: 0,
    storm: 110,
    stormTarget: 110,
    showSteps: false,
    level: 1,
    log: [],
    seq: 0,
    rescues: 0,
    teamUnlock: false,
    plan: null,
    generation: 0,
    clock: 0,
  };
}
export function playerNew(r, name, avatar) {
  demand(r.status === 'lobby', '本場已開始，請用原瀏覽器重新連線');
  demand(r.players.length < 4, '房間已有四名隊員');
  demand(
    name.trim().length >= 1 && name.trim().length <= 14,
    '暱稱限 1～14 字',
  );
  demand(!r.players.some((p) => p.name === name.trim()), '已有隊員使用此暱稱');
  const i = r.players.length,
    p = {
      ...starting(i),
      id: key(),
      token: key(),
      name: name.trim(),
      avatar: clamp(Number(avatar) || 0, 0, 3),
      slot: i,
      online: false,
    };
  p.level = r.level;
  r.players.push(p);
  note(r, p.name + ' 已集合');
  return p;
}
function give(p, id, count = 1) {
  demand(itemIds.includes(id), '道具不存在');
  p.items[id] = Math.min(99, (p.items[id] || 0) + count);
}
function take(p, id) {
  demand((p.items[id] || 0) > 0, '背包缺少這項道具');
  p.items[id]--;
}
function unlock(p, v) {
  demand(vehIds.includes(v), '交通工具不存在');
  if (!p.vehicles.includes(v)) p.vehicles.push(v);
}
function board(r, p, v) {
  demand(p.vehicles.includes(v), '尚未解鎖交通工具');
  if (v === 'car' || v === 'van')
    demand(!p.damaged && p.fuel > 0, '請先維修或加油');
  if (v === 'scooter') demand(!p.damaged && p.battery > 0, '請先更換電池');
  if (v === 'heli')
    demand(passable(p.x, p.z, r.closed, true), '旋翼周圍空間不足，請先移到開闊處起飛');
  if (p.vehicle === 'heli' && v !== 'heli')
    demand(passable(p.x, p.z, r.closed), '此處無法降落，請先飛到道路或空地');
  p.onboard = null;
  p.vehicle = v;
  p.wait = v === 'bus' ? 8 + r.delay : 0;
  p.dx = p.dz = 0;
  if (v !== 'van')
    for (const other of r.players)
      if (other.onboard === p.id) other.onboard = null;
}
export function speed(r, p) {
  const nominal = VEHICLES[p.vehicle][1];
  if (p.wait > 0) return 0;
  return (
    nominal *
    (r.weather > 0 && p.vehicle !== 'heli' ? 0.75 : 1) *
    (dist(p, SAFE) > r.storm && p.vehicle !== 'heli' ? 0.7 : 1)
  );
}
function closeBridge(r, value) {
  r.closed = value;
  if (value)
    for (const p of r.players)
      if (p.vehicle !== 'heli' && !r.flight?.onboard.includes(p.id) && Math.abs(p.x) < 5 && p.z > 8 && p.z < 22) {
        p.z = p.z < 15 ? 7.5 : 22.5;
        p.poseVersion = (p.poseVersion || 0) + 1;
      }
}
function phase(r, i) {
  // If dispatch is interrupted, put airborne passengers back on legal terrain.
  for (const id of r.flight?.onboard || []) {
    const p = r.players.find(member => member.id === id);
    if (p && !passable(p.x, p.z, r.closed, p.vehicle === 'heli')) {
      Object.assign(p, SAFE);
      p.poseVersion = (p.poseVersion || 0) + 1;
    }
  }
  r.flight = null;
  r.stage = i;
  if (i >= 3) r.stormTarget = Math.min(r.stormTarget, 76 - (i - 3) * 10);
  if (i === 4) note(r, '河畔救援站已接獲燈塔居民求助');
  if (i === 5) {
    r.plan = null;
    note(r, '每位隊員請開啟最終調度，提交自己的路線判斷');
  }
  if (i === 6) {
    r.status = 'ended';
    note(r, '課堂任務結算，老師可匯出學習紀錄');
  } else note(r, '進入「' + STAGES[i] + '」');
}
function changeTime(r, seconds) {
  r.duration = clamp(r.duration + seconds, r.elapsed + 10, 7200);
}
function extend(r, seconds) {
  const remaining = (r.deadlines || MINUTES.map((n) => n * 60)).slice();
  seconds = clamp(
    seconds,
    Math.max(
      r.elapsed + 10 - r.duration,
      r.elapsed + 1 - (remaining[r.stage + 1] ?? r.duration),
    ),
    7200 - r.duration,
  );
  for (let i = r.stage + 1; i < remaining.length; i++) remaining[i] += seconds;
  r.deadlines = remaining;
  changeTime(r, seconds);
}
export function trigger(r, id) {
  demand(Object.hasOwn(EVENTS, id), '事件不存在');
  if (id === 'rain') r.weather = 85;
  if (id === 'bridge') closeBridge(r, !r.closed);
  if (id === 'delay') {
    r.delay = 18;
    for (const p of r.players) if (p.wait > 0) p.wait += 18;
  }
  if (id === 'supply') r.supply = 100;
  if (id === 'storm') r.stormTarget = Math.max(22, r.stormTarget - 12);
  if (id === 'npc') r.rescueOpen = true;
  let affected;
  if (id === 'fault') {
    const p = r.players.find((p) =>
      ['car', 'van', 'scooter'].includes(p.vehicle),
    );
    if (p) {
      affected = p;
      p.damaged = true;
      board(r, p, 'walk');
      give(p, 'tool');
    } else {
      r.supply = 80;
    }
  }
  note(
    r,
    EVENTS[id] +
      (id === 'bridge' ? (r.closed ? '：改走東橋或西橋' : '：恢復通行') : ''),
  );
  return affected;
}
function publishIncident(r, kind) {
  demand(r.status === 'playing' && !r.flight, '請在遊戲進行中發布事件');
  const affected = trigger(r, kind);
  r.incident = prepareIncident(r, kind, affected, speed);
  for (const p of r.players) {
    if (p.task?.incidentId) {
      p.task = null;
      p.feedback = null;
    }
    p.heldReport = null;
  }
}
function openReport(r, p, id) {
  demand(r.incident && r.incident.brief.id === id, '老師已更新事件，請查看最新通知');
  demand(p.reportedIncident !== id && !p.evacuated, '已完成回報');
  demand(!p.task, '請先完成手中的題目，再回報事件');
  p.task = p.heldReport || { ...r.incident.question, qid:key(), age:0, tries:0, hints:0, level:p.level };
  p.heldReport = null;
  p.feedback = null;
  p.dx = p.dz = p.hold = 0;
}
function completeReport(r, p) {
  const {brief, affectedId} = r.incident;
  const first = !r.players.some(member => member.reportedIncident === brief.id);
  p.reportedIncident = brief.id;
  if (brief.kind === 'bridge') {
    if (first) closeBridge(r, false);
    give(p, 'pass');
  } else if (brief.kind === 'rain') p.gps = true;
  else if (brief.kind === 'delay') unlock(p, 'bus');
  else if (brief.kind === 'npc') give(p, 'gear');
  else if (brief.kind === 'storm') give(p, 'time');
  else if (affectedId) {
    const driver = r.players.find(member => member.id === affectedId);
    if (first && driver) {
      driver.damaged = false;
      driver.fuel = Math.max(driver.fuel, 25);
      driver.battery = Math.max(driver.battery, 25);
    }
    give(p, 'tool');
  } else give(p, 'crate');
  p.feedback.msg = '指揮中心已收到你的回報。' + brief.next;
}
export function tick(r, dt) {
  if (r.status === 'ended') {
    r.elapsed = Math.min(r.duration, r.elapsed + dt);
    return;
  }
  if (r.status !== 'playing') return;
  r.elapsed += dt;
  r.clock += dt;
  const bounds = r.deadlines || MINUTES.map((n) => n * 60);
  while (r.stage < 6 && r.elapsed >= bounds[r.stage + 1]) phase(r, r.stage + 1);
  if (r.elapsed >= r.duration && r.status !== 'ended') phase(r, 6);
  if (r.status === 'ended') return;
  r.storm +=
    Math.sign(r.stormTarget - r.storm) *
    Math.min(Math.abs(r.stormTarget - r.storm), dt * 1.1);
  for (const k of ['weather', 'delay', 'supply']) r[k] = Math.max(0, r[k] - dt);
  for (const p of r.players) {
    p.idle += dt;
    if (!p.online || p.frozen) continue;
    if (p.task) {
      p.task.age += dt;
      continue;
    }
    p.wait = Math.max(0, p.wait - dt * CLOCK);
    p.hold = Math.max(0, p.hold - dt);
    if (!p.hold || p.onboard || p.evacuated) continue;
    const len = Math.hypot(p.dx, p.dz);
    if (!len) continue;
    const stride = (((speed(r, p) / 3.6) * CLOCK) / METRES) * dt;
    const before = { x: p.x, z: p.z };
    traverse(
      p,
      (p.dx / len) * stride,
      (p.dz / len) * stride,
      r.closed,
      p.vehicle === 'heli',
    );
    const travelled = dist(before, p) * METRES;
    if (travelled > 0) p.dir = Math.atan2(p.dx, p.dz);
    if (['van', 'car', 'scooter'].includes(p.vehicle)) {
      const type = p.vehicle === 'scooter' ? 'battery' : 'fuel';
      p[type] = Math.max(0, p[type] - travelled * 0.12);
      if (!p[type]) {
        board(r, p, 'walk');
        note(r, '動力用盡，可步行或請隊友補給', p.id);
      }
    }
  }
  advanceFlight(r, dt);
  for (const p of r.players)
    if (p.onboard) {
      const driver = r.players.find((d) => d.id === p.onboard);
      if (driver?.vehicle === 'van') {
        p.x = driver.x;
        p.z = driver.z;
        p.dir = driver.dir;
      } else p.onboard = null;
    }
}
function newTask(p, station, choice, topic = p.topic) {
  p.feedback = null;
  p.dx = p.dz = 0;
  p.task = assign(p, station, p.level, choice, topic);
}
function itemUse(r, p, id) {
  demand((p.items[id] || 0) > 0, '背包缺少這項道具');
  if (id === 'radio') {
    p.request = '請求教師支援';
    note(r, p.name + ' 使用無線電請求協助');
    return;
  }
  if (id === 'gps') {
    p.gps = !p.gps;
    return;
  }
  if (id === 'gear') {
    demand(dist(p, st('npc')) < 8, '請到燈塔候援區接居民');
    interact(r, p, 'npc');
    return;
  }
  if (id === 'hint') {
    hint(r, p, true);
    return;
  }
  if (id === 'pass') closeBridge(r, false);
  if (id === 'time') extend(r, 60);
  if (id === 'crate') {
    for (const x of ['fuel', 'battery', 'tool', 'gear', 'hint']) give(p, x);
    if (r.supply > 0) give(p, 'time');
  }
  if (id === 'fuel') p.fuel = 100;
  if (id === 'battery') p.battery = 100;
  if (id === 'tool') {
    p.damaged = false;
    p.fuel = Math.max(p.fuel, 25);
  }
  if (id === 'bikeKey' || id === 'carKey') {
    const v = id === 'bikeKey' ? 'bike' : 'car';
    unlock(p, v);
    board(r, p, v);
  }
  take(p, id);
  note(r, '已使用' + ITEMS[id], p.id);
}
function hint(r, p, card = false) {
  demand(p.task, '目前沒有題目');
  if (card) take(p, 'hint');
  p.task.hints++;
  p.hints++;
  p.request = card ? '' : '已查看提示';
  note(r, '已顯示讀題提示', p.id);
}
function grantReward(r, p, s) {
  const reward = st(s)?.reward;
  if (reward === 'resident') {
    p.carry = true;
    take(p, 'gear');
  } else if (reward === 'base') {
    give(p, 'crate');
    const peer = r.players
      .filter((x) => x !== p)
      .sort((a, b) => (a.items.fuel || 0) - (b.items.fuel || 0))[0];
    if (peer) {
      give(peer, 'fuel');
      p.help++;
      note(r, p.name + ' 從中心調度燃料給 ' + peer.name);
    }
  } else if (reward && vehIds.includes(reward)) {
    unlock(p, reward);
    board(r, p, reward);
  } else if (reward && itemIds.includes(reward)) {
    give(p, reward);
    if (reward === 'pass') closeBridge(r, false);
  } else give(p, 'hint');
  const outcome =
    reward === 'resident'
      ? '居民已加入，護送到撤離中心後按互動。'
      : reward === 'base'
        ? '支援完成，已取得團隊補給箱。'
        : ITEMS[reward]
          ? '取得' + ITEMS[reward] + '，可在背包使用。'
          : VEHICLES[reward]
            ? '已切換到' + VEHICLES[reward][0] + '。'
            : '指派完成，取得一張提示卡。';
  p.feedback.msg = outcome;
  if (r.supply > 0 && s === 'depot') {
    give(p, 'fuel');
    give(p, 'time');
  }
}
function interact(r, p, id) {
  const s = st(id);
  demand(s && dist(s, p) <= 8, '請先靠近任務信標（8 格以內）');
  demand(!p.task, '先完成或收起目前任務');
  if (s.id === 'npc') {
    demand(
      r.stage >= 4 || r.rescueOpen,
      '團隊救援階段開放，也可請老師提前發出求救',
    );
    demand(p.items.gear > 0 && !p.carry, '請先到河畔救援站取得救援裝備');
  }
  if (s.id === 'base' && p.carry) {
    p.carry = false;
    p.rescues++;
    r.rescues++;
    note(r, p.name + ' 安全送達一名居民');
    if (r.stage !== 5 || !p.ready) return;
  }
  if (s.id === 'base' && r.stage === 5 && p.ready && !p.evacuated) {
    demand(
      r.players.every((x) => x.ready),
      '等候每位隊員回報路線。可到其他站點支援',
    );
    demand(r.rescues > 0, '全隊還需護送至少一位居民至撤離中心');
    p.evacuated = true;
    p.dx = p.dz = 0;
    note(r, p.name + ' 完成撤離，可繼續支援隊友');
    if (r.players.every((x) => x.evacuated)) phase(r, 6);
    return;
  }
  const local = fieldTask(r, p, s.id, speed);
  if (local) {
    p.task = local;
    p.feedback = null;
    p.dx = p.dz = 0;
  } else newTask(p, s.id);
}
function finalTask(r, p) {
  demand(r.stage === 5, '最終撤離階段才開放調度');
  demand(!p.task && !p.ready, '請先完成手中工作或查看已回報的路線');
  if (!r.plan) {
    const elapsedLeft = Math.max(
      0,
      ((r.deadlines || MINUTES.map((n) => n * 60))[6] - r.elapsed) * CLOCK,
    );
    const rows = r.players.map((x) => {
      const driver = r.players.find((member) => member.id === x.onboard) || x;
      const vehicle = driver.vehicle;
      const m = Math.ceil(route(x, SAFE, r.closed, vehicle === 'heli').metres);
      const v = speed(r, { ...driver, wait: 0 });
      const energy = vehicle === 'scooter' ? driver.battery : driver.fuel;
      const powered = ['car', 'van', 'scooter'].includes(vehicle);
      const seats =
        vehicle === 'van'
          ? 4
          : vehicle === 'bus'
            ? 4
            : vehicle === 'car'
              ? 2
              : 1;
      const drivenMetres = powered ? Math.min(m, energy / 0.12) : m;
      const walkMetres = m - drivenMetres;
      const walkSpeed = speed(r, { ...x, vehicle: 'walk', wait: 0 });
      const ground = Math.ceil(
        driver.wait + eta(drivenMetres, v) + eta(walkMetres, walkSpeed),
      );
      const airM = Math.ceil(dist(x, SAFE) * METRES),
        air = 12 + Math.ceil(eta(airM, 72));
      return {
        id: x.id,
        name: x.name,
        m,
        v: num(v),
        ground,
        walkMetres: Math.ceil(walkMetres),
        airM,
        air,
        energy: Math.floor(energy),
        seats,
      };
    });
    // A reserved four-seat aircraft can fly the complete pick-up loop before this dispatch window.
    let last = SAFE,
      loop = 0;
    for (const x of r.players) {
      loop += dist(last, x) * METRES;
      last = x;
    }
    loop += dist(last, SAFE) * METRES;
    const flight = 12 + Math.ceil(eta(loop, 72)),
      window = Math.max(flight + 20, Math.ceil(elapsedLeft));
    if (window > elapsedLeft)
      extend(r, Math.ceil((window - elapsedLeft) / CLOCK));
    r.plan = { rows, flight, window };
  }
  const row = r.plan.rows.find((x) => x.id === p.id);
  p.task = {
    qid: key(),
    id: 'FINAL',
    topic: '全隊撤離調度',
    level: 3,
    station: 'final',
    goal: '回報個人路線',
    age: 0,
    tries: 0,
    hints: 0,
    unit: '秒',
    text: `【即時調度快照】${p.name}到停機坪的直飛距離為 ${row.airM} 公尺。救援直升機時速 72 公里，登機準備 12 秒。以單趟接駁計，你最早幾秒到達？行駛秒數無條件進位。比對下方全隊方案後回報。`,
    answer: row.air,
    hint: '時速 72 公里等於秒速 20 公尺，先求飛行秒數，再加登機時間。',
    steps: `12 + ⌈${row.airM} ÷ 20⌉ = ${row.air} 秒。`,
  };
}
function dispatch(r) {
  demand(
    r.stage === 5 && r.plan && r.players.every((x) => x.ready),
    '請先讓本場每位隊員確認路線',
  );
  demand(r.rescues > 0, '請先將至少一位居民護送回中心');
  demand(!r.flight, '接駁機已出發');
  const order = r.players.filter((x) => !x.evacuated).map((x) => x.id);
  demand(order.length, '所有隊員已到站');
  let last = SAFE,
    metres = 0;
  for (const id of order) {
    const p = r.players.find((x) => x.id === id);
    metres += dist(last, p) * METRES;
    last = p;
  }
  metres += dist(last, SAFE) * METRES;
  const required = (12 + eta(metres, 72)) / CLOCK + 4,
    remaining = (r.deadlines || MINUTES.map((n) => n * 60))[6] - r.elapsed;
  if (remaining < required) extend(r, Math.ceil(required - remaining));
  for (const p of r.players) {
    p.dx = p.dz = p.hold = 0;
    p.onboard = null;
    if (!p.evacuated) p.task = null;
  }
  r.flight = { x: 0, z: 0, dir: 0, order, onboard: [], wait: 12 };
  note(r, '四座接駁機已出發，請在原地等候登機');
}
function advanceFlight(r, dt) {
  const f = r.flight;
  if (!f) return;
  if (f.wait > 0) {
    f.wait = Math.max(0, f.wait - dt * CLOCK);
    return;
  }
  const target = r.players.find((x) => x.id === f.order[0]) || SAFE;
  const d = dist(f, target),
    stride = (((72 / 3.6) * CLOCK) / METRES) * dt;
  if (d > 0) {
    const dx = target.x - f.x,
      dz = target.z - f.z,
      t = Math.min(1, stride / d);
    f.dir = Math.atan2(dx, dz);
    f.x += dx * t;
    f.z += dz * t;
  }
  if (d <= stride && f.order.length) {
    const id = f.order.shift();
    f.onboard.push(id);
    note(r, '接駁機已接到 ' + r.players.find((x) => x.id === id).name);
  } else if (d <= stride && !f.order.length) {
    for (const p of r.players) {
      Object.assign(p, SAFE);
      p.evacuated = true;
    }
    r.flight = null;
    note(r, '接駁機抵達撤離中心，全隊到齊');
    phase(r, 6);
    return;
  }
  for (const id of f.onboard) {
    const p = r.players.find((x) => x.id === id);
    p.x = f.x;
    p.z = f.z;
    p.dir = f.dir;
  }
}
function num(n) {
  return Math.round(n * 100) / 100;
}
function submit(r, p, input, qid) {
  const q = p.task;
  demand(q && q.qid === qid, '這次任務已更新或已經提交');
  if (q.incidentId) demand(r.incident?.brief.id === q.incidentId && p.reportedIncident !== q.incidentId, '這次事件已更新');
  const ok = correct(input, q);
  const correction = ok ? null : errorFeedback(input, q);
  q.tries++;
  const a = {
    qid: q.qid,
    id: q.id,
    topic: q.topic,
    text: q.text,
    input: String(q.options?.[Number(input)] ?? input).slice(0, 80),
    ok,
    time: Math.round(q.age),
    first: q.tries === 1,
    unit: q.unit,
    solution: q.steps,
    mistake: correction?.kind || '',
    expected: q.options ? q.options[q.answer] : q.answer,
    hints: q.hints,
  };
  p.answers.push(a);
  p.feedback = {
    ok,
    msg: ok ? '調度確認，工作完成' : correction.advice,
    steps: ok && r.showSteps ? q.steps : '',
  };
  if (!ok) return;
  p.done++;
  p.task = null;
  p.request = '';
  if (q.station === 'final' && !q.strategy) {
    const row = r.plan.rows.find((x) => x.id === p.id);
    const choices = ['沿地面路線出發', '搭乘空中接駁', '兩種方案同時到達'];
    const pick = row.ground === row.air ? 2 : row.ground < row.air ? 0 : 1;
    p.task = {
      ...q,
      id: 'PLAN',
      qid: key(),
      strategy: true,
      age: 0,
      tries: 0,
      hints: 0,
      topic: '多條件路線選擇',
      goal: '選定撤離方式',
      unit: '',
      options: choices,
      answer: pick,
      text: `地面預估 ${row.ground} 秒，個人空中接駁需 ${row.air} 秒。比較你在快照中的兩個可行方案，哪個最早抵達？請向隊友回報。若路況改變，仍可使用共用直升機。`,
      hint: '同一起算點，總秒數較小的會先到；也可能同時。',
      steps:
        '地面 ' +
        row.ground +
        ' 秒、空中 ' +
        row.air +
        ' 秒，選「' +
        choices[pick] +
        '」。',
    };
    p.feedback = null;
  } else if (q.station === 'final') {
    p.ready = true;
    unlock(p, 'heli');
    if (q.answer === 1) {
      if (passable(p.x, p.z, r.closed, true)) board(r, p, 'heli');
      else note(r, '直升機已解鎖，請到開闊處起飛或等候全隊接駁', p.id);
    }
  } else if (q.incidentId) completeReport(r, p);
  else grantReward(r, p, q.station);
  if (!r.teamUnlock && r.players.length && r.players.every((x) => x.done > 0)) {
    r.teamUnlock = true;
    for (const x of r.players) unlock(x, 'van');
    note(r, '本場隊員皆已完成首次任務，救援車已解鎖');
  }
  note(r, p.name + ' 完成「' + q.goal + '」');
}
export function student(r, p, msg) {
  demand(r.status === 'playing', '等待老師開始或恢復遊戲');
  const { op, value, target } = msg;
  demand(!p.frozen, '老師暫停了個人任務');
  demand(!['event','auto','road','dispatch'].includes(op), '只有老師可以發布事件、控制道路或派遣接駁機');
  p.idle = 0;
  if (r.flight && op !== 'support' && op !== 'move')
    throw Error('接駁機已在路上，請原地等候');
  if (op === 'move') {
    if (!r.flight && !p.task && !p.onboard && !p.evacuated) {
      p.dx = clamp(Number(msg.dx) || 0, -1, 1);
      p.dz = clamp(Number(msg.dz) || 0, -1, 1);
      p.hold = 0.42;
    }
    return;
  }
  if (op === 'answer') return submit(r, p, value, msg.qid);
  if (op === 'hint') return hint(r, p);
  if (op === 'reportIncident') return openReport(r, p, value);
  if (op === 'cancelTask') {
    if (p.task?.incidentId) p.heldReport = p.task;
    p.task = null;
    p.feedback = null;
    return;
  }
  if (op === 'support') {
    demand(r.players.length > 1, '單人任務可使用無線電呼叫老師');
    p.request = '請求隊友救援';
    note(r, p.name + ' 發出隊友救援請求');
    return;
  }
  if (op === 'final') return finalTask(r, p);
  if (op === 'interact') return interact(r, p, value);
  if (op === 'vehicle') return board(r, p, value);
  if (op === 'use') return itemUse(r, p, value);
  if (op === 'passengerOff') {
    p.onboard = null;
    return;
  }
  const other = r.players.find((x) => x.id === target && x !== p);
  if (op === 'trade' || op === 'ride') {
    demand(other && dist(other, p) < 10, '請先到隊友身旁（10 格以內）');
    if (op === 'trade') {
      demand(itemIds.includes(value), '道具不存在');
      take(p, value);
      give(other, value);
      p.help++;
      note(r, p.name + ' 將' + ITEMS[value] + '交給' + other.name);
    } else {
      demand(
        other.vehicle === 'van' && !other.onboard && p.vehicle !== 'van',
        '請靠近正在駕駛救援車的隊友，並先下車',
      );
      p.onboard = other.id;
      p.dx = p.dz = 0;
      other.help++;
    }
    return;
  }
  throw Error('不支援的隊員操作');
}
export function teacher(r, m) {
  const { op, value, target } = m;
  const p = r.players.find((x) => x.id === target);
  if (op === 'start') {
    demand(
      r.status === 'lobby' && r.players.some((member) => member.online),
      '至少一位學生在線即可開始',
    );
    r.status = 'playing';
    note(r, '救援指揮官已啟動任務');
    return;
  }
  if (op === 'pause' || op === 'resume') {
    demand(
      r.status === (op === 'pause' ? 'playing' : 'paused'),
      '目前無法執行',
    );
    r.status = op === 'pause' ? 'paused' : 'playing';
    for (const x of r.players) x.dx = x.dz = x.hold = 0;
    note(r, op === 'pause' ? '全班暫停' : '任務恢復');
    return;
  }
  if (op === 'end') {
    phase(r, 6);
    return;
  }
  if (op === 'restart' || op === 'clear') {
    const prev = r.players,
      teacher = r.teacher,
      online = r.teacherOnline,
      gen = r.generation + 1,
      seq = r.seq;
    Object.assign(r, roomNew(r.code), {
      teacher,
      teacherOnline: online,
      generation: gen,
      seq,
    });
    if (op === 'restart')
      r.players = prev.map((x, i) => ({
        ...x,
        ...starting(i),
        online: x.online,
      }));
    note(
      r,
      op === 'clear'
        ? '已清除房間學習紀錄與名冊'
        : '房間已重設，隊員可重新出發',
    );
    return;
  }
  if (op === 'phase') {
    const i = Number(value);
    demand(Number.isInteger(i) && i >= 0 && i < 7, '請選擇有效的遊戲階段');
    demand(
      r.players.length > 0 &&
        (r.status !== 'lobby' || r.players.some((member) => member.online)),
      '請先讓一位學生上線',
    );
    r.status = 'playing';
    r.elapsed = (r.deadlines || MINUTES.map((n) => n * 60))[i];
    phase(r, i);
    return;
  }
  if (op === 'time') {
    const v = Number(value);
    demand(
      Number.isFinite(v) && v !== 0 && Math.abs(v) <= 1800,
      '每次可調整最多 30 分鐘',
    );
    extend(r, v);
    return;
  }
  if (op === 'announce' || op === 'direct') {
    demand(op === 'announce' || p, '請選取學生');
    const t = String(value || '')
      .trim()
      .slice(0, 240);
    demand(t, '請輸入訊息');
    note(r, '指揮中心：' + t, op === 'direct' ? p.id : null);
    return;
  }
  if (op === 'dispatch') {
    demand(r.status === 'playing', '請先恢復遊戲再派遣接駁機');
    return dispatch(r);
  }
  if (op === 'event') {
    publishIncident(r, value);
    return;
  }
  if (op === 'steps') {
    r.showSteps = !!value;
    return;
  }
  if (op === 'road') {
    if (r.closed !== !!value) publishIncident(r, 'bridge');
    return;
  }
  if (op === 'difficulty') {
    const level = Number(value);
    demand(Number.isInteger(level) && LEVELS[level], '難度不存在');
    if (p) p.level = level;
    else {
      r.level = level;
      for (const x of r.players) x.level = level;
    }
    return;
  }
  if (op === 'assign') {
    const q = BANK.find((q) => q.id === value);
    demand(q, '題目不存在');
    for (const x of p ? [p] : r.players) newTask(x, 'teacher', value, '');
    return;
  }
  demand(p, '請先選取學生');
  if (op === 'freeze') {
    p.frozen = !p.frozen;
    p.dx = p.dz = 0;
  } else if (op === 'refuel') {
    p.fuel = p.battery = 100;
  } else if (op === 'give') give(p, value);
  else if (op === 'unlock') unlock(p, value);
  else if (op === 'resetPos' || op === 'safe') {
    Object.assign(p, op === 'safe' ? SAFE : START[p.slot]);
    p.poseVersion = (p.poseVersion || 0) + 1;
    p.onboard = null;
    p.dx = p.dz = 0;
  } else if (op === 'replace') {
    const s = p.task?.station || 'teacher';
    p.task = null;
    if (s === 'incident' && r.incident) openReport(r, p, r.incident.brief.id);
    else if (s === 'final') finalTask(r, p);
    else newTask(p, s);
  } else if (op === 'repeat') {
    demand(p.task, '目前沒有題目');
    p.feedback = null;
    note(r, '老師重新發送目前題目', p.id);
  } else if (op === 'hint') {
    hint(r, p);
    p.request = '';
  } else if (op === 'topic') {
    demand(value === '' || BANK.some((q) => q.topic === value), '題型不存在');
    p.topic = value;
  } else if (op === 'assist') {
    p.task = null;
    p.frozen = false;
    p.damaged = false;
    p.request = '';
    give(p, 'gear');
    p.fuel = 100;
    if (r.stage === 5) {
      p.ready = true;
      unlock(p, 'heli');
      Object.assign(p, SAFE);
      if (!r.rescues) {
        r.rescues++;
        note(r, '指揮官協助居民撤離');
      }
      p.evacuated = true;
      if (r.players.every((x) => x.evacuated)) phase(r, 6);
    }
  } else throw Error('不支援的教師操作');
  note(r, '指揮中心已更新 ' + p.name + ' 的任務狀態', p.id);
}
export function summary(p) {
  const topics = {};
  for (const a of p.answers) {
    const t = (topics[a.topic] ||= { right: 0, total: 0, first: 0 });
    t.total++;
    t.right += +a.ok;
    t.first += +(a.ok && a.first);
  }
  const n = p.answers.length,
    right = p.answers.filter((a) => a.ok).length,
    ids = new Set(p.answers.map((a) => a.qid)).size;
  const weakest = Object.entries(topics).sort(
    (a, b) => a[1].right / a[1].total - b[1].right / b[1].total,
  )[0];
  return {
    done: p.done,
    n,
    right,
    first: p.answers.filter((a) => a.first && a.ok).length,
    ids,
    hints: p.hints,
    rescues: p.rescues,
    help: p.help,
    topics,
    mistakes: p.answers.reduce((a, v) => {
      if (v.mistake) a[v.mistake] = (a[v.mistake] || 0) + 1;
      return a;
    }, {}),
    focus:
      weakest && weakest[1].right < weakest[1].total
        ? weakest[0]
        : '尚未發現需加強題型',
  };
}
export function snapshot(r, viewer, admin = false) {
  const bounds = r.deadlines || MINUTES.map((n) => n * 60);
  return {
    code: r.code,
    status: r.status,
    stage: r.stage,
    elapsed: r.elapsed,
    duration: r.duration,
    motionTime: r.clock * 1000,
    stageLeft: Math.max(0, (bounds[r.stage + 1] ?? r.duration) - r.elapsed),
    nextStorm: Math.max(
      0,
      (bounds[Math.max(3, r.stage + 1)] ?? r.duration) - r.elapsed,
    ),
    storm: r.storm,
    closed: r.closed,
    weather: r.weather,
    supply: r.supply,
    delay: r.delay,
    incident: r.incident?.brief || null,
    showSteps: r.showSteps,
    teamUnlock: r.teamUnlock,
    generation: r.generation,
    rescues: r.rescues,
    rescueOpen: r.rescueOpen || r.stage >= 4,
    plan: admin || !r.plan ? r.plan : {
      ...r.plan,
      rows: r.plan.rows.map(({ air, ...conditions }) => conditions),
    },
    flight: r.flight || null,
    teacherOnline: r.teacherOnline,
    log: r.log.filter((l) => admin || !l.to || l.to === viewer?.id).slice(-10),
    players: r.players.map((p) => {
      const driver = r.players.find((x) => x.id === p.onboard),
        mode = driver || p;
      const fly = mode.vehicle === 'heli',
        k = [p.x, p.z, r.closed, fly].join('/');
      if (p.cachedRoute?.key !== k)
        p.cachedRoute = {
          key: k,
          metres: route(p, SAFE, r.closed, fly).metres,
        };
      const path = p.cachedRoute,
        v = speed(r, mode);
      const base = {
        id: p.id,
        name: p.name,
        slot: p.slot,
        avatar: p.avatar,
        x: p.x,
        z: p.z,
        dir: p.dir,
        poseVersion: p.poseVersion || 0,
        vehicle: mode.vehicle,
        speed: num(v),
        wait: mode.wait,
        metres: num(path.metres),
        eta: num(eta(path.metres, speed(r, { ...mode, wait: 0 })) + mode.wait),
        online: p.online,
        ready: p.ready,
        evacuated: p.evacuated,
        carry: p.carry,
        request: p.request,
        done: p.done,
        reportDone: !!r.incident && p.reportedIncident === r.incident.brief.id,
        onboard: p.onboard,
      };
      if (admin || p === viewer)
        Object.assign(base, {
          vehicles: p.vehicles,
          items: p.items,
          fuel: p.fuel,
          battery: p.battery,
          gps: p.gps,
          damaged: p.damaged,
          frozen: p.frozen,
          task: publicTask(p.task, admin, r.showSteps),
          feedback: p.feedback,
          summary: summary(p),
          ...(admin
            ? {
                level: p.level,
                topic: p.topic,
                idle: p.idle,
                answers: p.answers.slice(-12),
              }
            : {}),
        });
      return base;
    }),
  };
}
