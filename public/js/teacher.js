import { STAGES, VEHICLES, ITEMS, CLOCK } from './world.js';
import {
  $,
  esc,
  clock,
  options,
  buttons,
  confirmAction,
  toast,
  report,
  planTable,
} from './ui.js';
import { drawMap, animateMaps } from './map.js';
import { createDisplay, qualitySelect, readQuality, saveQuality } from './display.js';
const levels = ['基礎', '應用', '進階', 'Boss'];
const eventList = {
  rain: '暴雨',
  bridge: '橋梁開閉',
  delay: '公車延誤',
  supply: '緊急補給',
  fault: '車輛故障',
  npc: '居民求助',
  storm: '縮小暴風圈',
};
export function teacherUI(game, send, leave, motion) {
  let state,
    selected = '',
    bank = [],
    watch = null,
    mode = 'map',
    preset = readQuality('teacher'),
    bankReady = false;
  game.innerHTML = `<div class="teach"><header class="strip"><span class="brand"><i class="brandmark"></i> 救援指揮中心</span><span>房間 <strong id="code"></strong>　<span id="online"></span></span><div class="actions">${qualitySelect('teacher')}<button id="copyJoin">複製學生連結</button><button id="newRoom">另開房間</button><button id="leave">離開</button></div></header>
 <div class="console"><div><section class="panel"><div class="between"><div><div class="eyebrow">霧港島</div><h2 id="mapTitle">即時戰術地圖</h2></div><button id="switchView">觀戰選取隊員</button></div><div class="tmap"><canvas id="tactical"></canvas><canvas id="watch" hidden></canvas></div><small id="joinUrl"></small></section>
 <section class="panel"><h2>隊員動態</h2><div id="cards" class="cards"></div><div id="detail"></div></section>
 <section class="panel"><h2>任務通訊</h2><div class="row"><input id="announcement" maxlength="240" placeholder="輸入全班公告或私人提示"><button data-op="announce">全班廣播</button><button data-op="direct">私訊選取隊員</button></div><div class="log" id="tlog"></div></section></div>
 <aside><section class="panel"><div class="eyebrow">任務控制</div><h2 id="stageName"></h2><p id="timers"></p><div class="actions">${buttons(
   [
     ['start', '開始任務'],
     ['pause', '全班暫停'],
     ['resume', '恢復'],
     ['dispatch', '派遣接駁機'],
   ],
 )}</div><div class="group row"><select id="phaseSelect">${options(STAGES.map((v, i) => [i, v]))}</select><button data-op="phase">切換階段</button></div><div class="row"><input id="minutes" type="number" value="2" min="-30" max="30" step="1" aria-label="增減分鐘" style="width:5rem"><span>分鐘</span><button data-op="time">調整時間</button></div></section>
 <section class="panel"><h2>全班事件</h2><label>選擇事件<select id="ev">${options(Object.entries(eventList))}</select></label><p id="eventPreview"></p><button class="primary" data-op="event">發布給全班</button><p id="eventStatus" role="status"></p></section>
 <section class="panel"><h2>教學與干預</h2><details open><summary>個別隊員支援</summary><p id="targetName"></p><div class="chips">${buttons(
   [
     ['freeze', '暫停／恢復個人'],
     ['refuel', '補充動力'],
     ['hint', '給讀題提示'],
     ['replace', '換題'],
     ['repeat', '重送題目'],
     ['resetPos', '重設位置'],
     ['safe', '傳送至中心'],
     ['assist', '協助解除卡關'],
   ],
 )}</div><div class="group row"><select id="item">${options(Object.entries(ITEMS))}</select><button data-op="give">發放道具</button></div><div class="row"><select id="vehicle">${options(Object.entries(VEHICLES).map(([k, v]) => [k, v[0]]))}</select><button data-op="unlock">授予交通工具</button></div></details>
 <details><summary>題庫與差異化教學</summary><p><select id="scope"><option value="one">選取隊員</option><option value="all">全班</option></select></p><div class="row"><select id="level">${options(levels.map((x, i) => [i, x]))}</select><button data-op="difficulty">套用難度</button></div><p><label>題型篩選<select id="topic"></select></label><button data-op="topic">設定隊員題型</button></p><label>指定題目<select id="bank"></select></label><div id="bankPreview" class="tagline"></div><div class="chips"><button data-op="assign">指派此題</button><button data-op="steps" id="steps"></button></div></details>
 <details><summary>天氣與道路</summary><button id="road" data-op="road"></button></details>
 <details><summary>學習紀錄與房間管理</summary><p class="chips">${buttons([
   ['csv', '匯出 CSV'],
   ['end', '結束並結算'],
   ['restart', '重新開始'],
   ['clear', '清除全班紀錄'],
 ])}</p></details></section><section id="classResult" class="panel" hidden></section></aside></div></div>`;
  const previews = {
    rain: '地面隊員減速。學生估算雨中車程，回報後啟用 GPS。',
    bridge: '切換中央橋通行狀態。學生比較繞路距離，回報後取得通行證。',
    delay: '追加公車候車時間。學生估算到站時間，回報後取得搭乘資格。',
    supply: '開放緊急補給。學生估算配送時間，回報後領取補給箱。',
    fault: '讓一輛動力車故障。學生估算維修時間；無車可修時改派補給。',
    npc: '開放燈塔居民救援。學生估算護送時間，回報後領裝備並前往接人。',
    storm: '縮小安全範圍。學生估算接應距離，回報後領時間延長券。',
  };
  $('ev').onchange = () => { $('eventPreview').textContent = previews[$('ev').value]; };
  $('ev').onchange();
  $('newRoom').onclick = () =>
    confirmAction(
      '另開新房間？',
      '舊房間的這份教師連線憑證將由新房間取代。請先匯出需要的紀錄。',
      () => {
        leave(true);
      },
    );
  $('leave').onclick = () =>
    confirmAction(
      '離開指揮中心？',
      '進行中的任務會暫停，可從這個瀏覽器重新連線。',
      leave,
    );
  $('copyJoin').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('joinUrl').textContent);
      toast('已複製學生加入連結');
    } catch {
      toast('請複製地圖下方的學生連結');
    }
  };
  $('switchView').onclick = () => {
    if (!selected && mode === 'map') return toast('先選取一位已加入的隊員');
    mode = mode === 'map' ? 'watch' : 'map';
    $('watch').hidden = mode === 'map';
    $('tactical').hidden = mode !== 'map';
    if (mode === 'watch') {
      watch = createDisplay($('watch'), { role: 'teacher', motion,
        reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
        onFallback() {
          preset = 'cpu';
          game.querySelector('[data-quality]').value = preset;
          toast('此裝置已切換到最低 CPU 畫質');
        },
      });
    } else {
      watch?.destroy();
      watch = null;
    }
    $('switchView').textContent =
      mode === 'map' ? '觀戰選取隊員' : '返回戰術地圖';
    update(state);
  };
  game.querySelector('[data-quality]').onchange = e => {
    preset = e.target.value;
    saveQuality('teacher', preset);
    watch?.quality(preset);
  };
  animateMaps(now => {
    if (state && mode === 'map') drawMap($('tactical'), state, selected, null, true, motion, now, preset);
  }, () => state?.status === 'playing');
  function filter() {
    const topic = $('topic').value,
      qs = bank.filter((q) => !topic || q.topic === topic);
    $('bank').innerHTML = options(qs.map((q) => [q.id, q.id + ' ' + q.topic]));
    preview();
  }
  function preview() {
    const q = bank.find((q) => q.id === $('bank').value);
    $('bankPreview').textContent = q
      ? q.text +
        '　解法：' +
        q.steps +
        '　答案：' +
        (q.options ? q.options[q.answer] : q.answer + ' ' + q.unit)
      : '';
  }
  $('topic').onchange = filter;
  $('bank').onchange = preview;
  game.onclick = (e) => {
    const pick = e.target.closest('[data-p]');
    if (pick) {
      selected = pick.dataset.p;
      update(state);
      return;
    }
    const b = e.target.closest('[data-op]');
    if (!b || !state) return;
    const op = b.dataset.op,
      all = $('scope').value === 'all';
    let target = selected,
      value;
    if (['difficulty', 'assign'].includes(op) && all) target = '';
    if (['announce', 'direct'].includes(op)) value = $('announcement').value;
    if (op === 'phase') value = +$('phaseSelect').value;
    if (op === 'time') value = +$('minutes').value * 60;
    if (op === 'give') value = $('item').value;
    if (op === 'unlock') value = $('vehicle').value;
    if (op === 'difficulty') value = +$('level').value;
    if (op === 'topic') value = $('topic').value;
    if (op === 'assign') value = $('bank').value;
    if (op === 'event') value = $('ev').value;
    if (op === 'steps') value = !state.showSteps;
    if (op === 'road') value = !state.closed;
    const act = () => send(op, { target, value });
    if (
      ['end', 'restart', 'clear', 'assist'].includes(op) ||
      (op === 'phase' && value === 6)
    ) {
      confirmAction(
        b.textContent + '？',
        op === 'clear'
          ? '這將移除所有隊員和學習紀錄；如需保留，請先匯出 CSV。'
          : op === 'restart'
            ? '全班回到集合區，這場的作答紀錄會重設。'
            : '這個操作會更新本場任務結果。',
        act,
      );
    } else act();
  };
  function update(s) {
    if (!s) return;
    state = s;
    if (!s.players.some((p) => p.id === selected))
      selected = s.players[0]?.id || '';
    const p = s.players.find((p) => p.id === selected);
    $('code').textContent = s.code;
    const online = s.players.filter((member) => member.online).length;
    $('online').textContent = online + ' 人在線 · ' + s.players.length + ' 人已加入';
    $('joinUrl').textContent = location.origin + '/student?room=' + s.code;
    $('stageName').textContent =
      STAGES[s.stage] +
      ' · ' +
      {
        lobby: '等待集合',
        playing: '進行中',
        paused: '暫停中',
        ended: '已結算',
      }[s.status];
    $('timers').textContent =
      '課堂 ' +
      clock(s.duration - s.elapsed) +
      '　模擬 ' +
      clock((s.duration - s.elapsed) * CLOCK) +
      '　階段 ' +
      clock(s.stageLeft);
    for (const [op, can] of [
      ['start', s.status === 'lobby' && online > 0],
      ['phase', s.players.length > 0 && (s.status !== 'lobby' || online > 0)],
      ['pause', s.status === 'playing'],
      ['event', s.status === 'playing' && !s.flight],
      ['road', s.status === 'playing' && !s.flight],
      ['resume', s.status === 'paused'],
      [
        'dispatch',
        s.status === 'playing' &&
          s.stage === 5 &&
          s.rescues > 0 &&
          s.players.every((x) => x.ready) &&
          !s.flight,
      ],
    ])
      game.querySelector('[data-op="' + op + '"]').disabled = !can;
    const rosterForEvent = s.players.filter(p => !p.evacuated || p.reportDone);
    const statusText = s.incident ? '已發布「' + s.incident.title + '」 · ' +
      rosterForEvent.filter(p => p.reportDone).length + '／' + rosterForEvent.length + ' 人回報。' +
      (rosterForEvent.some(p => !p.reportDone) ? '發布新事件會取代這次待回報的任務。' : '')
      : s.status === 'lobby' ? '開始任務後即可發布。' : '等待老師發布第一個事件。';
    if ($('eventStatus').textContent !== statusText) $('eventStatus').textContent = statusText;
    $('steps').textContent = s.showSteps ? '解題步驟：顯示' : '解題步驟：隱藏';
    $('road').textContent = s.closed ? '開放中央橋' : '封閉中央橋';
    const roster = s.players
      .map(
        (x) =>
          '<button data-p="' +
          x.id +
          '" class="' +
          (x.id === selected ? 'active' : '') +
          '">' +
          esc(x.name) +
          ' <small>' +
          (x.online ? '在線' : '離線') +
          ' · ' +
          VEHICLES[x.vehicle][0] +
          ' · ' +
          (x.task
            ? '解題中'
            : x.evacuated
              ? '已撤離'
              : x.idle > 60
                ? '閒置'
                : '外勤') +
          '</small></button>',
      )
      .join('');
    if ($('cards').innerHTML !== (roster || '尚無隊員，請分享學生連結。'))
      $('cards').innerHTML = roster || '尚無隊員，請分享學生連結。';
    $('targetName').textContent = p ? '目前選取：' + p.name : '等待隊員加入';
    $('detail').innerHTML = p
      ? '<div class="group"><h3>' +
        esc(p.name) +
        ' 的勤務狀態</h3><div class="statgrid"><span>速率 ' +
        p.speed +
        ' km/h</span><span>距中心 ' +
        Math.ceil(p.metres) +
        ' m</span><span>ETA ' +
        clock(p.eta) +
        '</span><span>燃料 ' +
        Math.round(p.fuel) +
        '% · 電 ' +
        Math.round(p.battery) +
        '%</span><span>個別難度 ' +
        levels[p.level] +
        '</span><span>' +
        (p.frozen ? '個人暫停' : '可操作') +
        ' · 閒置 ' +
        Math.floor(p.idle) +
        ' 秒</span></div><p>背包：' +
        Object.entries(p.items)
          .filter(([, n]) => n)
          .map(([k, n]) => ITEMS[k] + '×' + n)
          .join('、') +
        '</p><p>支援請求：' +
        esc(p.request || '無') +
        '</p>' +
        (p.task
          ? '<div class="hintbox"><b>' +
            esc(p.task.goal) +
            '</b><p>' +
            esc(p.task.text) +
            '</p>正解 ' +
            esc(
              p.task.options
                ? p.task.options[p.task.answer]
                : p.task.answer + ' ' + p.task.unit,
            ) +
            '｜' +
            esc(p.task.steps) +
            '<br>作答 ' +
            Math.floor(p.task.age) +
            ' 秒</div>'
          : '') +
        '<h3>需留意的錯答</h3><p>' +
        (Object.entries(p.summary.mistakes || {})
          .sort((a, b) => b[1] - a[1])
          .map(([k, v]) => esc(k) + ' ×' + v)
          .join('、') || '目前沒有錯答') +
        '</p>' +
        '<h3>最近作答</h3>' +
        p.answers
          .slice(-4)
          .reverse()
          .map(
            (a) =>
              '<div class="log">' +
              (a.ok ? '✓' : '↻') +
              ' ' +
              esc(a.topic) +
              '　' +
              esc(a.input) +
              '　' +
              a.time +
              ' 秒</div>',
          )
          .join('') +
        '</div>'
      : '';
    $('tlog').innerHTML = s.log
      .slice(-6)
      .reverse()
      .map((l) => '<div>' + clock(l.at) + '　' + esc(l.msg) + '</div>')
      .join('');
    $('mapTitle').textContent =
      mode === 'map' ? '即時戰術地圖' : '觀戰 · ' + (p?.name || '');
    watch?.set(s, selected, null);
    $('classResult').hidden = s.status !== 'ended';
    if (s.status === 'ended')
      $('classResult').innerHTML =
        '<h2>' +
        (s.players.length && s.players.every((x) => x.evacuated)
          ? '全隊成功撤離'
          : '任務結算') +
        '</h2><p>團隊任務 ' +
        s.players.reduce((a, x) => a + x.done, 0) +
        ' 件，救回 ' +
        s.rescues +
        ' 位居民。</p>' +
        s.players
          .map((x) => '<h3>' + esc(x.name) + '</h3>' + report(x.summary))
          .join('') +
        planTable(s.plan);
  }
  return {
    update,
    bank(data) {
      bank = data;
      if (!bankReady) {
        bankReady = true;
        $('topic').innerHTML = options([
          ['', '全部題型'],
          ...[...new Set(bank.map((q) => q.topic))].map((t) => [t, t]),
        ]);
        filter();
      }
    },
  };
}
