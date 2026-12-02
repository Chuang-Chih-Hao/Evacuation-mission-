import { createMotion } from './motion.js';
import { qualitySelect, saveQuality } from './display.js';
import { $, toast } from './ui.js';
import { studentUI } from './student.js';
import { teacherUI } from './teacher.js';
const role = document.body.dataset.role,
  storage = 'evac.session.' + role;
const motion = createMotion();
const entryQuality = document.getElementById('entryQuality');
entryQuality.innerHTML = qualitySelect(role);
entryQuality.onchange = e => saveQuality(role, e.target.value);
let ws,
  session = null,
  seq = 0,
  ui = null,
  bank = null,
  stopped = false,
  attempt = 0,
  retryTimer,
  entry = null;
try {
  session = JSON.parse(localStorage.getItem(storage));
} catch {}
const room = new URLSearchParams(location.search).get('room');
if (role === 'student' && room) {
  $('roomCode').value = room;
  if (session && session.code !== room) session = null;
}
function send(op, data = {}) {
  if (ws?.readyState !== 1) {
    toast('連線恢復中，請稍後再操作');
    return;
  }
  ws.send(
    JSON.stringify({ op, ...data, seq: ++seq, rid: crypto.randomUUID() }),
  );
}
function leave(fresh = false) {
  if (fresh) localStorage.removeItem(storage);
  stopped = true;
  ws?.close();
  location.href = '/';
}
function connect() {
  clearTimeout(retryTimer);
  if (stopped) return;
  if (ws && [0, 1].includes(ws.readyState)) return;
  ws = new WebSocket(
    (location.protocol === 'https:' ? 'wss:' : 'ws:') +
      '//' +
      location.host +
      '/live',
  );
  ws.onopen = () => {
    seq = 0;
    if (session)
      ws.send(
        JSON.stringify({
          op: 'reconnect',
          code: session.code,
          token: session.token,
        }),
      );
    else if (entry) ws.send(JSON.stringify(entry));
  };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.type === 'session') {
      attempt = 0;
      entry = null;
      session = { code: m.code, token: m.token, id: m.id };
      localStorage.setItem(storage, JSON.stringify(session));
      $('lobby').hidden = true;
      $('game').hidden = false;
      if ($('secret')) $('secret').value = '';
      if (!ui)
        ui =
          role === 'teacher'
            ? teacherUI($('game'), send, leave, motion)
            : studentUI($('game'), send, m.id, leave, motion);
    } else if (m.type === 'bank') {
      bank = m.bank;
      ui?.bank?.(bank);
    } else if (m.type === 'state') {
      motion.push(m.state);
      ui?.update(m.state);
    } else if (m.type === 'motion') motion.push(m);
    else if (m.type === 'error') {
      if (m.op === 'reconnect') {
        session = null;
        localStorage.removeItem(storage);
        if (ui) {
          location.reload();
          return;
        }
      }
      $('loginMsg').textContent = m.message;
      $('entryForm').querySelector('button').disabled = false;
      toast(m.message);
      entry = null;
    } else if (m.type === 'ack' && role === 'teacher') {
      toast('指揮中心已執行操作');
    } else if (m.type === 'csv') {
      const blob = new Blob([m.text], { type: 'text/csv;charset=utf-8' }),
        url = URL.createObjectURL(blob),
        a = document.createElement('a');
      a.href = url;
      a.download = '霧港島-' + session.code + '-學習紀錄.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    }
  };
  ws.onclose = (e) => {
    if (stopped) return;
    if (e.code === 4002 || e.code === 4003) {
      localStorage.removeItem(storage);
      session = null;
      stopped = true;
      $('game').hidden = true;
      $('lobby').hidden = false;
      $('loginMsg').textContent =
        e.code === 4002
          ? '此遊戲已在另一個分頁接手，請使用該分頁。'
          : '老師已清除房間，重新整理後可再次加入。';
      return;
    }
    $('loginMsg').textContent = '連線中斷，正在重新連線…';
    if (ui) toast('連線中斷，正在恢復任務…');
    retryTimer = setTimeout(
      connect,
      Math.min(6000, 500 * 2 ** Math.min(attempt++, 4)),
    );
  };
  ws.onerror = () => {};
}
$('entryForm').onsubmit = (e) => {
  e.preventDefault();
  $('entryForm').querySelector('button').disabled = true;
  $('loginMsg').textContent = '正在連線…';
  entry =
    role === 'teacher'
      ? { op: 'create', key: $('secret').value }
      : {
          op: 'join',
          code: $('roomCode').value.trim(),
          name: $('nick').value.trim(),
          avatar: +$('avatar').value,
        };
  if (ws?.readyState === 1) ws.send(JSON.stringify(entry));
  else connect();
};
$('entryForm').querySelector('button').disabled = false;
if (session) connect();
