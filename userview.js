// نافذة المشارك: مقالاته خلال المسابقة وتعديلاته عليها وحجمها، ووقت عمله التقديري
const userView = { token: 0, rows: [], page: 1, cache: new Map(), totals: new Map() };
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
    tile('حجم تعديلاته', ltr('+' + num(sum(rows, r => r.added))),
      el('span', {}, 'بايت، وحذف ', ltr(num(sum(rows, r => r.removed))))),
    tile('ساعات العمل', duration(work.minutes), `تقديرية، الجلسات: ${num(work.sessions)}`),
    tile('متوسط إنشاء المقالة', created.length ? duration(sum(created, r => r.minutes) / created.length) : '—',
      'تقديري، لما أنشأه'));
  $('userBody').hidden = !work.allEdits;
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

  $('userTable').replaceChildren(table(
    ['المقالة', 'نوع العمل', 'الحجم الحالي (بايت)', 'تعديلاته', 'كل تعديلات المقالة', 'أضاف (بايت)', 'حذف (بايت)', 'وقته (تقديري)'],
    shown.map(r => el('tr', {},
      el('td', {}, wikiLink(r.title)),
      el('td', {}, el('span', { class: r.created ? 'badge ok' : 'badge low' }, r.created ? 'أنشأها' : 'عدّلها')),
      el('td', {}, num(r.size)),
      el('td', {}, num(r.edits)),
      cells.get(r.title),
      el('td', {}, num(r.added)),
      el('td', {}, num(r.removed)),
      el('td', {}, duration(r.minutes))))));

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
