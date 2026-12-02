import {
  STATIONS,
  STAGES,
  VEHICLES,
  ITEMS,
  CLOCK,
  dist,
  route,
  st,
} from './world.js';
import { createDisplay, qualitySelect, readQuality, saveQuality } from './display.js';
import { drawMap, animateMaps } from './map.js';
import {
  $,
  esc,
  clock,
  options,
  confirmAction,
  toast,
  report,
  planTable,
} from './ui.js';
const stationBrief = {
  track: '教練需要確認你的速率估算。答對即可解鎖跑步，縮短趕路時間。',
  bike: '單車驛站要確認騎車路線。答對領腳踏車鑰匙，再到背包點鑰匙騎車。',
  garage: '車庫要確認出車計畫。答對領汽車鑰匙，再到背包點鑰匙開車。',
  power: '轉運站要核對行程。答對即可改騎電動滑板車。',
  bus: '站務員需要你的班次估算。答對取得搭乘資格，候車結束就能開動。',
  depot: '補給站要確認物資行程。答對領補給箱，打開背包即可拆箱。',
  fuel: '加油站要確認補給行程。答對可領燃料桶，在背包使用即可加滿燃料。',
  bridge: '橋管員要確認救援路線。答對取得通行證，若橋仍封閉也會恢復通行。',
  workshop: '維修所要確認支援行程。答對領維修工具，能在背包修復載具。',
  rescue: '救援站要核對接應計畫。答對領救援裝備，接著到燈塔找居民。',
  npc: '居民需要確認護送計畫。答對就能接上居民，再送回撤離中心。',
  base: '指揮中心正在調度物資。答對領補給箱，有隊友時也會送出燃料。',
  teacher: '老師指派你練習這個速率判斷。答對後老師會收到紀錄，你會取得提示卡。',
  final: '指揮中心要安排全隊撤離。先算接駁時間，再比較路線；全員回報後老師才能派機。',
};
function taskPurpose(q) {
  return q.incidentId ? q.purpose + q.reward : stationBrief[q.station];
}
export function studentUI(game, send, identity, leave, motion) {
  let state,
    me,
    world = null,
    goal = null,
    panel = '',
    sig = '',
    previousTask = '',
    seenGen = -1,
    lastFeedback = '',
    lastLog = -1,
    chosen = '',
    draft = '',
    draftId = '',
    previousInventory = null,
    audio = null;
  let preset = readQuality('student'),
    reduced =
      localStorage.getItem('evac.reduced') === '1' ||
      matchMedia('(prefers-reduced-motion: reduce)').matches,
    silent = localStorage.getItem('evac.mute') !== '0';
  game.innerHTML = `<div class="screen"><canvas class="scene" id="world" aria-label="霧港島第三人稱遊戲場景"></canvas><div class="hud hudtop"><div class="readout"><strong id="stage"></strong><br><span id="clocks"></span></div><button id="settings">設定 ☰</button></div>
 <div class="hud mission"><div class="glass"><strong id="mission"></strong><span id="instruction"></span></div></div>
 <div class="hud mini"><button data-panel="map" aria-label="開啟戰術地圖"><canvas id="mini"></canvas></button></div>
 <div class="hud metrics"><div class="glass" id="metrics"></div></div><div class="joy" id="joy" aria-label="移動搖桿"><i></i></div>
 <div class="hud dock"><button class="mainact" id="interact">互動 E</button><button data-panel="bag">背包 I</button><button data-panel="team">小隊</button><button data-panel="map">地圖 M</button></div>
 <div id="pickup" class="pickup" aria-live="polite" hidden></div><aside class="drawer" id="drawer" hidden><header><h2 id="drawerTitle"></h2><button id="close" aria-label="關閉面板">✕</button></header><div id="drawerBody"></div></aside></div>`;
  world = createDisplay($('world'), { role: 'student', reduced, motion, onFallback() {
    preset = 'cpu';
    if (panel === 'settings') renderPanel(true);
    toast('此裝置已切換到最低 CPU 畫質');
  } });
  game.addEventListener('change', e => {
    if (!e.target.matches('[data-quality]')) return;
    preset = e.target.value;
    saveQuality('student', preset);
    world.quality(preset, reduced);
  });
  animateMaps(now => {
    if (!state || !me) return;
    drawMap($('mini'), state, identity, goal, false, motion, now, preset);
    if (panel === 'map') drawMap($('bigMap'), state, identity, goal, true, motion, now, preset);
  }, () => state?.status === 'playing');
  function sound(high = false) {
    if (silent) return;
    try {
      audio ||= new AudioContext();
      audio.resume();
      const osc = audio.createOscillator(),
        gain = audio.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(high ? 620 : 420, audio.currentTime);
      osc.frequency.exponentialRampToValueAtTime(
        high ? 900 : 530,
        audio.currentTime + 0.15,
      );
      gain.gain.setValueAtTime(0.055, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.21);
      osc.connect(gain);
      gain.connect(audio.destination);
      osc.start();
      osc.stop(audio.currentTime + 0.22);
    } catch {}
  }
  function nearest() {
    return [...STATIONS].sort((a, b) => dist(a, me) - dist(b, me))[0];
  }
  function nextGoal() {
    if (me.carry) return st('base');
    if (state.rescueOpen && !state.rescues && !me.evacuated)
      return st(me.items.gear ? 'npc' : 'rescue');
    if (me.ready) return st('base');
    if (me.done < 1) return nearest();
    if (me.vehicles.length < 3 && !me.items.bikeKey) return st('bike');
    return st(
      ['depot', 'power', 'bus', 'garage', 'workshop', 'fuel'][me.done % 6],
    );
  }
  function setPanel(p) {
    panel = p;
    sig = '';
    $('drawer').hidden = !p;
    if (p && state) renderPanel(true);
  }
  function doInteract() {
    if (!me || me.frozen || state.status !== 'playing') {
      toast('等待指揮官開始或恢復任務');
      return;
    }
    if (me.task) {
      setPanel('task');
      return;
    }
    if (state.incident && !me.reportDone && !me.evacuated && !state.flight) {
      send('reportIncident', { value: state.incident.id });
      return;
    }
    if (state.stage === 5 && !me.ready) {
      send('final');
      return;
    }
    const near = goal && dist(me, goal) <= 8 ? goal : nearest();
    if (dist(near, me) > 8) {
      toast('靠近信標後互動，目前最近：' + near.name);
      return;
    }
    send('interact', { value: near.id });
    sound();
  }
  function renderPanel(force = false) {
    if (!panel || !me) return;
    const body = $('drawerBody'),
      q = me.task;
    const signature = panel === 'task' ? JSON.stringify([q?.qid, q?.tries, q?.hints, q?.steps, me.feedback]) : JSON.stringify([
      panel,
      me.id,
      q?.qid,
      q?.tries,
      q?.hints,
      q?.steps,
      me.feedback,
      me.items,
      me.vehicles,
      me.vehicle,
      me.onboard,
      state.status,
      state.stage,
      state.closed,
      state.teamUnlock,
      me.ready,
      !!state.flight,
      state.plan?.window,
      state.players.map((x) => [
        x.id,
        x.online,
        x.evacuated,
        x.carry,
        x.ready,
        x.vehicle,
        x.done,
      ]),
      state.incident?.id,
      me.reportDone,
      silent,
      reduced,
      preset,
      state.rescues,
    ]);
    if (!force && signature === sig) {
      return;
    }
    sig = signature;
    const titles = {
      task: '任務電臺',
      bag: '個人背包',
      team: '小隊頻道',
      map: '霧港島地圖',
      settings: '操作與設定',
      results: '撤離報告',
    };
    $('drawerTitle').textContent = titles[panel];
    if (panel === 'task') {
      if (!q) {
        chosen = '';
        draft = '';
        draftId = '';
        body.innerHTML =
          '<p class="result">' +
          esc(me.feedback?.msg || '靠近站點取得任務') +
          '</p><p>' +
          esc(me.feedback?.steps || '') +
          '</p><button id="backField" class="primary">返回現場</button>';
        return;
      }
      if (draftId !== q.qid) {
        draftId = q.qid;
        chosen = '';
        draft = '';
      }
      body.innerHTML =
        '<p class="eyebrow">' +
        esc(q.goal) +
        ' · ' +
        esc(q.topic) +
        '</p><p class="task-purpose">' + esc(taskPurpose(q)) + '</p><p class="question">' +
        esc(q.text) +
        '</p>' +
        planTable(q.station === 'final' ? state.plan : null) +
        (q.hints ? '<p class="hintbox">' + esc(q.hint) + '</p>' : '') +
        '<form id="answerForm">' +
        (q.options
          ? q.options
              .map(
                (v, i) =>
                  '<button class="choice" type="button" data-choice="' +
                  i +
                  '">' +
                  esc(v) +
                  '</button>',
              )
              .join('')
          : '<label>你的答案（' +
            esc(q.unit) +
            '）<input id="answer" autocomplete="off" maxlength="60" placeholder="可輸入整數、小數或分數"></label><small>需取近似值時，四捨五入到小數第二位。</small>') +
        '<div class="actions"><button class="primary" type="submit">送出答案</button><button type="button" data-act="hint">讀題提示</button></div></form><p class="result">' +
        (me.feedback && !me.feedback.ok ? esc(me.feedback.msg) : '') +
        '</p><p>' +
        esc(q.steps || '') +
        '</p><button data-act="cancelTask">' + (q.incidentId ? '稍後回報' : '放回任務') + '</button>';
      if ($('answer')) {
        $('answer').value = draft;
        $('answer').oninput = (e) => (draft = e.target.value);
      }
      for (const el of body.querySelectorAll('.choice'))
        el.classList.toggle('selected', el.dataset.choice === chosen);
      $('answerForm').onsubmit = (e) => {
        e.preventDefault();
        const val = q.options ? chosen : $('answer').value.trim();
        if (val === '') return toast('請先輸入或選擇答案');
        send('answer', { qid: q.qid, value: val });
      };
    } else if (panel === 'bag') {
      body.innerHTML =
        '<h3>交通工具</h3><div class="chips">' +
        me.vehicles
          .map(
            (v) =>
              '<button data-vehicle="' +
              v +
              '">' +
              (me.vehicle === v ? '✓ ' : '') +
              VEHICLES[v][0] +
              ' ' +
              VEHICLES[v][1] +
              '</button>',
          )
          .join('') +
        '</div><small>數字為情境時速（km/h）。公車需等發車，電動車消耗電量，汽車與救援車消耗燃料。</small><section><h3>可用道具</h3><div class="chips">' +
        Object.entries(me.items)
          .filter(([, n]) => n)
          .map(
            ([k, n]) =>
              '<button data-item="' +
              k +
              '">' +
              ITEMS[k] +
              ' ×' +
              n +
              '</button>',
          )
          .join('') +
        '</div></section><p>點道具即可使用。GPS 在場景中標出建議路線；團隊補給箱可拆出資源與救援裝備。</p>';
    } else if (panel === 'team') {
      const peers = state.players.filter((member) => member.id !== me.id);
      const nearbyActions = peers.length
        ? '<section><h3>近距補給與搭載</h3><label>隊友<select id="mate">' +
          options(peers.map((x) => [x.id, x.name])) +
          '</select></label><label>道具<select id="gift">' +
          options(
            Object.entries(me.items)
              .filter(([, n]) => n)
              .map(([k, n]) => [k, ITEMS[k] + ' ×' + n]),
          ) +
          '</select></label><div class="actions"><button id="trade">交付道具</button><button id="ride">搭乘隊友救援車</button>' +
          (me.onboard ? '<button data-act="passengerOff">下車</button>' : '') +
          '</div></section>'
        : '<p>單人任務：到河畔救援站領取裝備，接回一位居民。完成路線回報後可到中心撤離，或等待老師派接駁機。</p>';
      body.innerHTML =
        state.players
          .map(
            (p) =>
              '<p>' +
              esc(p.name) +
              '　' +
              (p.online ? '在線' : '離線') +
              ' · ' +
              VEHICLES[p.vehicle][0] +
              (p.carry ? ' · 護送居民' : '') +
              (p.ready ? ' · 已回報' : '') +
              (p.evacuated ? ' · 已撤離' : '') +
              '</p>',
          )
          .join('') +
        '<div class="actions"><button data-item="radio">呼叫老師</button>' +
        (peers.length ? '<button data-act="support">向隊友求援</button>' : '') +
        '</div>' +
        nearbyActions +
        (state.incident ? '<section><h3>指揮中心通報 · ' + esc(state.incident.title) +
          '</h3><p>' + esc(state.incident.impact) + '</p><p>' + esc(me.reportDone ? state.incident.next :
          state.incident.purpose + state.incident.reward) + '</p></section>' : '') +
        planTable(state.plan);
    } else if (panel === 'map') {
      body.innerHTML =
        '<canvas id="bigMap" class="mapLarge"></canvas><p>箭頭是隊員，虛線是通往目前目標的路線；地圖上方為北。</p><p id="mapInfo"></p>';
      drawMap($('bigMap'), state, me.id, goal, true, motion, performance.now(), preset);
      $('mapInfo').textContent =
        '目前指向 ' +
        goal.name +
        '，建議路線約 ' +
        Math.ceil(route(me, goal, state.closed, me.vehicle === 'heli').metres) +
        ' 公尺。';
    } else if (panel === 'settings') {
      body.innerHTML =
        '<h3>移動與任務</h3><p>WASD 或方向鍵移動，拖曳畫面轉動視角。E 互動、M 地圖、I 背包、Esc 關閉面板。解鎖跑步後按住 Shift 加速。觸控請用左下搖桿及底部按鈕。</p><p>課堂 1 分鐘等於故事 2 分 15 秒。地圖 1 格為 1.25 公尺，ETA 依當下道路與候車估算。調度演練使用題目列出的獨立里程。</p><div class="chips"><button id="mute">音效：' +
        (silent ? '關' : '開') +
        '</button><button id="effects">動態：' +
        (reduced ? '減少' : '標準') +
        '</button></div>' + qualitySelect('student') + '<section><button id="exit">離開任務</button></section>';
    } else if (panel === 'results') {
      const win =
        state.players.length && state.players.every((p) => p.evacuated);
      body.innerHTML =
        '<h2>' +
        (win ? '全隊成功撤離' : '救援行動結算') +
        '</h2><p>' +
        esc(me.name) +
        ' · ' +
        (me.evacuated ? '抵達撤離中心' : '已記錄本次學習') +
        '</p><p>團隊完成 ' +
        state.players.reduce((a, x) => a + x.done, 0) +
        ' 件任務，救回 ' +
        state.rescues +
        ' 位居民。</p>' +
        report(me.summary) +
        '<button id="exit">離開任務</button>';
    }
  }
  game.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.panel) {
      setPanel(panel === b.dataset.panel ? '' : b.dataset.panel);
      return;
    }
    if (b.dataset.choice != null) {
      chosen = b.dataset.choice;
      for (const el of game.querySelectorAll('.choice'))
        el.classList.toggle('selected', el === b);
      return;
    }
    if (b.dataset.act) {
      if (b.dataset.act === 'cancelTask') setPanel('');
      send(b.dataset.act);
      return;
    }
    if (b.dataset.vehicle) {
      send('vehicle', { value: b.dataset.vehicle });
      return;
    }
    if (b.dataset.item) {
      send('use', { value: b.dataset.item });
      return;
    }
    if (b.id === 'interact') doInteract();
    if (b.id === 'settings') setPanel(panel === 'settings' ? '' : 'settings');
    if (b.id === 'backField' || b.id === 'close') setPanel('');
    if (b.id === 'trade' || b.id === 'ride')
      send(b.id, { target: $('mate').value, value: $('gift').value });
    if (b.id === 'mute') {
      silent = !silent;
      localStorage.setItem('evac.mute', silent ? '1' : '0');
      sound(true);
    }
    if (b.id === 'effects') {
      reduced = !reduced;
      localStorage.setItem('evac.reduced', reduced ? '1' : '0');
    }
    if (['mute', 'effects'].includes(b.id)) {
      world?.quality(preset, reduced);
      renderPanel(true);
    }
    if (b.id === 'exit')
      confirmAction(
        '離開任務？',
        '用同一個瀏覽器回到學生入口即可恢復進度。',
        leave,
      );
  });
  const keys = new Set();
  let joyX = 0,
    joyY = 0,
    joyId = null,
    drag = null,
    moving = false,
    shifted = false;
  function resetKeys() {
    keys.clear();
    joyX = joyY = 0;
    if (moving) {
      send('move', { dx: 0, dz: 0 });
      moving = false;
    }
  }
  addEventListener('blur', resetKeys);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) resetKeys();
  });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      setPanel(panel ? '' : 'settings');
      return;
    }
    if (
      /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) ||
      e.ctrlKey ||
      e.metaKey ||
      $('confirmBox').open
    )
      return;
    const k = e.key.toLowerCase();
    if (
      [
        'w',
        'a',
        's',
        'd',
        'arrowup',
        'arrowdown',
        'arrowleft',
        'arrowright',
        'shift',
      ].includes(k)
    ) {
      e.preventDefault();
      if (!keys.has(k)) { keys.add(k); sendInput(); }
      return;
    }
    if (e.repeat) return;
    if (k === 'e') doInteract();
    if (k === 'i') setPanel(panel === 'bag' ? '' : 'bag');
    if (k === 'm') setPanel(panel === 'map' ? '' : 'map');
  });
  addEventListener('keyup', (e) => { if (keys.delete(e.key.toLowerCase())) sendInput(); });
  game.onpointerdown = (e) => {
    if (e.target.id !== 'world') return;
    drag = { x: e.clientX, y: e.clientY };
    e.target.setPointerCapture(e.pointerId);
  };
  game.onpointermove = (e) => {
    if (!drag) return;
    world?.drag(e.clientX - drag.x, e.clientY - drag.y);
    drag = { x: e.clientX, y: e.clientY };
  };
  game.onpointerup = game.onpointercancel = () => (drag = null);
  const j = $('joy');
  function joystick(e) {
    const r = j.getBoundingClientRect();
    let x = (e.clientX - r.left - r.width / 2) / (r.width / 2),
      y = (e.clientY - r.top - r.height / 2) / (r.height / 2);
    const l = Math.max(1, Math.hypot(x, y));
    joyX = x / l;
    joyY = y / l;
    j.firstElementChild.style.transform =
      'translate(' + joyX * 24 + 'px,' + joyY * 24 + 'px)';
  }
  j.onpointerdown = (e) => {
    joyId = e.pointerId;
    j.setPointerCapture(joyId);
    joystick(e);
    sendInput();
  };
  j.onpointermove = (e) => {
    if (joyId === e.pointerId) joystick(e);
  };
  j.onpointerup = j.onpointercancel = () => {
    joyId = null;
    joyX = joyY = 0;
    j.firstElementChild.style.transform = '';
    sendInput();
  };
  function sendInput() {
    if (
      !state ||
      state.status !== 'playing' ||
      panel ||
      !me ||
      me.frozen || me.evacuated || me.onboard || state.flight ||
      me.task
    ) {
      if (moving) resetKeys();
      return;
    }
    const left = keys.has('a') || keys.has('arrowleft'),
      right = keys.has('d') || keys.has('arrowright'),
      forward = keys.has('w') || keys.has('arrowup'),
      back = keys.has('s') || keys.has('arrowdown');
    const h = Number(right) - Number(left) + joyX,
      v = Number(back) - Number(forward) + joyY;
    const yaw = world?.yaw || 0;
    if (h || v || moving)
      send('move', {
        dx: h * Math.cos(yaw) + v * Math.sin(yaw),
        dz: -h * Math.sin(yaw) + v * Math.cos(yaw),
      });
    moving = !!(h || v);
    if (
      keys.has('shift') &&
      !shifted &&
      me.vehicle === 'walk' &&
      me.vehicles.includes('run')
    ) {
      shifted = true;
      send('vehicle', { value: 'run' });
    }
    if (!keys.has('shift') && shifted) {
      shifted = false;
      send('vehicle', { value: 'walk' });
    }
  }
  setInterval(sendInput, 100);
  return {
    update(s) {
      const previousIncident = state?.incident?.id;
      const previousWasReport = !!me?.task?.incidentId;
      state = s;
      me = s.players.find((p) => p.id === identity);
      if (!me) return;
      if (seenGen !== -1 && s.generation !== seenGen) {
        setPanel('');
        lastLog = -1;
        previousTask = '';
      }
      seenGen = s.generation;
      const newIncident = s.incident && s.incident.id !== previousIncident;
      if (newIncident && previousWasReport && !me.task && panel === 'task') setPanel('');
      if (newIncident && !me.reportDone && s.status === 'playing') {
        toast('老師發布「' + s.incident.title + '」：' + (me.task ? '完成手中題目後回報。' : '按「回報事件」查看任務。'));
        sound();
      }
      if (previousInventory && s.status === 'playing') {
        const gains = Object.entries(me.items).filter(
          ([id, n]) => n > (previousInventory[id] || 0),
        );
        if (gains.length) {
          const el = $('pickup');
          el.textContent = gains
            .map(
              ([id, n]) =>
                '＋ ' + ITEMS[id] + ' ×' + (n - (previousInventory[id] || 0)),
            )
            .join('　');
          el.hidden = false;
          if (!reduced)
            el.animate(
              [
                { opacity: 0, transform: 'translateY(9px)' },
                { opacity: 1, transform: 'translateY(0)' },
              ],
              { duration: 220 },
            );
          clearTimeout(el.hideTimer);
          el.hideTimer = setTimeout(() => (el.hidden = true), 2700);
        }
      }
      previousInventory = { ...me.items };
      goal = nextGoal();
      world?.set(s, identity, goal);
      $('stage').textContent =
        STAGES[s.stage] +
        '　' +
        { lobby: '待命', paused: '暫停', playing: '進行中', ended: '已結算' }[
          s.status
        ];
      $('clocks').textContent =
        '課堂 ' +
        clock(s.duration - s.elapsed) +
        '　模擬 ' +
        clock((s.duration - s.elapsed) * CLOCK);
      $('mission').textContent =
        s.status === 'lobby'
          ? '已集合 · 房間 ' + s.code
          : me.frozen
            ? '指揮官暫停個人任務'
            : me.task
              ? me.task.goal
              : me.carry
                ? '護送居民至撤離中心'
                : s.stage === 5 && !me.ready
                  ? '確認最終調度路線'
                  : '前往' + goal.name;
      $('instruction').textContent =
        s.status === 'lobby'
          ? '等待老師啟動。可先查看地圖及操作設定。'
          : s.status === 'paused'
            ? '全班計時與移動已暫停。'
            : s.flight
              ? '四座接駁機正在接人，請原地等候。'
              : s.stage === 5 && me.ready && !s.rescues
                ? '先接回一位居民並送到撤離中心，再啟動接駁。'
              : s.stage === 5 && me.ready
                ? '等待老師派接駁機，或依路線到撤離中心按互動。'
                : me.evacuated
                  ? '你已撤離，可在小隊頻道協助規劃或贈送物資。'
                  : me.task
                    ? '從任務電臺查看題意並提交答案。'
                    : s.stage === 5 && !me.ready
                      ? '按「最終調度」，比較地面與空中方案。'
                      : '跟隨小地圖虛線，靠近發光信標並按互動。';
      const pending = s.incident && !me.reportDone && !me.evacuated && !s.flight && s.status === 'playing';
      const showIncident = pending && !me.frozen;
      $('mission').parentElement.classList.toggle('incident-notice', !!showIncident);
      if (showIncident) {
        $('mission').textContent = '老師發布 · ' + s.incident.title;
        $('instruction').textContent = s.incident.impact + (me.task && !me.task.incidentId
          ? '先完成手中題目，再按「回報事件」。'
          : '原地按「回報事件」或 E。' + s.incident.purpose);
      } else if (!me.task && s.status === 'playing' && !me.frozen && !s.flight && !me.evacuated &&
                 s.stage < 5 && !me.carry) {
        const inRange = dist(me, goal) <= 8;
        $('mission').textContent = (inRange ? '已抵達 · ' : '前往') + goal.name;
        $('instruction').textContent = (inRange ? '按 E 或「互動」接任務。' : '沿地圖虛線到站後按「互動」。') + (stationBrief[goal.id] || '');
      }
      $('metrics').innerHTML =
        '<b>' +
        VEHICLES[me.vehicle][0] +
        '　' +
        me.speed +
        ' km/h</b><br>距中心 ' +
        Math.ceil(me.metres) +
        ' m · ETA ' +
        clock(me.eta) +
        '<br>燃料 ' +
        Math.round(me.fuel) +
        '% · 電量 ' +
        Math.round(me.battery) +
        '%<br>' +
        (me.wait > 0
          ? '候車 ' + clock(me.wait)
          : '下一次圈域更新 ' + (s.stage < 5 ? clock(s.nextStorm) : '最終圈'));
      $('interact').textContent = me.task
        ? '開啟任務 E'
        : s.stage === 5 && !me.ready
          ? '最終調度 E'
          : dist(me, nearest()) <= 8
            ? '互動 E · ' +
              (goal && dist(me, goal) <= 8 ? goal.icon : nearest().icon)
            : '探索 E';
      if (showIncident && (!me.task || me.task.incidentId)) $('interact').textContent = '回報事件 E';
      if (me.task && me.task.qid !== previousTask) {
        previousTask = me.task.qid;
        setPanel('task');
      }
      if (!me.task) previousTask = '';
      const f = me.feedback ? JSON.stringify(me.feedback) + me.done : '';
      if (f && f !== lastFeedback) {
        if (me.feedback.ok) sound(true);
        toast(me.feedback.msg);
      }
      lastFeedback = f;
      const log = s.log.at(-1);
      if (!newIncident && log && lastLog !== -1 && log.id > lastLog) toast(log.msg);
      if (log) lastLog = log.id;
      if (s.status === 'ended' && panel !== 'results' && !this.ended) {
        this.ended = true;
        setPanel('results');
      }
      if (s.status !== 'ended') this.ended = false;
      renderPanel();
    },
  };
}
