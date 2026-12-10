// نافذة المشارك: مقالاته خلال المسابقة وتعديلاته عليها وحجمها، ووقت عمله التقديري
const userView = { token: 0, rows: [], page: 1, cache: new Map(), totals: new Map(), signs: new Map() };
const USER_PAGE = 20;

const duration = minutes => {
  const all = Math.round(minutes);
  return all < 60 ? `${num(all)} د` : `${num(Math.floor(all / 60))} س ${num(all % 60)} د`;
};

async function openUser(name) {
  const token = ++userView.token;          // نتجاهل نتائج طلب سابق إن فُتح مشارك آخر
  const { page, from, to, tz, started, fetchedAt } = userView.period();

  $('userName').textContent = name;
  $('userLinks').replaceChildren(wikiLink('مستخدم:' + name, 'صفحة المستخدم'), ' · ', wikiLink('خاص:مساهمات/' + name, 'كل مساهماته'));
  $('userBody').hidden = true;
  $('userStatus').textContent = started ? 'جلب تعديلاته…' : 'لم تبدأ المسابقة بعد، فلا مقالات محسوبة.';
  if (!$('userDialog').open) $('userDialog').showModal();
  if (!started) return;

  const key = [page, fetchedAt, name].join('|');
  try {
    if (!userView.cache.has(key)) {
      const work = await getUserWork(name, `${from}T00:00:00${tz}`, `${to}T23:59:59${tz}`,
        text => { if (token === userView.token) $('userStatus').textContent = text; });
      userView.cache.set(key, work);
    }
  } catch (error) {
    if (token === userView.token) $('userStatus').textContent = 'تعذّر الجلب: ' + error.message;
    return;
  }
  if (token !== userView.token) return;

  const work = userView.cache.get(key);
  $('userAI').replaceChildren();
  userView.rows = work.rows;
  userView.page = 1;
  const rows = work.rows;
  const created = rows.filter(r => r.created);
  const tile = (label, value, note) => el('div', { class: 'stat' },
    el('span', {}, label), el('strong', {}, value), el('span', {}, note));
  $('userStatus').textContent = rows.length ? '' : 'لم يعدّل أي مقالة خلال مدة المسابقة.';
  $('userSummary').replaceChildren(
    tile('المقالات', num(rows.length), `أنشأ ${num(created.length)} وعدّل ${num(rows.length - created.length)}`),
    tile('تعديلاته على المقالات', num(sum(rows, r => r.edits)), `${num(work.allEdits)} في كل الصفحات`),
    tile('متوسط التعديل للمقالة', rows.length ? ltr((sum(rows, r => r.edits) / rows.length).toFixed(1)) : '—',
      rows.length ? `تعديل، و${num(Math.round(sum(rows, r => r.added) / rows.length))} بايت مضافة` : ''),
    tile('حجم تعديلاته', ltr('+' + num(sum(rows, r => r.added))),
      el('span', {}, 'بايت، وحذف ', ltr(num(sum(rows, r => r.removed))))),
    tile('ساعات العمل', duration(work.minutes), `تقديرية، الجلسات: ${num(work.sessions)}`),
    tile('متوسط إنشاء المقالة', created.length ? duration(sum(created, r => r.minutes) / created.length) : '—',
      'تقديري، لما أنشأه'));
  $('userBody').hidden = !work.allEdits;
  showUserAI(created, token);
  renderUserTable();
}

async function renderUserTable() {
  const token = userView.token;
  const page = userView.page;
  const sort = $('userSort').value;
  const rows = [...userView.rows].sort(sort === 'last'
    ? (a, b) => b.last.localeCompare(a.last)
    : (a, b) => b[sort] - a[sort]);
  const pages = Math.max(1, Math.ceil(rows.length / USER_PAGE));
  const shown = rows.slice((page - 1) * USER_PAGE, page * USER_PAGE);
  const cells = new Map(shown.map(r => [r.title, el('td', {}, userView.totals.get(r.title) || '…')]));
  const signCells = new Map(shown.map(r => [r.title, el('td', {}, r.created ? '…' : '—')]));
  showSigns(shown.filter(r => r.created), signCells, token);

  $('userTable').replaceChildren(table(
    ['المقالة', 'نوع العمل', 'الحجم الحالي (بايت)', 'تعديلاته', 'كل تعديلات المقالة', 'أضاف (بايت)', 'حذف (بايت)', 'وقته (تقديري)', 'احتمال الإنشاء الآلي'],
    shown.map(r => el('tr', {},
      el('td', {}, wikiLink(r.title)),
      el('td', {}, el('span', { class: r.created ? 'badge ok' : 'badge low' }, r.created ? 'أنشأها' : 'عدّلها')),
      el('td', {}, num(r.size)),
      el('td', {}, num(r.edits)),
      cells.get(r.title),
      el('td', {}, num(r.added)),
      el('td', {}, num(r.removed)),
      el('td', {}, duration(r.minutes)),
      signCells.get(r.title)))));

  pager($('userPager'), page, pages, target => { userView.page = target; renderUserTable(); });

  // مجموع التعديلات يُطلب للصفوف الظاهرة فقط، واحدًا بعد آخر
  for (const r of shown) {
    if (userView.totals.has(r.title)) continue;
    const stale = () => token !== userView.token || page !== userView.page || !$('userDialog').open;
    if (stale()) return;
    try {
      userView.totals.set(r.title, await getEditCount(r.title, () => {}));
    } catch (e) {
      cells.get(r.title).textContent = '—';
      continue;
    }
    cells.get(r.title).textContent = userView.totals.get(r.title);
  }
}

// قرائن الإنشاء الآلي لمقالات لم تُفحص بعد، خمسين في الطلب
async function loadSigns(rows) {
  const missing = rows.filter(r => !userView.signs.has(r.title));
  for (let i = 0; i < missing.length; i += 50) {
    const batch = missing.slice(i, i + 50);
    const texts = await getPages(batch.map(r => r.title), () => {});
    for (const r of batch) {
      if (r.title in texts) userView.signs.set(r.title, aiSigns(texts[r.title], r));
    }
  }
}

// احتمالية الذكاء الاصطناعي للمستخدم: حكم على كل ما أنشأه، ومعه الأدلة
async function showUserAI(created, token) {
  const box = $('userAI');
  box.replaceChildren(el('p', { class: 'hint' }, created.length ? 'فحص قرائن الذكاء الاصطناعي…' : ''));
  if (!created.length) return;
  try {
    await loadSigns(created);
  } catch (error) {
    if (token === userView.token) box.replaceChildren(el('p', { class: 'hint' }, 'تعذّر الفحص: ' + error.message));
    return;
  }
  if (token !== userView.token) return;

  const checked = created.map(r => ({ title: r.title, ...userView.signs.get(r.title) })).filter(r => r.level);
  const high = checked.filter(r => r.level === 'مرتفع');
  const medium = checked.filter(r => r.level === 'متوسط');
  const flagged = [...high, ...medium];
  const item = r => el('li', {}, wikiLink(r.title), ' — ', el('strong', {}, r.level),
    ...r.evidence.map(e => el('div', { class: 'why' }, e.label + ': ',
      e.quote ? el('bdi', { class: 'quote' }, e.quote) : e.detail)));

  box.replaceChildren(
    el('h3', {}, 'احتمالية الذكاء الاصطناعي: ',
      !checked.length ? 'غير معروفة' : high.length ? 'مرتفعة' : medium.length ? 'متوسطة' : 'منخفضة'),
    el('p', {}, `فُحصت ${num(checked.length)} مقالة: ${num(high.length)} فيها أثر صريح، و${num(medium.length)} سريعة الحفظ بلا أثر، ` +
      `و${num(checked.length - flagged.length)} بلا قرينة.`),
    flagged.length
      ? el('details', { open: high.length ? '' : null }, el('summary', {}, `الأدلة (${num(flagged.length)} مقالة)`),
        el('ul', { class: 'evidence' }, ...flagged.map(item)))
      : '',
    el('p', { class: 'hint' }, 'قرائن لا إثبات: السرعة قد تعني ترجمة أو كتابة خارج الموقع، وغياب الأثر لا ينفي الاستعانة بالذكاء. الحكم بقراءة المقالة.'));
}

// مؤشرات الإنشاء الآلي للمقالات الظاهرة في الجدول
async function showSigns(rows, cells, token) {
  try {
    await loadSigns(rows);
  } catch (error) {
    // تبقى الخلايا بلا حكم
  }
  if (token !== userView.token) return;
  for (const r of rows) {
    const signs = userView.signs.get(r.title);
    cells.get(r.title).replaceChildren(...(signs
      ? [el('strong', {}, signs.level), el('small', { class: 'why' }, signs.reasons.join('، '))]
      : ['—']));
  }
}

// period: دالة تعيد مدة المسابقة { page, from, to, tz, started, fetchedAt }
function setupUserView(period) {
  userView.period = period;
  document.addEventListener('click', event => {
    const target = event.target.closest('[data-user]');
    if (target) openUser(target.dataset.user);
  });
  $('userClose').addEventListener('click', () => $('userDialog').close());
  // النقر على الخلفية المعتمة يغلق النافذة
  $('userDialog').addEventListener('click', event => { if (event.target === $('userDialog')) $('userDialog').close(); });
  $('userSort').addEventListener('change', () => { userView.page = 1; renderUserTable(); });
}
