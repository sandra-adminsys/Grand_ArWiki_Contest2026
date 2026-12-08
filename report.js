// تقرير دوري عن مسابقة: المشاركون والمقالات ومستويات الإنتاج اليومي (أصفر وبرتقالي وأحمر)
// التشغيل:  node report.js [--out مجلد] [--page "عنوان الصفحة"] [--now 2026-12-11T09:00:00Z]
// يستعمل ملفات اللوحة نفسها، فقاعدة العدّ في الاثنين واحدة

const fs = require('fs');
const path = require('path');

const source = ['config.js', 'data.js', 'discover.js']
  .map(file => fs.readFileSync(path.join(__dirname, file), 'utf8')).join('\n');

// ويكيبيديا تطلب من البرامج تعريف نفسها
const identified = (url, options) =>
  fetch(url, { ...options, headers: { 'User-Agent': 'ContestReport/1.0 (arwiki dashboard script)' } });

const core = new Function('fetch', `${source}\nreturn { CONFIG, loadModel, dayOf, levelOf, levelRanges };`)(identified);

const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];

const page = args.page || core.CONFIG.defaultPage;
const rules = core.CONFIG.contests[page] || {};
const minSize = rules.scoring ? rules.scoring.min : 4000;
const out = path.resolve(args.out || path.join(__dirname, 'reports'));

const count = (list, keyOf) => list.reduce((map, item) => map.set(keyOf(item), (map.get(keyOf(item)) || 0) + 1), new Map());
const table = (headers, rows) => [
  `| ${headers.join(' | ')} |`,
  `|${headers.map(() => '---').join('|')}|`,
  ...rows.map(row => `| ${row.join(' | ')} |`)
].join('\n');

function build(model, now, previous) {
  const { name, from, to, tz } = model.setup;
  const today = core.dayOf(now.toISOString(), tz);
  const yesterday = core.dayOf(new Date(now - 86400000).toISOString(), tz);
  const dayNumber = Math.round((Date.parse(today) - Date.parse(from)) / 86400000) + 1;
  const totalDays = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  const stamp = now.toISOString().slice(0, 16).replace('T', ' ');

  const lines = [`# تقرير ${name}`, '', `وقت التقرير: ${stamp} UTC · المسابقة من ${from} إلى ${to}`];
  const change = (value, old) => old === undefined || value === old ? '' : ` (${value > old ? '+' : ''}${value - old})`;

  // قبل البداية نعرض التقرير كاملًا بأصفار، فيُعرف شكله
  const started = now >= new Date(`${from}T00:00:00${tz}`);
  const phase = !started ? '**لم تبدأ المسابقة بعد.**'
    : dayNumber > totalDays ? 'انتهت المسابقة' : `اليوم ${dayNumber} من ${totalDays}`;

  const articles = model.articles.filter(a => Date.parse(a.time) <= now.getTime());
  const writers = new Set(articles.map(a => a.user)).size;
  const recent = articles.filter(a => now - Date.parse(a.time) <= 12 * 3600000);

  lines.push('', phase, '', '## الخلاصة', '',
    table(['البند', 'العدد'], [
      ['المسجَّلون', `${model.participants}${change(model.participants, previous.participants)}`],
      ['من أنشأ مقالة واحدة على الأقل', writers],
      ['المقالات الجديدة', `${articles.length}${change(articles.length, previous.articles)}`],
      [`منها ${minSize} بايت فأكثر`, articles.filter(a => a.size >= minSize).length],
      ['أُنشئت في آخر 12 ساعة', recent.length]
    ]));

  // مقالات كل مشارك في كل يوم
  const perDay = [...count(articles, a => `${core.dayOf(a.time, tz)}\t${a.user}`)].map(([key, total]) => {
    const [day, user] = key.split('\t');
    const large = articles.filter(a => a.user === user && a.size >= minSize && core.dayOf(a.time, tz) === day).length;
    return { day, user, total, large };
  }).sort((a, b) => b.day.localeCompare(a.day) || b.total - a.total);

  // 🆕 لمن ظهر أول مرة أو ارتفع مستواه منذ التقرير السابق
  const over = perDay.filter(r => core.levelOf(r.total));
  const known = new Set(previous.over || []);
  const id = r => `${r.day}\t${r.user}\t${core.levelOf(r.total).key}`;
  const overTable = rows => rows.length
    ? table(['اللون', 'اليوم', 'المشارك', 'مقالات اليوم', `منها ${minSize}+ بايت`],
      rows.map(r => [core.levelOf(r.total).icon, r.day, `${r.user}${known.has(id(r)) ? '' : ' 🆕'}`, r.total, r.large]))
    : 'لا أحد.';

  const recentDay = r => r.day === today || r.day === yesterday;
  const ranges = core.levelRanges();
  const lowest = ranges[0].above;
  lines.push('', `## ⚠️ تجاوزوا ${lowest} مقالة في يوم واحد`, '',
    ranges.map(level => `${level.icon} ${level.range}`).join(' · '), '',
    `**اليوم ${today} (لم ينتهِ بعد) وأمس ${yesterday}:**`, '',
    overTable(over.filter(recentDay).sort((a, b) => b.total - a.total)));

  // الأيام السابقة: البرتقالي والأحمر فقط، والأصفر عددًا، حتى لا يطول التقرير
  const earlier = over.filter(r => !recentDay(r));
  const high = earlier.filter(r => core.levelOf(r.total).key !== 'yellow');
  if (earlier.length) lines.push('', '**أيام سابقة (البرتقالي والأحمر):**', '', overTable(high),
    '', `ومرات المستوى الأصفر في الأيام السابقة: ${earlier.length - high.length}.`);

  const top = [...count(articles, a => a.user)].sort((a, b) => b[1] - a[1]).slice(0, 10);
  lines.push('', '## أكثر المشاركين إنشاءً', '',
    top.length ? table(['#', 'المشارك', 'المقالات'], top.map(([user, total], i) => [i + 1, user, total])) : 'لا مقالات بعد.');

  lines.push('', '---', 'يُحسب: مقالات جديدة أنشأها المسجَّلون وليست تحويلة، بأيام ' + `UTC${tz}` + '. ' +
    'لا يشمل: مهام التطوير، والمقالات المنقولة من الملعب، والمحذوفة. المقالة التي بلغت الحد الأدنى تبقى محسوبة فيه ولو صغرت لاحقًا.');

  return { text: lines.join('\n'), state: { participants: model.participants, articles: articles.length, over: over.map(id) } };
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const stateFile = path.join(out, 'state.json');
  let previous = {};
  try {
    const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    if (saved.page === page) previous = saved;
  } catch (e) { /* أول تقرير */ }

  // ما بلغ الحد الأدنى سابقًا لا نطلب حجمه ثانية، فتقلّ الطلبات كثيرًا
  const known = new Map(Object.entries(previous.sizes || {}));
  // رسائل التمهّل تظهر على stderr حتى يُعرف سبب أي بطء
  const waiting = message => { if (message.includes('التمهّل')) console.error(message); };
  const model = await core.loadModel({ page, from: '', to: '', tz: '', mode: 'all' }, waiting, known);
  const now = args.now ? new Date(args.now) : new Date();

  const { text, state } = build(model, now, previous);
  const sizes = Object.fromEntries(model.articles.filter(a => a.size >= minSize).map(a => [a.title, a.size]));
  const file = path.join(out, now.toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.md');
  fs.writeFileSync(file, `<div dir="rtl">

${text}

</div>
`);
  fs.writeFileSync(stateFile, JSON.stringify({ page, ...state, sizes }));

  console.log(text);
  console.log(`
حُفظ في: ${file}`);
})().catch(error => {
  console.error('تعذّر إعداد التقرير: ' + error.message);
  process.exit(1);
});
