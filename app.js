// رسم اللوحة وتفاعلها (التحميل واختيار المسابقة في loader.js)

// ---------- ثوابت وحالة ----------
const PER_PAGE = 20;

const state = {
  model: null, setup: null, group: 'all', user: 'all', day: '',
  search: '', sort: 'newest', page: 1, tab: 'daily', animate: false
};
let globe = null;
const $ = id => document.getElementById(id);

// ---------- أدوات الحساب ----------
const dayKey = time => dayOf(time, state.model.setup.tz);
const today = () => dayKey(new Date().toISOString());
const rules = () => CONFIG.contests[state.model.setup.page] || {};

// إنشاء منسّق التاريخ مكلف، فنحفظ واحدًا لكل شكل
const formatters = new Map();
function dayText(key, options) {
  const id = JSON.stringify(options);
  if (!formatters.has(id)) {
    formatters.set(id, new Intl.DateTimeFormat('ar-u-ca-gregory-nu-latn', { timeZone: 'UTC', ...options }));
  }
  return formatters.get(id).format(new Date(key + 'T12:00:00Z'));
}
const shortDay = key => dayText(key, { day: 'numeric', month: 'long' });
const fullDay = key => dayText(key, { day: 'numeric', month: 'long', year: 'numeric' });
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

function competitionDays() {
  const { from, to } = state.model.setup;
  const days = [];
  for (let t = Date.parse(from); t <= Date.parse(to) && days.length < 750; t += 86400000) {
    days.push(new Date(t).toISOString().slice(0, 10));
  }
  return days;
}

function groupBy(list, keyOf) {
  const map = new Map();
  for (const item of list) {
    const key = keyOf(item);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  }
  return map;
}

// صف لكل مشارك، مرتبًا بالنقاط إن كان للمسابقة نظام نقاط، وإلا بعدد المقالات
function standings(articles) {
  const rule = rules().scoring;
  return [...groupBy(articles, a => a.user)].map(([user, own]) => {
    const perDay = [...groupBy(own, a => dayKey(a.time)).values()].map(list => list.length);
    return {
      user,
      count: own.length,
      points: rule ? sum(own, a => pointsOf(a.size, rule)) : 0,
      accepted: rule ? own.filter(a => a.size >= rule.min).length : own.length,
      size: sum(own, a => a.size),
      days: perDay.length,
      best: Math.max(...perDay)
    };
  }).sort((a, b) => b.points - a.points || b.count - a.count);
}

const inGroup = key => state.model.articles.filter(a => key === 'all' || state.model.groups[a.user] === key);
const scope = () => inGroup(state.group);

// النقر على أي عنصر يحمل data-user يفتح نافذة المشارك (userview.js)
const userButton = user => el('button', { type: 'button', class: 'linklike', 'data-user': user }, user);

// ---------- الترويسة والبطاقات ----------
// اسم المسابقة على شريطين كما في شعارها
function renderMasthead() {
  const { name, from, to } = state.model.setup;
  const words = name.split(' ');
  const half = Math.ceil(words.length / 2);
  $('title').replaceChildren(
    el('span', {}, words.slice(0, half).join(' ')), ' ',
    words.length > 1 ? el('span', {}, words.slice(half).join(' ')) : '');
  document.title = 'متابعة ' + name;
  $('period').textContent = `من ${fullDay(from)} إلى ${fullDay(to)}`;

  const total = daysBetween(from, to) + 1;
  const passed = Math.max(0, Math.min(total, daysBetween(from, today()) + 1));
  $('dayLabel').textContent = today() < from ? 'لم تبدأ بعد'
    : today() > to ? 'انتهت المسابقة' : `اليوم ${num(passed)} من ${num(total)}`;
  $('dayMeter').style.width = (passed / total * 100) + '%';
  $('updated').textContent = 'آخر تحديث: ' + new Intl.DateTimeFormat('ar-u-ca-gregory-nu-latn', {
    day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit'
  }).format(new Date(state.model.fetchedAt));
}

function renderStats(list) {
  const { model } = state;
  const rule = rules().scoring;
  const tile = (label, value, note) => {
    const strong = el('strong', {});
    if (state.animate) countUp(strong, value, num);
    else strong.textContent = num(value);
    return el('div', { class: 'stat tilt' }, el('span', {}, label), strong, el('span', {}, note || ''));
  };
  $('stats').replaceChildren(...[
    tile('المسجَّلون', model.participants, ''),
    tile('كتبوا مقالة على الأقل', new Set(list.map(a => a.user)).size, ''),
    tile('المقالات الجديدة', list.length,
      model.setup.mode === 'listed' ? `من ${num(model.listed)} في القوائم` : ''),
    rule ? tile('تبلغ الحد الأدنى', list.filter(a => a.size >= rule.min).length, `${num(rule.min)} بايت فأكثر`) : null,
    rule ? tile('النقاط التقديرية', sum(list, a => pointsOf(a.size, rule)), 'حسب الحجم وحده') : null,
    tile('في آخر يوم نشط', list.filter(a => dayKey(a.time) === lastActiveDay(list)).length,
      list.length ? shortDay(lastActiveDay(list)) : '')
  ].filter(Boolean));
}

const lastActiveDay = list => list.reduce((last, a) => dayKey(a.time) > last ? dayKey(a.time) : last, '');

// ---------- المتابعة اليومية ----------
function renderAlerts(list) {
  const rule = rules().scoring;
  const found = [];
  for (const [key, own] of groupBy(list, a => dayKey(a.time) + '\t' + a.user)) {
    if (!levelOf(own.length)) continue;
    const [day, user] = key.split('\t');
    found.push({ day, user, count: own.length, accepted: rule ? own.filter(a => a.size >= rule.min).length : null });
  }
  found.sort((a, b) => b.day.localeCompare(a.day) || b.count - a.count);

  const lowest = levelRanges()[0].above;
  $('alertTitle').textContent = `تجاوزوا ${num(lowest)} مقالة في يوم واحد` + (found.length ? ` (${num(found.length)})` : '');
  $('alertLegend').replaceChildren(levelLegend());
  $('alerts').replaceChildren(found.length ? table(
    ['اليوم', 'المشارك', 'مقالات اليوم', ...(rule ? ['منها مقبولة الحجم'] : [])],
    found.map(r => el('tr', {},
      el('td', { class: 'nowrap' }, shortDay(r.day)),
      el('td', {}, userButton(r.user)),
      el('td', {}, levelBadge(r.count)),
      rule ? el('td', {}, num(r.accepted)) : null)))
    : empty(`لم يتجاوز أحد ${num(lowest)} مقالة في يوم حتى الآن.`));
}

function renderDay(list) {
  const days = [...new Set(list.map(a => dayKey(a.time)))].sort().reverse();
  if (!days.includes(state.day)) state.day = days[0] || '';
  $('daySelect').replaceChildren(...days.map(d => el('option', { value: d }, shortDay(d))));
  $('daySelect').value = state.day;

  const rows = [...groupBy(list.filter(a => dayKey(a.time) === state.day), a => a.user)]
    .map(([user, own]) => [user, own.length]).sort((a, b) => b[1] - a[1]);
  const marks = levelRanges().map(level => level.above);
  const max = Math.max(marks[marks.length - 1] * 1.15, ...rows.map(r => r[1]));
  $('dayHint').textContent = rows.length
    ? `${num(sum(rows, r => r[1]))} مقالة من ${num(rows.length)} مشاركين. الخطوط السوداء عند ${marks.map(num).join(' و')}.`
    : '';
  $('dayBars').replaceChildren(...rows.slice(0, 25).map(([user, count]) => el('div', { class: 'dayrow' },
    el('span', { class: 'name' }, userButton(user)),
    el('span', { class: 'track-x' },
      el('i', { class: levelOf(count) ? 'level-' + levelOf(count).key : null, style: `width:${count / max * 100}%` }),
      ...marks.map(mark => el('b', { style: `inset-inline-start:${mark / max * 100}%` }))),
    el('span', { class: 'value' }, levelBadge(count)))),
    rows.length > 25 ? empty(`و${num(rows.length - 25)} آخرون أقل إنتاجًا في هذا اليوم.`) : '');
}

function renderTimeline(list) {
  const counts = groupBy(list, a => dayKey(a.time));
  const days = competitionDays().filter(d => d <= today());
  $('timelineHint').textContent = 'المقالات المنشأة في كل يوم';
  $('timeline').replaceChildren(columns(days.map(day => {
    const value = (counts.get(day) || []).length;
    return {
      label: dayText(day, { day: 'numeric' }), value,
      tip: `${dayText(day, { weekday: 'long', day: 'numeric', month: 'long' })}: ${num(value)} مقالة`
    };
  })));
}

// ---------- المتسابقون ----------
// الفئات المعروضة: [[المفتاح، الاسم]]، أو مجموعة واحدة بلا اسم
function shownGroups() {
  const all = state.model.groupNames;
  if (!all.length) return [['all', '']];
  return state.group === 'all' ? all : all.filter(([key]) => key === state.group);
}

function renderRacers() {
  const rule = rules().scoring;
  const prizes = rules().prizes || 0;
  const groups = shownGroups().map(([key, name]) => [name, standings(inGroup(key))]);

  $('podium').replaceChildren(...groups.map(([name, rows]) => rows.length ? podium(name, rows.slice(0, 3).map(r => ({
    name: r.user,
    count: rule ? r.points : r.count,
    note: rule ? `نقطة · ${num(r.count)} مقالة` : 'مقالة'
  }))) : '').filter(Boolean));

  $('boardHint').textContent = (rule
    ? `بالنقاط التقديرية: ${num(rule.base)} نقاط لكل مقالة من ${num(rule.min)} بايت، ثم ${num(rule.bonus)} لكل ${num(rule.step)} بايت إضافية. لا يشمل تقييم اللجنة.`
    : 'بعدد المقالات.') +
    (prizes ? ` الشريط الأصفر: أول ${num(prizes)} مركزًا، وهو عدد المراكز ذات الجوائز.` : '') +
    ' الضغط على اسم يعرض ما عمل عليه.';

  $('board').replaceChildren(...groups.map(([name, rows]) => el('div', {},
    name ? el('h3', {}, name) : '',
    table(['#', 'المشارك', ...(rule ? ['النقاط', 'مقبولة الحجم'] : []), 'المقالات', 'أيام النشاط', 'أعلى يوم'],
      rows.map((r, i) => el('tr', {
        class: [i < prizes ? 'prize' : '', i === prizes - 1 ? 'cut' : ''].join(' ').trim() || null
      },
        el('td', {}, num(i + 1)),
        el('td', {}, userButton(r.user)),
        rule ? el('td', {}, el('strong', {}, num(r.points))) : null,
        rule ? el('td', {}, num(r.accepted)) : null,
        el('td', {}, num(r.count)),
        el('td', {}, num(r.days)),
        el('td', {}, levelBadge(r.best))))))));
}

function renderHeatmap(list) {
  const days = competitionDays().filter(d => d <= today());
  const users = [...groupBy(list, a => a.user)].sort((a, b) => b[1].length - a[1].length).slice(0, 20);
  const lowest = levelRanges()[0].above;
  $('heatLegend').replaceChildren(levelLegend());
  $('heatmap').replaceChildren(el('table', { class: 'heat' },
    el('thead', {}, el('tr', {}, el('th', {}), ...days.map(d => el('th', {}, dayText(d, { day: 'numeric' }))))),
    el('tbody', {}, ...users.map(([user, own]) => {
      const counts = groupBy(own, a => dayKey(a.time));
      return el('tr', {}, el('th', {}, userButton(user)), ...days.map(day => {
        const n = (counts.get(day) || []).length;
        const level = levelOf(n);
        return el('td', {
          class: level ? 'level-' + level.key : null,
          style: n && !level ? `background:rgba(47,98,217,${0.18 + 0.62 * n / lowest})` : null,
          'data-tip': `${user} · ${shortDay(day)}: ${num(n)}`
        }, level ? num(n) : '');
      }));
    }))));
}

// ---------- المقالات ----------
function renderSizes(list) {
  const rule = rules().scoring;
  const step = rule ? rule.min : 2000;
  const counts = [0, 0, 0, 0, 0, 0];
  for (const a of list) counts[Math.min(5, Math.floor(a.size / step))]++;   // مرور واحد
  const k = i => i * step / 1000;
  $('sizeHint').textContent = 'بآلاف البايتات' + (rule ? `. العمود الأول دون الحد الأدنى (${num(rule.min)}).` : '.');
  $('sizes').replaceChildren(columns(counts.map((value, i) => {
    const label = i === 0 ? `<${k(1)}` : i === 5 ? `${k(5)}+` : `${k(i)}–${k(i + 1)}`;
    return { label: ltr(label), value, tip: `${iso(label)} ألف بايت: ${num(value)} مقالة` };
  })));
}

function renderTable() {
  const rule = rules().scoring;
  const order = {
    newest: (a, b) => b.time.localeCompare(a.time),
    oldest: (a, b) => a.time.localeCompare(b.time),
    largest: (a, b) => b.size - a.size,
    smallest: (a, b) => a.size - b.size
  }[state.sort];
  const query = state.search.trim();
  const found = scope()
    .filter(a => (state.user === 'all' || a.user === state.user) && a.title.includes(query))
    .sort(order);
  const pages = Math.max(1, Math.ceil(found.length / PER_PAGE));
  state.page = Math.min(state.page, pages);

  $('table').replaceChildren(found.length ? table(
    ['المقالة', 'المنشئ', 'التاريخ', 'الحجم (بايت)', ...(rule ? ['النقاط'] : [])],
    found.slice((state.page - 1) * PER_PAGE, state.page * PER_PAGE).map(a => el('tr', {},
      el('td', {}, wikiLink(a.title)),
      el('td', {}, userButton(a.user)),
      el('td', { class: 'nowrap' }, shortDay(dayKey(a.time))),
      el('td', {}, num(a.size)),
      rule ? el('td', {}, a.size < rule.min
        ? el('span', { class: 'badge low' }, 'دون الحد')
        : el('span', { class: 'badge ok' }, num(pointsOf(a.size, rule)))) : null)))
    : empty());

  pager($('pager'), state.page, pages, target => { state.page = target; renderTable(); },
    ` · ${num(found.length)} مقالة`);
}

function renderArticles(list) {
  $('userFilter').replaceChildren(
    el('option', { value: 'all' }, 'كل المشاركين'),
    ...standings(list).map(r => el('option', { value: r.user }, r.user)));
  $('userFilter').value = state.user;
  renderSizes(list.filter(a => state.user === 'all' || a.user === state.user));
  renderTable();
}

// ---------- خريطة العالم ----------
const located = a => typeof a.lat === 'number' && typeof a.lon === 'number';

function renderWorld(list) {
  const points = list.filter(located);
  $('globeNote').textContent = `${num(points.length)} مقالة لها إحداثيات من ${num(list.length)}. ` +
    'تُدار الكرة بالسحب، والضغط على نقطة يفتح مقالتها.';
  globe.setPoints(points);
}

// ---------- التبويبات ----------
// نرسم التبويب المفتوح فقط، فلا نبني ما لا يُرى
function renderTab() {
  const list = scope();
  for (const button of document.querySelectorAll('[data-tab]')) {
    button.setAttribute('aria-pressed', String(button.dataset.tab === state.tab));
  }
  for (const panel of document.querySelectorAll('.panel')) panel.hidden = panel.id !== 'tab-' + state.tab;

  if (state.tab === 'daily') { renderAlerts(list); renderDay(list); renderTimeline(list); }
  if (state.tab === 'racers') { renderRacers(); renderHeatmap(list); }
  if (state.tab === 'articles') renderArticles(list);
  if (state.tab === 'world') renderWorld(list);
}

function openTab(tab) {
  state.tab = tab;
  renderTab();
}

function renderGroups() {
  const names = state.model.groupNames;
  $('groupFilter').hidden = names.length < 2;
  $('groupFilter').replaceChildren(...[['all', 'الكل'], ...names].map(([value, label]) => {
    const b = el('button', { type: 'button', 'aria-pressed': String(state.group === value) }, label);
    b.addEventListener('click', () => { state.group = value; state.user = 'all'; state.page = 1; render(); });
    return b;
  }));
}

// ---------- قبل البداية ----------
function renderWaiting() {
  const left = daysBetween(today(), state.model.setup.from);
  $('countdown').textContent = left <= 0 ? 'تبدأ اليوم'
    : left === 1 ? 'تبدأ غدًا' : left === 2 ? 'تبدأ بعد يومين' : `تبدأ بعد ${num(left)} ${left <= 10 ? 'أيام' : 'يومًا'}`;
  $('registrants').replaceChildren(...state.model.names.map(name => el('li', {}, userButton(name))));
}

// ---------- الرسم الكامل ----------
function render() {
  const { model } = state;
  renderMasthead();
  $('app').hidden = false;

  const waiting = !model.started;
  const nothing = model.started && !model.articles.length;
  $('waiting').hidden = !waiting;
  $('emptyState').hidden = !nothing;
  $('content').hidden = waiting || nothing;
  if (waiting) return renderWaiting();
  if (nothing) {
    $('emptyState').textContent = `لا توجد مقالات تنطبق عليها قاعدة العدّ. المسجَّلون: ${num(model.participants)}. ` +
      'يمكن التأكد من التاريخين، أو اختيار «كل ما أنشأه المشاركون».';
    return;
  }

  $('content').classList.toggle('enter', state.animate);
  $('worldTab').hidden = model.articles.filter(located).length < 5;
  if ($('worldTab').hidden && state.tab === 'world') state.tab = 'daily';
  renderGroups();
  renderStats(scope());
  renderTab();

  const listed = model.setup.mode === 'listed';
  $('notes').replaceChildren(
    el('p', {}, `قاعدة العدّ: مقالة أنشأها أحد المسجَّلين خلال المدة (توقيت ${iso('UTC' + model.setup.tz)}) وليست تحويلة` +
      (listed ? '، وهي مسجَّلة في صفحات المسابقة.' : '.') + ' الأحجام هي الحالية.'),
    el('p', {}, 'لا يشمل: مهام التطوير، والمقالات المنقولة من الملعب، والمحذوفة.'),
    rules().note ? el('p', {}, rules().note) : '');
}

// ---------- التشغيل ----------
function start() {
  setupTooltip();
  setupUserView(() => {
    const { setup, started, fetchedAt } = state.model;
    return { ...setup, started, fetchedAt };
  });
  setupTilt();
  globe = createGlobe($('globe'));

  $('picker').addEventListener('submit', submitPicker);
  $('compName').addEventListener('input', suggestWhileTyping);
  $('compName').addEventListener('focus', e => e.target.select());
  $('refresh').addEventListener('click', () => load(state.setup, true));
  $('fullscreen').addEventListener('click', () => {
    const done = document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen();
    done.catch(() => setStatus('ملء الشاشة غير متاح هنا.', true));
  });
  for (const button of document.querySelectorAll('[data-tab]')) {
    button.addEventListener('click', () => openTab(button.dataset.tab));
  }
  $('daySelect').addEventListener('change', e => { state.day = e.target.value; renderDay(scope()); });
  $('userFilter').addEventListener('change', e => { state.user = e.target.value; state.page = 1; renderArticles(scope()); });
  $('search').addEventListener('input', e => { state.search = e.target.value; state.page = 1; renderTable(); });
  $('sort').addEventListener('change', e => { state.sort = e.target.value; state.page = 1; renderTable(); });
  for (const button of document.querySelectorAll('[data-look]')) {
    button.addEventListener('click', () => globe.lookAt(...button.dataset.look.split(',').map(Number)));
  }
  $('spin').addEventListener('click', () => globe.toggleSpin());

  const url = new URLSearchParams(location.search);
  const setup = url.get('page')
    ? Object.fromEntries(['page', 'from', 'to', 'tz', 'mode'].map(k => [k, url.get(k) || '']))
    : readStore('last') || { page: CONFIG.defaultPage, from: '', to: '', tz: '', mode: '' };
  fillPicker(setup);
  load(setup);
  setInterval(autoRefresh, 60000);
  document.addEventListener('visibilitychange', autoRefresh);
}

start();
