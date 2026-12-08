// التخزين المؤقت وتحميل البيانات واختيار المسابقة
const CACHE = 'dashboard3:';
const STALE_AFTER = 3 * 3600000;       // أثناء المسابقة: نسخة أقدم من 3 ساعات يُعاد جلبها
let loadId = 0;

// ---------- التخزين ----------
function readStore(key) {
  try { return JSON.parse(localStorage.getItem(CACHE + key)); } catch (e) { return null; }
}
function writeStore(key, value) {
  try {
    localStorage.setItem(CACHE + key, JSON.stringify(value));
  } catch (e) {                         // امتلأت المساحة: نفرغ نسخنا القديمة
    try {
      Object.keys(localStorage).filter(k => k.startsWith('dashboard')).forEach(k => localStorage.removeItem(k));
      localStorage.setItem(CACHE + key, JSON.stringify(value));
    } catch (e2) { /* التخزين غير متاح */ }
  }
}
const setupKey = s => [s.page, s.from, s.to, s.tz, s.mode].join('|');

// نسخة «لم تبدأ» أو نسخة قديمة لمسابقة جارية لا يُعتمد عليها
function usable(saved) {
  if (!saved || !saved.started) return false;
  const ended = Date.parse(`${saved.setup.to}T23:59:59${saved.setup.tz}`);
  return Date.parse(saved.fetchedAt) > ended || Date.now() - Date.parse(saved.fetchedAt) < STALE_AFTER;
}

// ---------- التحميل ----------
function setStatus(text, isError) {
  $('status').textContent = text;
  $('status').classList.toggle('error', Boolean(isError));
}

function fillPicker(setup) {
  $('compName').value = setup.page;
  $('compFrom').value = setup.from;
  $('compTo').value = setup.to;
  $('compTz').value = setup.tz;
  $('compMode').value = setup.mode;
}

function show(model, setup) {
  state.model = model;
  Object.assign(state, { group: 'all', user: 'all', search: '', day: '', page: 1 });
  $('search').value = '';
  fillPicker(model.setup);
  writeStore('last', setup);
  try {
    const query = new URLSearchParams(Object.entries(setup).filter(([, v]) => v));
    history.replaceState(null, '', '?' + query);
  } catch (e) { /* لا يضر */ }
  state.animate = true;
  render();
  state.animate = false;
}

async function load(setup, force) {
  const id = ++loadId;
  const status = (text, isError) => { if (id === loadId) setStatus(text, isError); };
  state.setup = setup;

  const saved = !force && readStore(setupKey(setup));
  if (usable(saved)) {
    setStatus('');
    $('app').classList.remove('loading');
    $('refresh').disabled = false;
    return show(saved, setup);
  }

  status('جلب البيانات…');
  $('app').classList.add('loading');   // نُبقي العرض السابق باهتًا أثناء الجلب
  $('refresh').disabled = true;
  try {
    const model = await loadModel(setup, status);
    if (id !== loadId) return;          // طُلبت مسابقة أخرى في الأثناء
    writeStore(setupKey(setup), model);
    status('');
    show(model, setup);
  } catch (error) {
    status('تعذّر العرض: ' + error.message, true);
  } finally {
    if (id === loadId) {
      $('app').classList.remove('loading');
      $('refresh').disabled = false;
    }
  }
}

// ---------- التحديث الدوري ----------
// نبحث عن مسجَّلين جدد، ولا نعيد جلب المقالات إلا إن تغيّرت القائمة أو بدأت المسابقة أو قدمت البيانات
let checkedAt = Date.now();
let checking = false;
async function autoRefresh() {
  const { model, setup } = state;
  if (document.hidden || checking || !model || $('app').classList.contains('loading')) return;
  if (Date.now() - checkedAt < CONFIG.refreshMinutes * 60000) return;
  const { from, to, tz } = model.setup;
  if (Date.now() > Date.parse(`${to}T23:59:59${tz}`) && usable(model)) return;   // انتهت وبياناتها كاملة

  checking = true;
  const id = loadId;
  try {
    const names = (await discover(setup.page, () => {})).participants;
    const known = new Set(model.names);
    const changed = names.length !== known.size || names.some(name => !known.has(name));
    const began = !model.started && Date.now() >= Date.parse(`${from}T00:00:00${tz}`);
    const old = model.started && Date.now() - Date.parse(model.fetchedAt) >= STALE_AFTER;
    if (changed || began || old) {
      const fresh = await loadModel(setup, () => {});
      if (id !== loadId) return;               // اختيرت مسابقة أخرى في الأثناء
      writeStore(setupKey(setup), fresh);
      state.model = fresh;
      render();                                // يحتفظ بالتبويب والبحث والفرز
    }
    checkedAt = Date.now();
  } catch (error) {
    checkedAt = Date.now();                    // نعيد المحاولة في الدورة التالية
  } finally {
    checking = false;
  }
}

// ---------- اختيار المسابقة ----------
function resetPickerOptions() {
  for (const id of ['compFrom', 'compTo', 'compTz', 'compMode']) $(id).value = '';
}

function showSuggestions(titles) {
  $('suggestions').hidden = !titles.length;
  $('suggestions').replaceChildren(...titles.map(title => {
    const b = el('button', { type: 'button' }, title);
    b.addEventListener('click', () => {
      resetPickerOptions();
      $('compName').value = title;
      $('suggestions').hidden = true;
      $('picker').requestSubmit();
    });
    return b;
  }));
}

async function submitPicker(event) {
  event.preventDefault();
  clearTimeout(suggestTimer);
  let page = normalizeTitle($('compName').value);
  if (!page) return;
  $('suggestions').hidden = true;

  if (!/^(ويكيبيديا|فعالية|مستخدم|مستخدمة):/.test(page)) {      // اسم فقط: نبحث عنه
    setStatus('البحث عن المسابقة…');
    let found;
    try { found = await searchCompetitions(page); }
    catch (error) { return setStatus(error.message, true); }
    if (!found.length) return setStatus('لم أجد مسابقة بهذا الاسم. يمكن لصق رابط صفحتها.', true);
    // تطابق تام مع اسم واحد يغني عن السؤال
    const exact = found.filter(t => t.split('/').pop().replace(/^ويكيبيديا:/, '') === page);
    if (found.length > 1 && exact.length !== 1) {
      showSuggestions(found);
      return setStatus('وجدت أكثر من صفحة، فاختر المطلوبة من القائمة.');
    }
    page = exact[0] || found[0];
  }
  $('chooser').open = false;
  load({ page, from: $('compFrom').value, to: $('compTo').value, tz: $('compTz').value, mode: $('compMode').value });
}

let suggestTimer;
function suggestWhileTyping() {
  resetPickerOptions();             // اسم جديد: نترك التاريخ يُكتشف من جديد
  if ($('status').classList.contains('error')) setStatus('');
  clearTimeout(suggestTimer);
  suggestTimer = setTimeout(async () => {
    const typed = $('compName').value;
    const query = normalizeTitle(typed);
    if (query.length < 3 || query.includes(':')) return showSuggestions([]);
    try {
      const found = await searchCompetitions(query);
      if ($('compName').value === typed) showSuggestions(found);
    } catch (e) { /* الاقتراحات اختيارية */ }
  }, 600);
}
