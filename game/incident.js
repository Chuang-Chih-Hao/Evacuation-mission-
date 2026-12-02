import { randomInt, randomUUID } from 'node:crypto';
import { SAFE, st, route, eta } from '../public/js/world.js';

export const EVENT_NAMES = {
  rain: '暴雨來襲',
  bridge: '中央橋路況',
  delay: '公車延誤',
  supply: '緊急補給',
  fault: '車輛故障',
  npc: '居民求助',
  storm: '暴風圈縮小',
};

// Distances and times used for a radio report are fixed when the teacher publishes it.
export function prepareIncident(room, kind, affected, effectiveSpeed) {
  const from = st('bus'),
    bridge = st('bridge'),
    rescue = st('rescue');
  const minutes = randomInt(2, 6);
  let impact, purpose, reward, next, topic, text, unit, answer, hint, steps;
  if (kind === 'bridge') {
    const detour = Math.ceil(route(bridge, rescue, true).metres);
    const direct = Math.ceil(route(bridge, rescue, false).metres);
    impact = room.closed
      ? '中央橋已封閉，救援車要繞路。'
      : '中央橋已恢復通行，救援車可以走近路。';
    purpose = '比較兩條路的距離，讓救援車知道走中央橋可以少開多遠。';
    reward = room.closed
      ? '第一份正確回報會開放中央橋，每位回報者都能取得通行證。'
      : '回報後可取得一張路線通行證。';
    next = '中央橋已開放，可沿橋前往河畔救援站。';
    topic = '路線距離比較';
    text = `從中央橋管制站到河畔救援站，繞行需 ${detour} 公尺，走中央橋需 ${direct} 公尺。走中央橋可少開幾公尺？`;
    unit = '公尺';
    answer = detour - direct;
    hint = '用繞行的距離減去走中央橋的距離。';
    steps = `${detour} − ${direct} = ${answer} 公尺。`;
  } else if (kind === 'delay' || kind === 'rain') {
    const wet = kind === 'rain',
      distance = Math.ceil(route(from, SAFE, room.closed).metres);
    const speed = effectiveSpeed(room, { ...from, vehicle: 'bus', wait: 0 });
    const driving = Math.ceil(eta(distance, speed)),
      wait = Math.ceil(8 + room.delay);
    impact = wet
      ? '暴雨使地面移動速率降為原來的四分之三。'
      : '公車班次延誤，已在候車的隊員也要多等 18 個模擬秒。';
    purpose = wet
      ? '估算雨中車程，讓指揮中心排定撤離班次。'
      : '把候車時間算進到站時間，讓指揮中心安排接人。';
    reward = wet ? '回報後啟用你的 GPS 路線指引。' : '回報後取得公車搭乘資格。';
    next = wet
      ? '沿場景裡的 GPS 路線前往下一個站點。'
      : '打開背包，點「公車」搭乘。';
    topic = wet ? '雨中行車時間' : '等候與行車時間';
    text =
      `發布當下，潮汐公車站到撤離中心的路線長 ${distance} 公尺，公車預估時速 ${speed} 公里。` +
      (wet
        ? '只算行車，至少需要幾個整秒？小數秒無條件進位。'
        : `候車還需 ${wait} 秒。行車秒數無條件進位，再加上候車時間，總共幾秒？`);
    unit = '秒';
    answer = driving + (wet ? 0 : wait);
    hint = wet
      ? '時速除以 3.6 得到秒速，再用距離除以秒速。'
      : '先用距離除以秒速，再把候車秒數加回來。';
    steps =
      `${distance} ÷ (${speed} ÷ 3.6)，進位為 ${driving} 秒。` +
      (wet ? '' : `再加 ${wait} 秒，共 ${answer} 秒。`);
  } else if (kind === 'npc') {
    impact = '燈塔候援區有居民求援，救援站已開放領裝備。';
    purpose = '先估算接到居民後的護送時間，指揮中心才能安排接應。';
    reward = '回報後取得一套救援裝備。';
    next = '到燈塔候援區按互動接居民，再護送回撤離中心。';
    const distance = Math.ceil(route(st('npc'), SAFE, room.closed).metres);
    topic = '護送時間';
    text = `燈塔到撤離中心的可行路線約 ${distance} 公尺。若護送隊每秒前進 2 公尺，至少需幾個整秒？小數秒無條件進位。`;
    unit = '秒';
    answer = Math.ceil(distance / 2);
    hint = '時間等於距離除以速率。';
    steps = `${distance} ÷ 2，進位為 ${answer} 秒。`;
  } else if (kind === 'storm') {
    impact = '安全範圍開始縮小，圈外的地面隊員移動會變慢。';
    purpose = '估算支援車能前進多遠，幫隊友安排集合位置。';
    reward = '回報後取得一張時間延長券。';
    next = '需要更多時間時，在背包使用時間延長券，全班增加 1 分鐘。';
    topic = '速率與可達距離';
    text = `指揮官規劃圈內接應。支援車每分鐘可行 400 公尺，連續行駛 ${minutes} 分鐘，最多可走幾公尺？`;
    unit = '公尺';
    answer = 400 * minutes;
    hint = '每分鐘的距離乘以分鐘數。';
    steps = `400 × ${minutes} = ${answer} 公尺。`;
  } else {
    const repair = kind === 'fault' && affected;
    impact = repair
      ? affected.name + ' 的載具故障，已改為步行。'
      : kind === 'fault'
        ? '目前沒有動力車在行駛，指揮中心改派備援補給。'
        : '港西補給站開放緊急物資。';
    purpose = repair
      ? '估算維修車到場時間，替故障隊員派送支援。'
      : '估算送貨時間，讓補給站安排物資交接。';
    reward = repair
      ? '第一份正確回報會修好故障載具，每位回報者都取得維修工具。'
      : '回報後取得團隊補給箱。';
    next = repair
      ? '故障隊員可從背包重新選擇載具，其他隊員可繼續任務。'
      : '在背包點團隊補給箱，領取燃料、電池和救援裝備。';
    topic = repair ? '維修到場時間' : '補給配送時間';
    const distance = 200 * minutes;
    text = `${repair ? '維修車' : '物資車'}要走 ${distance} 公尺，每分鐘行駛 200 公尺。從出發到抵達需幾分鐘？`;
    unit = '分鐘';
    answer = minutes;
    hint = '用總距離除以每分鐘行駛的距離。';
    steps = `${distance} ÷ 200 = ${minutes} 分鐘。`;
  }
  const id = randomUUID();
  const brief = {
    id,
    kind,
    title: EVENT_NAMES[kind],
    impact,
    purpose,
    reward,
    next,
  };
  const question = {
    id: 'RADIO-' + kind,
    station: 'incident',
    incidentId: id,
    goal: brief.title + '・無線電回報',
    topic,
    text,
    unit,
    answer,
    hint,
    steps,
    purpose,
    reward,
  };
  return { brief, question, affectedId: affected?.id };
}
