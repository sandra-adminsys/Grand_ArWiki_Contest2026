// نافذة المشارك: المقالات التي عمل عليها خلال المسابقة وحجمها وعدد تعديلاتها
const userView = { token: 0, rows: [], page: 1, cache: new Map(), totals: new Map() };
const USER_PAGE = 20;

async function openUser(name) {
  const token = ++userView.token;          // نتجاهل نتائج طلب سابق إن فُتح مشارك آخر
  const { setup, started, fetchedAt } = state.model;
  const link = (title, label) => el('a', {
    href: CONFIG.wiki + encodeURIComponent(title.replace(/ /g, '_')), target: '_blank', rel: 'noopener'
  }, label);

  $('userName').textContent = name;
  $('userLinks').replaceChildren(link('مستخدم:' + name, 'صفحة المستخدم'), ' · ', link('خاص:مساهمات/' + name, 'كل مساهماته'));
  $('userBody').hidden = true;
  $('userStatus').textContent = started ? 'جلب تعديلاته…' : 'لم تبدأ المسابقة بعد، فلا مقالات محسوبة.';
  if (!$('userDialog').open) $('userDialog').showModal();
  if (!started) return;

  const key = [setup.page, fetchedAt, name].join('|');
  try {
    if (!userView.cache.has(key)) {
      const rows = await getUserWork(name, `${setup.from}T00:00:00${setup.tz}`, `${setup.to}T23:59:59${setup.tz}`,
        text => { if (token === userView.token) $('userStatus').textContent = text; });
      userView.cache.set(key, rows);
    }
  } catch (error) {
    if (token === userView.token) $('userStatus').textContent = 'تعذّر الجلب: ' + error.message;
    return;
  }
  if (token !== userView.token) return;

  userView.rows = userView.cache.get(key);
  userView.page = 1;
  const rows = userView.rows;
  const created = rows.filter(r => r.created).length;
  $('userStatus').textContent = rows.length ? '' : 'لم يعدّل أي مقالة خلال مدة المسابقة.';
  $('userSummary').textContent = `عمل على ${num(rows.length)} مقالة: أنشأ ${num(created)} وعدّل ${num(rows.length - created)} موجودة. ` +
    `مجموع تعديلاته ${num(sum(rows, r => r.edits))}.`;
  $('userBody').hidden = !rows.length;
  if (rows.length) renderUserTable();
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
    ['المقالة', 'نوع العمل', 'الحجم الحالي (بايت)', 'تعديلاته', 'كل تعديلات المقالة', 'صافي ما أضافه (بايت)'],
    shown.map(r => el('tr', {},
      el('td', {}, wikiLink(r.title)),
      el('td', {}, el('span', { class: r.created ? 'badge ok' : 'badge low' }, r.created ? 'أنشأها' : 'عدّلها')),
      el('td', {}, num(r.size)),
      el('td', {}, num(r.edits)),
      cells.get(r.title),
      el('td', {}, ltr((r.added > 0 ? '+' : '') + num(r.added)))))));

  const button = (label, target, disabled) => {
    const b = el('button', { type: 'button', disabled: disabled ? '' : null }, label);
    b.addEventListener('click', () => { userView.page = target; renderUserTable(); });
    return b;
  };
  $('userPager').replaceChildren(
    button('السابق', page - 1, page === 1),
    el('span', {}, `صفحة ${num(page)} من ${num(pages)}`),
    button('التالي', page + 1, page === pages));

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

function setupUserView() {
  document.addEventListener('click', event => {
    const target = event.target.closest('[data-user]');
    if (target) openUser(target.dataset.user);
  });
  $('userClose').addEventListener('click', () => $('userDialog').close());
  // النقر على الخلفية المعتمة يغلق النافذة
  $('userDialog').addEventListener('click', event => { if (event.target === $('userDialog')) $('userDialog').close(); });
  $('userSort').addEventListener('change', () => { userView.page = 1; renderUserTable(); });
}
