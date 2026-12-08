// صفحة المسابقة الكبرى: دليل ثابت، وأرقام حية خفيفة (المسجَّلون ومقالات اليوم)

const START = Date.parse('2026-12-10T00:00:00Z');
const END = Date.parse('2027-01-30T23:59:59Z');
const PRIZES = [1200, 1000, 900, 850, 750, 700, 650, 600, 550, 500, 450, 400, 350, 300, 250, 200, 150];
const RULE = CONFIG.contests[GRAND].scoring;
// علامة اللجنة ← النقاط الإضافية
const MARKS = [['6 أو أقل', 0], ['7', 5], ['8', 10], ['9', 15]];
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
const CHECKS = [
  'حجمها 4000 بايت فأكثر',
  'أنشأتُها بين 10 ديسمبر و30 يناير',
  'موضوعها يستوفي معايير الملحوظية',
  'لغتها فصحى سليمة، بلا ترجمة آلية ركيكة',
  'لم يولِّد الذكاء الاصطناعي أي جزء منها',
  'فيها مراجع',
  'فيها تصنيفات ملائمة',
  'فيها وصلات داخلية',
  'فيها صندوق معلومات',
  'فيها شريط بوابات',
  'فيها صور إن لزم',
  'لا تشارك في مسابقة أخرى',
  'أدرجتُها في صفحة تقريري'
];
const CHECK_KEY = 'grand:checks';

const $ = id => document.getElementById(id);
const wikiUrl = title => CONFIG.wiki + encodeURIComponent(title.replace(/ /g, '_'));
const external = (title, label) => el('a', { href: wikiUrl(title), target: '_blank', rel: 'noopener' }, label);
const userLink = name => external('مستخدم:' + name, name);
let people = [];                       // [{ name, status }]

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

// ---------- حاسبة النقاط ----------
function renderCalc() {
  const size = Math.max(0, Number($('calcSize').value) || 0);
  const bySize = pointsOf(size, RULE);
  // المقالة دون الحد الأدنى لا تُقبل، فلا نقاط جودة لها
  const accepted = size >= RULE.min;
  const language = accepted ? Number($('calcLanguage').value) : 0;
  const format = accepted ? Number($('calcFormat').value) : 0;
  $('calcTotal').textContent = num(bySize + language + format);

  const nextAt = !accepted ? RULE.min
    : bySize < RULE.base + RULE.cap ? RULE.min + (Math.floor((size - RULE.min) / RULE.step) + 1) * RULE.step : 0;
  $('calcDetail').textContent = (accepted
    ? `الحجم ${num(bySize)} + اللغة ${num(language)} + التنسيق ${num(format)}. `
    : 'دون الحد الأدنى: لا تُحتسب. ') +
    (nextAt ? `تنقصك ${num(nextAt - size)} بايت للدرجة التالية.` : 'بلغت أقصى نقاط الحجم.');
}

function setupCalc() {
  for (const select of document.querySelectorAll('.mark')) {
    select.replaceChildren(...MARKS.map(([label, points]) =>
      el('option', { value: points }, `${label} (+${points})`)));
  }
  const rows = Array.from({ length: RULE.cap / RULE.bonus + 1 }, (_, i) => RULE.min + i * RULE.step)
    .map(size => [size, pointsOf(size, RULE)]);
  $('sizeSteps').replaceChildren(
    el('tbody', {},
      el('tr', {}, el('th', {}, 'من (بايت)'), ...rows.map(([size]) => el('td', {}, num(size)))),
      el('tr', {}, el('th', {}, 'النقاط'), ...rows.map(([, points]) => el('td', {}, el('strong', {}, num(points)))))));

  $('calcRange').addEventListener('input', e => { $('calcSize').value = e.target.value; renderCalc(); });
  $('calcSize').addEventListener('input', e => { $('calcRange').value = e.target.value; renderCalc(); });
  for (const select of document.querySelectorAll('.mark')) select.addEventListener('change', renderCalc);
  renderCalc();
}

// ---------- قائمة الفحص ----------
function setupChecklist() {
  let done = [];
  try { done = JSON.parse(localStorage.getItem(CHECK_KEY)) || []; } catch (e) { /* التخزين غير متاح */ }
  const boxes = CHECKS.map(text => el('input', { type: 'checkbox' }));
  boxes.forEach((box, i) => { box.checked = done.includes(CHECKS[i]); });

  const update = () => {
    const checked = CHECKS.filter((text, i) => boxes[i].checked);
    $('checkMeter').style.width = (checked.length / CHECKS.length * 100) + '%';
    $('checkCount').textContent = checked.length === CHECKS.length
      ? '✓ اكتمل الفحص.' : `${num(checked.length)} من ${num(CHECKS.length)}`;
    try { localStorage.setItem(CHECK_KEY, JSON.stringify(checked)); } catch (e) { /* لا يضر */ }
  };
  $('checklist').replaceChildren(...CHECKS.map((text, i) => el('li', {}, el('label', {}, boxes[i], text))));
  $('checklist').addEventListener('change', update);
  $('checkReset').addEventListener('click', () => { boxes.forEach(box => { box.checked = false; }); update(); });
  update();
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
    userLink(p.name), el('small', {}, p.status))));
}

async function loadPeople() {
  const title = GRAND + '/المشاركون';
  const texts = await getPages([title], () => {});
  people = parsePeople(texts[title] || '');
  if (!people.length) throw new Error('لم أجد أسماء في صفحة المشاركين.');

  const counts = people.reduce((map, p) => map.set(p.status, (map.get(p.status) || 0) + 1), new Map());
  $('statAll').textContent = num(people.length);
  $('statNote').textContent = [...counts].map(([status, n]) => `${status}: ${num(n)}`).join(' · ');
  $('peopleStatus').replaceChildren(el('option', { value: '' }, 'كل الحالات'),
    ...[...counts.keys()].map(status => el('option', { value: status }, status)));
  renderPeople();
}

// ---------- القوائم المقترحة: نعرض المنشور منها ----------
async function loadLists() {
  const data = await api({ action: 'query', prop: 'info', titles: LISTS.map(([, path]) => GRAND + path).join('|') }, () => {});
  const exists = new Set(data.query.pages.filter(page => !page.missing).map(page => page.title));
  $('lists').replaceChildren(...LISTS.map(([label, path]) => exists.has(GRAND + path)
    ? el('li', {}, external(GRAND + path, label))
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
  $('todayTable').replaceChildren(rows.length ? el('table', {},
    el('thead', {}, el('tr', {}, el('th', {}, '#'), el('th', {}, 'المشارك'), el('th', {}, 'المقالات'))),
    el('tbody', {}, ...rows.map(([user, count], i) => el('tr', {},
      el('td', {}, num(i + 1)), el('td', {}, userLink(user)), el('td', {}, levelBadge(count)))))) : '');
}

let todayRequest = 0;
async function loadToday(back) {
  const id = ++todayRequest;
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

// ---------- التشغيل ----------
async function start() {
  for (const link of document.querySelectorAll('[data-wiki]')) {
    link.href = wikiUrl(GRAND + link.dataset.wiki);
    link.target = '_blank';
    link.rel = 'noopener';
  }
  renderClock();
  setInterval(renderClock, 1000);
  renderPrizes();
  setupCalc();
  setupChecklist();
  $('todayLegend').replaceChildren(levelLegend());
  $('organizers').replaceChildren(...ORGANIZERS.map(name => el('li', {}, userLink(name))));
  $('jury').replaceChildren(...JURY.map(name => el('li', {}, userLink(name))));
  $('peopleSearch').addEventListener('input', renderPeople);
  $('peopleStatus').addEventListener('change', renderPeople);
  for (const button of document.querySelectorAll('[data-back]')) {
    button.addEventListener('click', () => loadToday(Number(button.dataset.back)));
  }

  loadLists().catch(() => { $('lists').replaceChildren(el('li', {}, 'تعذّر جلب القوائم.')); });
  if (Date.now() < START) $('todayStatus').textContent = 'تظهر الأرقام هنا ابتداءً من 10 ديسمبر.';
  try {
    await loadPeople();
  } catch (error) {
    $('peopleCount').textContent = 'تعذّر جلب المشاركين: ' + error.message;
    $('statAll').textContent = '—';
    return;
  }
  if (Date.now() >= START) {
    $('todayPick').hidden = false;
    loadToday(0);
  }
}

start();
