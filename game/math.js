import { randomInt, randomUUID } from 'node:crypto';
export const LEVELS = ['基礎', '應用', '進階', 'Boss'];
const ports = [
  '白浪碼頭',
  '潮間港',
  '小燈塔',
  '觀海臺',
  '望潮里',
  '北岬',
  '松風街',
  '南灣',
];
const num = (n) => Number(n.toFixed(4));
const question = (text, unit, answer, hint, steps, check, options) => ({
  text,
  unit,
  answer: num(answer),
  hint,
  steps,
  check,
  options,
});
// The final value in each numeric construction is reverse-checked against the givens.
const templates = [
  [
    '求速率',
    0,
    (k) =>
      question(
        `巡查員在 30 分鐘內騎了 ${3 + k} 公里。這段平均時速是多少？`,
        '公里／小時',
        2 * (3 + k),
        '先把 30 分鐘換成小時。',
        `30 分鐘是 0.5 小時，${3 + k} ÷ 0.5。`,
        (a) => a * 0.5 === 3 + k,
      ),
  ],
  [
    '求距離',
    0,
    (k) =>
      question(
        `補給車以時速 24 公里行駛 ${5 * k} 分鐘，會走幾公里？`,
        '公里',
        2 * k,
        '先換成小時，再乘車速。',
        `24 × (${5 * k} ÷ 60) = ${2 * k}。`,
        (a) => Math.abs((a / 24) * 60 - 5 * k) < 1e-8,
      ),
  ],
  [
    '求時間',
    0,
    (k) =>
      question(
        `單車路線長 ${2 * k} 公里，全程時速 12 公里。需要幾分鐘？`,
        '分鐘',
        10 * k,
        '算出小時後再乘 60。',
        `${2 * k} ÷ 12 × 60 = ${10 * k}。`,
        (a) => (a / 60) * 12 === 2 * k,
      ),
  ],
  [
    '秒速轉時速',
    1,
    (k) =>
      question(
        `測速牌顯示每秒 ${k + 2} 公尺。換成時速是多少？`,
        '公里／小時',
        (k + 2) * 3.6,
        '一小時有 3600 秒，一公里有 1000 公尺。',
        `${k + 2} × 3600 ÷ 1000。`,
        (a) => Math.abs(a / 3.6 - k - 2) < 1e-7,
      ),
  ],
  [
    '分速轉時速',
    1,
    (k) =>
      question(
        `車輛每分鐘走 ${100 * k} 公尺，儀表板應顯示幾公里／小時？`,
        '公里／小時',
        6 * k,
        '先求 60 分鐘共行駛幾公尺。',
        `${100 * k} × 60 ÷ 1000 = ${6 * k}。`,
        (a) => (a * 1000) / 60 === 100 * k,
      ),
  ],
  [
    '公里與公尺',
    0,
    (k) =>
      question(
        `距離指示牌標出全長 ${num(k + 0.5)} 公里。已走 500 公尺，還有幾公尺？`,
        '公尺',
        1000 * k,
        '先統一距離單位。',
        `(${k + 0.5} × 1000) − 500。`,
        (a) => (a + 500) / 1000 === k + 0.5,
      ),
  ],
  [
    '時間換算',
    0,
    (k) =>
      question(
        `撤離窗口長 1 小時 ${k * 5} 分鐘。完成檢查花了 12 分鐘，還剩幾分鐘？`,
        '分鐘',
        48 + k * 5,
        '先算窗口共幾分鐘。',
        `60 + ${k * 5} − 12。`,
        (a) => a + 12 === 60 + k * 5,
      ),
  ],
  [
    '交通工具比較',
    1,
    (k) =>
      question(
        `同樣 ${3 * k} 公里，步行時速 4 公里，騎車時速 12 公里。騎車省下幾分鐘？`,
        '分鐘',
        30 * k,
        '分別求兩種方式的時間，再求差。',
        `(${3 * k} ÷ 4 − ${3 * k} ÷ 12) × 60。`,
        (a) => Math.abs(((a + 15 * k) / 60) * 4 - 3 * k) < 1e-8,
      ),
  ],
  [
    '等候與繞路',
    2,
    (k) => {
      const d = 6 * k,
        wait = 4 * k + 2;
      return question(
        `公車走 ${d} 公里，時速 24 公里，先候車 ${wait} 分鐘。汽車走 ${d + 3 * k} 公里，時速 36 公里。較快的方案省下幾分鐘？`,
        '分鐘',
        wait,
        '兩條路的行車時間要分別計算。',
        `公車行駛 ${15 * k} 分鐘，另等 ${wait} 分鐘。汽車行駛 ${15 * k} 分鐘。`,
        (a) => a === (d / 24) * 60 + wait - ((d + 3 * k) / 36) * 60,
      );
    },
  ],
  [
    '等待與休息',
    1,
    (k) =>
      question(
        `車隊行駛 ${4 * k} 公里，時速 24 公里。中途清點物資停 6 分鐘，總共需要多久？`,
        '分鐘',
        10 * k + 6,
        '把停留時間加回行程。',
        `${4 * k} ÷ 24 × 60 + 6。`,
        (a) => Math.abs(((a - 6) / 60) * 24 - 4 * k) < 1e-8,
      ),
  ],
  [
    '多階段行程',
    2,
    (k) =>
      question(
        `先以時速 12 公里騎 ${5 * k} 分鐘，再以時速 36 公里坐車 10 分鐘。兩段共幾公里？`,
        '公里',
        k + 6,
        '每一段各自用速率乘時間。',
        `12 × ${5 * k}/60 + 36 × 10/60。`,
        (a) => Math.abs(((a - 6) / 12) * 60 - 5 * k) < 1e-8,
      ),
  ],
  [
    '平均速率',
    2,
    (k) =>
      question(
        `物資車前 20 分鐘行 ${2 * k} 公里，停 10 分鐘，再用 30 分鐘行 ${4 * k} 公里。含停留的平均時速？`,
        '公里／小時',
        6 * k,
        '總距離除以含休息的總時間。',
        `(${2 * k} + ${4 * k}) ÷ ((20+10+30)/60)。`,
        (a) => (a * (20 + 10 + 30)) / 60 === 2 * k + 4 * k,
      ),
  ],
  [
    '來回救援',
    2,
    (k) =>
      question(
        `居民在 ${3 * k} 公里外。去程時速 36 公里，回程時速 18 公里，原路返回。加上接人 2 分鐘，共需要多久？`,
        '分鐘',
        15 * k + 2,
        '去回速率不同，分別求時間。',
        `${3 * k}/36 × 60 + ${3 * k}/18 × 60 + 2。`,
        (a) => Math.abs(((a - 2 - 5 * k) / 60) * 18 - 3 * k) < 1e-8,
      ),
  ],
  [
    '限時撤離',
    2,
    (k) =>
      question(
        `倒數 ${15 * k + 9} 分鐘。時速 24 公里的巴士須走 ${6 * k} 公里，上車清點需 3 分鐘。最多還可等幾分鐘？`,
        '分鐘',
        6,
        '從期限扣除行駛和清點。',
        `${15 * k + 9} − ${15 * k} − 3。`,
        (a) => a + 3 + ((6 * k) / 24) * 60 === 15 * k + 9,
      ),
  ],
  [
    '反推行程',
    2,
    (k) =>
      question(
        `全程 ${8 * k} 公里，前半距離時速 12 公里，餘下路程要在 ${10 * k} 分鐘內走完。後半段最低時速是多少？`,
        '公里／小時',
        24,
        '後半段距離是全程的一半。',
        `${4 * k} ÷ (${10 * k} ÷ 60)。`,
        (a) => Math.abs((a * 10 * k) / 60 - 4 * k) < 1e-8,
      ),
  ],
  [
    '多條件決策',
    3,
    (k) => {
      const d = 6 * k,
        alt = k % 2 === 0,
        wait = alt ? 8 * k : 2 * k;
      const choices = ['單車', '公車', '汽車'];
      const times = [30 * k, 15 * k + wait, 20 * k];
      const allowed = [false, true, true];
      const win = times[1] < times[2] ? 1 : 2;
      return question(
        `兩人需同車。單車只有 1 座。公車有 4 座，時速 24 公里，走 ${d} 公里、等 ${wait} 分鐘。汽車有 2 座，時速 36 公里，繞行後共 ${12 * k} 公里。選最快且座位足夠的方式。`,
        '',
        win,
        '先排除座位不足，再比較總時間。',
        `公車 ${times[1]} 分鐘，汽車 ${times[2]} 分鐘。選${choices[win]}。`,
        (a) =>
          allowed[a] &&
          times[a] === Math.min(...times.filter((_, i) => allowed[i])),
        choices,
      );
    },
  ],
  [
    '倒推發車',
    3,
    (k) =>
      question(
        `出發後要走 ${6 * k} 公里，時速 36 公里，途中換乘需 4 分鐘。出發窗口還有 ${12 * k + 8} 分鐘。最晚可在幾分鐘後出發？`,
        '分鐘',
        2 * k + 4,
        '先算路程所需時間，再從期限倒推。',
        `${12 * k + 8} − ${10 * k} − 4。`,
        (a) => a + 4 + dTime(6 * k, 36) === 12 * k + 8,
      ),
  ],
  [
    '逆推第二段',
    3,
    (k) =>
      question(
        `整趟平均時速 18 公里，總共 40 分鐘。第一段行了 ${k} 公里，第二段花 20 分鐘。第二段時速是多少？`,
        '公里／小時',
        (12 - k) * 3,
        '由平均速率求全程距離，再扣第一段。',
        `18 × 40/60 = 12，(12 − ${k}) ÷ (20/60)。`,
        (a) => Math.abs((k + a / 3) / (40 / 60) - 18) < 1e-8,
      ),
  ],
];
function dTime(d, v) {
  return (d / v) * 60;
}
export const BANK = templates.flatMap(([topic, level, make], i) =>
  ports.map((where, j) => {
    const base = make(j + 1);
    if (!Number.isFinite(base.answer) || !base.check(base.answer))
      throw Error('題庫驗證失敗 ' + topic);
    const { check, ...q } = base;
    return {
      ...q,
      id: `Q${String(i + 1).padStart(2, '0')}-${j + 1}`,
      topic,
      level,
      text: `【${where}調度演練】${q.text}`,
    };
  }),
);
const taskGoals = {
  bike: '取得腳踏車鑰匙',
  garage: '啟用汽車',
  depot: '取得補給箱',
  fuel: '取得燃料桶',
  bridge: '恢復中央橋通行',
  npc: '接上居民',
  base: '支援全隊',
  power: '取得滑板車',
  rescue: '領取救援裝備',
  track: '解鎖跑步',
  workshop: '領取維修工具',
  bus: '取得乘車資格',
};
export function assign(p, station, level, choice, topic) {
  const localTopics = {
    track: ['求速率', '求時間', '平均速率', '秒速轉時速'],
    bike: ['交通工具比較', '求時間', '來回救援'],
    power: ['分速轉時速', '秒速轉時速', '求距離'],
    bus: ['等待與休息', '倒推發車', '等候與繞路', '時間換算'],
    garage: ['多階段行程', '求速率', '反推行程', '多條件決策'],
    depot: ['求距離', '公里與公尺', '來回救援'],
    fuel: ['求距離', '多階段行程', '逆推第二段'],
    bridge: ['等候與繞路', '限時撤離', '交通工具比較'],
    workshop: ['等待與休息', '限時撤離', '反推行程'],
    rescue: ['來回救援', '交通工具比較', '倒推發車'],
    npc: ['來回救援', '限時撤離', '多條件決策'],
  };
  const scoped = BANK.filter(
    (q) => (!topic || q.topic === topic) && (!choice || q.id === choice),
  );
  const exact = scoped.filter((q) => q.level === level);
  const byStation = exact.filter(
    (q) =>
      (localTopics[station] || []).includes(q.topic) &&
      !p.history.slice(-8).includes(q.id),
  );
  const candidates = choice
    ? scoped
    : !topic && byStation.length >= 2
      ? byStation
      : exact.length
        ? exact
        : scoped;
  if (!candidates.length) throw Error('找不到題目');
  const ordered = candidates.filter(
    (q) => !p.history.slice(-48).includes(q.id),
  );
  const pool = ordered.length ? ordered : candidates;
  const novel = pool.filter((q) => !p.recentTopics.slice(-2).includes(q.topic));
  const source = novel.length ? novel : pool;
  const q = source[randomInt(source.length)];
  p.history.push(q.id);
  p.recentTopics.push(q.topic);
  p.history = p.history.slice(-60);
  p.recentTopics = p.recentTopics.slice(-3);
  return {
    ...q,
    goal: taskGoals[station] || '指揮中心指派',
    station,
    qid: randomUUID(),
    tries: 0,
    hints: 0,
    age: 0,
  };
}
export function publicTask(q, teacher = false, steps = false) {
  if (!q) return null;
  const { answer, steps: solution, hint, ...rest } = q;
  return {
    ...rest,
    ...(teacher || q.hints ? { hint } : {}),
    ...(teacher
      ? { answer, steps: solution }
      : steps && q.tries
        ? { steps: solution }
        : {}),
  };
}
const aliases = {
  分鐘: ['分鐘', '分', 'min'],
  公里: ['公里', '千米', 'km'],
  公尺: ['公尺', '米', 'm'],
  '公里／小時': ['公里/小時', '公里/時', 'km/h', 'kph'],
};
export function parseAnswer(input, q) {
  let s = String(input ?? '')
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '');
  if (q.options) {
    return /^\d+$/.test(s) && Number(s) < q.options.length ? Number(s) : NaN;
  }
  for (const suffix of aliases[q.unit] || [q.unit])
    if (s.endsWith(suffix)) {
      s = s.slice(0, -suffix.length);
      break;
    }
  if (!/^\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)?$/.test(s)) return NaN;
  const [a, b = 1] = s.split('/').map(Number);
  return b > 0 ? a / b : NaN;
}
export function correct(input, q) {
  const v = parseAnswer(input, q);
  return (
    Number.isFinite(v) &&
    Math.abs(v - q.answer) < (q.options ? 1e-8 : 0.00500001)
  );
}

export function errorFeedback(input, q) {
  if (q.options)
    return {
      kind: '路線條件與比較',
      advice: '重新檢查座位或時限，再比較符合條件的路線。',
    };
  const entered = parseAnswer(input, q);
  if (!Number.isFinite(entered))
    return {
      kind: '答案格式或單位',
      advice:
        '可以輸入數字或分數。若有填單位，請使用題目指定的「' + q.unit + '」。',
    };
  const ratio = q.answer > 0 ? entered / q.answer : 0;
  if ([60, 1 / 60].some((k) => Math.abs(ratio / k - 1) < 0.001))
    return {
      kind: '時間單位換算',
      advice: '檢查小時與分鐘。1 小時是 60 分鐘，先統一速率和時間的單位。',
    };
  if ([1000, 0.001].some((k) => Math.abs(ratio / k - 1) < 0.001))
    return {
      kind: '距離單位換算',
      advice: '檢查公里與公尺。先把題目中的距離寫成同一種單位。',
    };
  if (q.topic.includes('平均'))
    return {
      kind: '平均速率計算',
      advice: '把每段距離加起來，再除以完整行程的時間。',
    };
  return { kind: q.topic, advice: q.hint };
}
