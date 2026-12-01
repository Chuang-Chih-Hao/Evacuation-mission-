export const $ = (id) => document.getElementById(id);
export const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ],
  );
export const clock = (n) => {
  const sec = Math.max(0, Math.ceil(n));
  return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
};
export const options = (entries) =>
  entries
    .map(([v, l]) => '<option value="' + esc(v) + '">' + esc(l) + '</option>')
    .join('');
export const buttons = (entries) =>
  entries
    .map(([v, l]) => '<button data-op="' + esc(v) + '">' + esc(l) + '</button>')
    .join(' ');
export function confirmAction(title, msg, callback) {
  $('confirmTitle').textContent = title;
  $('confirmText').textContent = msg;
  $('confirmBox').showModal();
  $('accept').onclick = () => {
    $('confirmBox').close();
    callback();
  };
  $('decline').onclick = () => $('confirmBox').close();
}
let timer;
export function toast(s) {
  $('toast').textContent = s;
  clearTimeout(timer);
  timer = setTimeout(() => ($('toast').textContent = ''), 3300);
}
export function report(s) {
  const pct = (a, b) => (b ? Math.round((a * 100) / b) + '%' : '—');
  const fields = [
    ['完成任務', s.done],
    ['答題次數', s.n],
    ['正確率', pct(s.right, s.n)],
    ['首次答對率', pct(s.first, s.ids)],
    ['使用提示', s.hints],
    ['協助隊友', s.help],
    ['送達居民', s.rescues],
  ];
  return (
    '<div class="statgrid">' +
    fields.map(([k, v]) => '<span>' + k + ' <b>' + v + '</b></span>').join('') +
    '</div><p>可再練習：' +
    esc(s.focus) +
    '</p>' +
    Object.entries(s.topics)
      .map(
        ([k, v]) =>
          '<small>' +
          esc(k) +
          '　' +
          v.right +
          '／' +
          v.total +
          ' 次答對</small>',
      )
      .join('<br>')
  );
}
export function planTable(plan) {
  return plan
    ? '<section><h3>全隊調度快照</h3>' +
        plan.rows
          .map(
            (x) =>
              '<div>' +
              esc(x.name) +
              '｜地面 ' +
              x.m +
              ' m、' +
              x.v +
              ' km/h、動力 ' +
              x.energy +
              '%、座位 ' +
              x.seats +
              '；預估 ' +
              x.ground +
              ' 秒' +
              (x.walkMetres > 0 ? '（動力用盡後步行約 ' + x.walkMetres + ' m）' : '') +
              '；直飛 ' +
              x.airM +
              ' m</div>',
          )
          .join('') +
        '<p>備援四座直升機依序接回全員需 ' +
        plan.flight +
        ' 秒，調度窗口 ' +
        plan.window +
        ' 秒。</p></section>'
    : '';
}
