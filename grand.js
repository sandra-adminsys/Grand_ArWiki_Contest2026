// صفحة المسابقة الكبرى: دليل ثابت، وأرقام حية خفيفة (المسجَّلون ومقالات اليوم)

const START = Date.parse('2026-12-10T00:00:00Z');
const END = Date.parse('2027-01-30T23:59:59Z');
const PRIZES = [1200, 1000, 900, 850, 750, 700, 650, 600, 550, 500, 450, 400, 350, 300, 250, 200, 150];
const RULE = CONFIG.contests[GRAND].scoring;
const ORGANIZERS = ['روتانا', 'فيصل', 'Mohammed Qays'];
const JURY = ['باسم', 'Michel Bakni', 'Mervat', 'إسلام', 'Dr-Taher', 'Mahmoudalrawi', 'Elph'];
const LISTS = [
  ['كرة قدم', '/المقالات المقترحة/مقالات جديدة/كرة قدم'],
  ['تقانة', '/المقالات المقترحة/مقالات جديدة/تقانة'],
  ['سياسة', '/المقالات المقترحة/مقالات جديدة/سياسة'],
  ['طب', '/المقالات المقترحة/مقالات جديدة/طب'],
  ['شخصيات وأعلام', '/المقالات المقترحة/مقالات جديدة/أعلام'],
  ['تربية وتعليم', '/المقالات المقترحة/تعليم'],
  ['مهام التطوير', '/المقالات المقترحة/مهام تطوير خاصة/القائمة 1']
];

const $ = id => document.getElementById(id);
const userLink = name => wikiLink('مستخدم:' + name, name);
// أسماء المشاركين تفتح نافذة أعمالهم (userview.js)
const userButton = name => el('button', { type: 'button', class: 'linklike', 'data-user': name }, name);
const contestPeriod = () => ({
  page: GRAND, from: '2026-12-10', to: '2027-01-30', tz: '+00:00', started: Date.now() >= START,
  fetchedAt: Math.floor(Date.now() / (CONFIG.refreshMinutes * 60000))   // تتقادم النسخة المحفوظة
});
let people = [];                       // [{ name, status }]
let peopleAt = 0;                      // وقت آخر جلب ناجح
let shownBack = 0;                     // اليوم المعروض: 0 اليوم، 1 أمس

// ---------- العد التنازلي ----------
function renderClock() {
  const now = Date.now();
  const target = now < START ? START : END;
  $('clockLabel').textContent = now < START ? 'تبدأ بعد' : now <= END ? 'تنتهي بعد' : 'انتهت المسابقة';
  let left = Math.max(0, Math.floor((target - now) / 1000));
  const parts = [['يوم', 86400], ['ساعة', 3600], ['دقيقة', 60], ['ثانية', 1]].map(([label, size]) => {
    const value = Math.floor(left / size);
    left -= value * size;
    return el('span', {}, el('strong', {}, String(value)), label);
  });
  $('clock').hidden = now > END;
  $('clock').replaceChildren(...parts);

  // نميّز أول موعد لم يمضِ بعد
  const next = [...document.querySelectorAll('[data-until]')].find(item => Date.parse(item.dataset.until) > now);
  for (const item of document.querySelectorAll('.timeline li')) {
    item.classList.toggle('next', item === next);
    item.classList.toggle('past', Boolean(item.dataset.until) && Date.parse(item.dataset.until) <= now);
  }
}

// لا نحدّث ساعة لا يراها أحد: تتوقف بإخفاء الصفحة وتعود بإظهارها
let clockTimer;
function runClock() {
  clearInterval(clockTimer);
  renderClock();
  if (!document.hidden) clockTimer = setInterval(renderClock, 1000);
}

// ---------- الجوائز ----------
function renderPrizes() {
  $('statPrize').textContent = num(PRIZES.reduce((a, b) => a + b, 0));
  $('statPlaces').textContent = num(PRIZES.length);

  // ترتيب المنصة من اليمين: الثاني ثم الأول ثم الثالث
  $('prizePodium').replaceChildren(...[1, 0, 2].map(i => el('div', { class: 'place place-' + (i + 1) },
    el('div', { class: 'winner' }, el('span', { class: 'medal' }, ['🥇', '🥈', '🥉'][i]),
      el('span', { class: 'score' }, num(PRIZES[i])), el('small', {}, 'دولار')),
    el('div', { class: 'block' }, String(i + 1)))));

  $('prizeRest').replaceChildren(...PRIZES.slice(3).map((value, i) => el('div', { class: 'dayrow' },
    el('span', { class: 'name' }, `المركز ${i + 4}`),
    el('span', { class: 'track-x' }, el('i', { style: `width:${value / PRIZES[3] * 100}%` })),
    el('span', { class: 'value' }, num(value)))));
}

// ---------- المشاركون ----------
// صفوف القالب: {{…/مشارك|المستخدم=…|الحالة=…}}
function parsePeople(text) {
  const found = new Map();
  const visible = text.replace(/<!--[\s\S]*?-->/g, '');
  for (const m of visible.matchAll(/\/مشارك\s*\|\s*المستخدم\s*=([^|}\n]*)(?:\|\s*الحالة\s*=([^|}\n]*))?/g)) {
    const name = cleanUser(m[1]);
    if (name) found.set(name, (m[2] || '').trim() || 'جديد');
  }
  return [...found].map(([name, status]) => ({ name, status }));
}

function renderPeople() {
  const query = $('peopleSearch').value.trim().toLowerCase();
  const status = $('peopleStatus').value;
  const shown = people.filter(p => (!status || p.status === status) && p.name.toLowerCase().includes(query));
  $('peopleCount').textContent = shown.length ? `${num(shown.length)} من ${num(people.length)}` : 'لا يوجد اسم مطابق.';
  $('peopleList').replaceChildren(...shown.map(p => el('li', { class: p.status === 'مقبول' ? 'accepted' : null },
    userButton(p.name), el('small', {}, p.status))));
}

async function loadPeople() {
  const title = GRAND + '/المشاركون';
  const texts = await getPages([title], () => {});
  const found = parsePeople(texts[title] || '');
  if (!found.length) throw new Error('لم أجد أسماء في صفحة المشاركين.');
  people = found;
  peopleAt = Date.now();
  $('peopleUpdated').textContent = 'آخر تحديث للقائمة: ' +
    new Date().toLocaleTimeString('ar-u-nu-latn', { hour: '2-digit', minute: '2-digit' }) +
    `، وتتحدّث كل ${num(CONFIG.refreshMinutes)} دقائق.`;

  const counts = people.reduce((map, p) => map.set(p.status, (map.get(p.status) || 0) + 1), new Map());
  $('statAll').textContent = num(people.length);
  $('statNote').textContent = [...counts].map(([status, n]) => `${status}: ${num(n)}`).join(' · ');
  const chosen = $('peopleStatus').value;                 // لا نضيّع اختيار الزائر عند التحديث
  $('peopleStatus').replaceChildren(el('option', { value: '' }, 'كل الحالات'),
    ...[...counts.keys()].map(status => el('option', { value: status }, status)));
  $('peopleStatus').value = counts.has(chosen) ? chosen : '';
  renderPeople();
}

// ---------- القوائم المقترحة: نعرض المنشور منها ----------
async function loadLists() {
  const data = await api({ action: 'query', prop: 'info', titles: LISTS.map(([, path]) => GRAND + path).join('|') }, () => {});
  const exists = new Set(data.query.pages.filter(page => !page.missing).map(page => page.title));
  $('lists').replaceChildren(...LISTS.map(([label, path]) => exists.has(GRAND + path)
    ? el('li', {}, wikiLink(GRAND + path, label))
    : el('li', { class: 'soon' }, `${label} (لم تُنشر بعد)`)));
}

// ---------- مقالات اليوم ----------
// طلب خفيف: ما أُنشئ في يوم واحد فقط، دون الأحجام
const dayStart = back => {
  const date = new Date(Date.now() - back * 86400000);
  return Date.parse(date.toISOString().slice(0, 10) + 'T00:00:00Z');
};

function todayRows(creations) {
  const counts = new Map();
  for (const c of creations) {
    if ((c.tags || []).includes('mw-new-redirect')) continue;
    counts.set(c.user, (counts.get(c.user) || 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]);
}

function renderToday(rows) {
  $('todayStatus').textContent = rows.length
    ? `${num(rows.reduce((total, r) => total + r[1], 0))} مقالة من ${num(rows.length)} مشاركين.`
    : 'لا مقالات في هذا اليوم حتى الآن.';
  $('todayTable').replaceChildren(rows.length ? table(['#', 'المشارك', 'المقالات'], rows.map(([user, count], i) => el('tr', {},
    el('td', {}, num(i + 1)), el('td', {}, userButton(user)), el('td', {}, levelBadge(count))))) : '');
}

let todayRequest = 0;
async function loadToday(back) {
  const id = ++todayRequest;
  shownBack = back;
  for (const button of document.querySelectorAll('[data-back]')) {
    button.setAttribute('aria-pressed', String(Number(button.dataset.back) === back));
  }
  const from = Math.max(START, dayStart(back));
  const to = Math.min(END, Date.now(), dayStart(back) + 86400000 - 1000);
  $('todayTable').replaceChildren();
  if (from > to) {
    $('todayStatus').textContent = 'لا مقالات محسوبة في هذا اليوم: خارج مدة المسابقة.';
    return;
  }
  $('todayStatus').textContent = 'جلب مقالات اليوم…';
  try {
    const status = text => { if (id === todayRequest) $('todayStatus').textContent = text; };
    const creations = await getCreations(people.map(p => p.name), new Date(from), new Date(to), status);
    if (id === todayRequest) renderToday(todayRows(creations));
  } catch (error) {
    if (id === todayRequest) $('todayStatus').textContent = 'تعذّر الجلب: ' + error.message;
  }
}

// ---------- التقرير الموجز ----------
const fullSizes = new Map();           // مقالات بلغت أقصى نقاط الحجم: لا نطلب حجمها ثانية
const FULL_SIZE = RULE.min + RULE.cap / RULE.bonus * RULE.step;
let reportAt = 0;
let reportNames = '';
let reportBusy = false;

// المقالات الجديدة للأسماء بين وقتين، بأحجامها الحالية
async function reportArticles(names, from, to, status) {
  const creations = (await getCreations(names, new Date(from), new Date(to), status))
    .filter(c => !(c.tags || []).includes('mw-new-redirect'));
  const info = await getInfo([...new Set(creations.map(c => c.title))], status, fullSizes);
  const articles = new Map();
  for (const c of creations) {
    const page = info.pages.get(c.title);
    if (!page || page.missing || info.redirects.has(c.title)) continue;
    if (page.length >= FULL_SIZE) fullSizes.set(c.title, page.length);
    articles.set(c.title, { user: c.user, size: page.length });
  }
  return [...articles.values()];
}

// صف لكل مسجَّل ولو بأصفار
function reportRows(names, articles) {
  const rows = new Map(names.map(user => [user, { user, total: 0, points: 0 }]));
  for (const a of articles) {
    const row = rows.get(a.user);
    if (!row) continue;
    row.total++;
    row.points += pointsOf(a.size, RULE);
  }
  return [...rows.values()].sort((a, b) => b.points - a.points || b.total - a.total);
}

function renderReport(rows) {
  const total = key => num(rows.reduce((sum, r) => sum + r[key], 0));
  $('reportTotals').replaceChildren('مقالات المسابقة: ', el('strong', {}, total('total')),
    ' · إجمالي النقاط: ', el('strong', {}, total('points')));
  $('reportTable').replaceChildren(table(['#', 'المشارك', 'المقالات', 'النقاط'],
    rows.map((r, i) => el('tr', {},
      el('td', {}, num(i + 1)), el('td', {}, userButton(r.user)),
      el('td', {}, num(r.total)), el('td', {}, el('strong', {}, num(r.points)))))));
}

async function loadReport() {
  if (reportBusy) return;
  reportBusy = true;
  const names = people.map(p => p.name);
  const status = text => { $('reportStatus').textContent = text; };
  try {
    const now = Date.now();
    const articles = now < START ? [] : await reportArticles(names, START, Math.min(END, now), status);
    renderReport(reportRows(names, articles));
    status(now < START ? 'لم تبدأ المسابقة بعد، فالأرقام أصفار.'
      : 'آخر تحديث: ' + new Date(now).toLocaleTimeString('ar-u-nu-latn', { hour: '2-digit', minute: '2-digit' }));
    reportAt = now;
    reportNames = names.join('|');
  } catch (error) {
    status('تعذّر إعداد التقرير: ' + error.message);
  } finally {
    reportBusy = false;
  }
}

// ---------- التحديث الدوري ----------
// المسجَّلون الجدد يظهرون دون إعادة تحميل الصفحة، ومعهم أرقام اليوم
let refreshing = false;
async function refreshPeople() {
  if (document.hidden || refreshing || Date.now() - peopleAt < CONFIG.refreshMinutes * 60000) return;
  refreshing = true;
  try {
    await loadPeople();
    const changed = people.map(p => p.name).join('|') !== reportNames;
    if (changed || Date.now() - reportAt >= 3 * CONFIG.refreshMinutes * 60000) loadReport();
    if (Date.now() >= START) {
      $('todayPick').hidden = false;
      await loadToday(shownBack);
    }
  } catch (error) {
    // نبقي القائمة السابقة ونعيد المحاولة في الدورة التالية
  } finally {
    refreshing = false;
  }
}

// ---------- التشغيل ----------
async function start() {
  for (const link of document.querySelectorAll('[data-wiki]')) {
    link.href = wikiUrl(GRAND + link.dataset.wiki);
    link.target = '_blank';
    link.rel = 'noopener';
  }
  setupUserView(contestPeriod);
  runClock();
  document.addEventListener('visibilitychange', runClock);
  renderPrizes();
  $('todayLegend').replaceChildren(levelLegend());
  $('organizers').replaceChildren(...ORGANIZERS.map(name => el('li', {}, userLink(name))));
  $('jury').replaceChildren(...JURY.map(name => el('li', {}, userLink(name))));
  $('peopleSearch').addEventListener('input', renderPeople);
  $('peopleStatus').addEventListener('change', renderPeople);
  for (const button of document.querySelectorAll('[data-back]')) {
    button.addEventListener('click', () => loadToday(Number(button.dataset.back)));
  }

  setInterval(refreshPeople, 60000);
  document.addEventListener('visibilitychange', refreshPeople);

  loadLists().catch(() => { $('lists').replaceChildren(el('li', {}, 'تعذّر جلب القوائم.')); });
  if (Date.now() < START) $('todayStatus').textContent = 'تظهر الأرقام هنا ابتداءً من 10 ديسمبر.';
  try {
    await loadPeople();
  } catch (error) {
    $('peopleCount').textContent = 'تعذّر جلب المشاركين: ' + error.message;
    $('statAll').textContent = '—';
    $('reportStatus').textContent = 'تعذّر إعداد التقرير دون قائمة المشاركين.';
    return;
  }
  loadReport();
  if (Date.now() >= START) {
    $('todayPick').hidden = false;
    loadToday(0);
  }
}

start();
