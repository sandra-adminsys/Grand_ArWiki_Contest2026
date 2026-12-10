// طبقة البيانات

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const GROUP_ORDER = ['الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'other'];

// ---------- طلب واحد من واجهة ويكيبيديا، مع إعادة المحاولة ----------
async function api(params, onStatus) {
  const body = new URLSearchParams({ format: 'json', formatversion: '2', ...params });

  for (let attempt = 1; attempt <= 6; attempt++) {
    let response = null;
    try {
      // نستعمل POST لأن خمسين عنوانًا عربيًا أطول من أن توضع في الرابط
      response = await fetch(CONFIG.api + '?origin=*', { method: 'POST', body });
    } catch (networkError) {
      // انقطاع مؤقت: نعيد المحاولة
    }

    if (response && response.ok) {
      const data = await response.json();
      if (data.error) throw new Error(data.error.info);
      return data;
    }
    if (response && response.status !== 429 && response.status < 500) {
      throw new Error('رد غير متوقع: ' + response.status);
    }
    if (attempt === 6) break;

    // 429 تعني «طلبات كثيرة»: ننتظر ثم نعيد
    const asked = Number(response && response.headers.get('Retry-After'));
    const seconds = asked || Math.min(5 * 2 ** (attempt - 1), 40);
    onStatus(`ويكيبيديا طلبت التمهّل، نعيد المحاولة بعد ${seconds} ثانية…`);
    await sleep(seconds * 1000);
  }
  throw new Error('تعذّر الاتصال بويكيبيديا، ويمكن المحاولة بعد دقيقة.');
}

// ---------- نصوص مجموعة صفحات ----------
async function getPages(titles, onStatus) {
  const texts = {};
  let next = {};
  do {
    const data = await api({
      action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main',
      titles: titles.join('|'), ...next
    }, onStatus);
    for (const page of data.query.pages) {
      const revision = page.revisions && page.revisions[0];
      if (revision) texts[page.title] = revision.slots.main.content;
    }
    next = data.continue;
  } while (next);
  return texts;
}

// ---------- أدوات التحليل ----------
// اليوم بحسب توقيت المسابقة. نحفظ الناتج لأن الدالة تُستدعى عشرات آلاف المرات في كل رسم
const dayMemo = new Map();
function dayOf(time, tz) {
  const key = time + tz;
  let day = dayMemo.get(key);
  if (!day) {
    const offset = (tz[0] === '-' ? -1 : 1) * (Number(tz.slice(1, 3)) * 60 + Number(tz.slice(4))) * 60000;
    day = new Date(Date.parse(time) + offset).toISOString().slice(0, 10);
    dayMemo.set(key, day);
  }
  return day;
}

function field(row, name) {
  const match = row.match(new RegExp('\\|\\s*' + name + '\\s*=([^|}\\n]*)'));
  return match ? match[1].trim() : '';
}

function cleanUser(name) {
  name = (name || '').replace(/[‎‏‪-‮⁦-⁩]/g, '')
    .replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  if (!name || /^[؟?]+$/.test(name) || /^(مثال|اسم المستخدم)$/.test(name) || /[{}\[\]<>]/.test(name)) return null;
  return name.charAt(0).toUpperCase() + name.slice(1);
}

// مستوى العدد اليومي، أو undefined لمن لم يتجاوز أدنى حد
const levelOf = count => CONFIG.levels.find(level => count > level.above);
// نص المدى لكل مستوى، من الأدنى إلى الأعلى: «16–25» ثم «26–40» ثم «41 فأكثر»
const levelRanges = () => [...CONFIG.levels].reverse().map((level, i, list) => ({
  ...level,
  range: list[i + 1] ? `${level.above + 1}–${list[i + 1].above}` : `${level.above + 1} فأكثر`
}));

// نقاط المقالة حسب حجمها وقاعدة المسابقة
function pointsOf(size, rule) {
  if (size < rule.min) return 0;
  return rule.base + Math.min(rule.cap, Math.floor((size - rule.min) / rule.step) * rule.bonus);
}

// ---------- الصفحات التي أنشأها المشاركون خلال المسابقة ----------
async function getCreations(users, start, end, onStatus) {
  const utc = text => new Date(text).toISOString().replace(/\.\d+Z$/, 'Z');
  const all = [];

  for (let i = 0; i < users.length; i += 50) {
    let next = {};
    do {
      onStatus(`البحث عمّا أنشأه المشاركون: ${all.length} صفحة حتى الآن`);
      const data = await api({
        action: 'query', list: 'usercontribs',
        ucuser: users.slice(i, i + 50).join('|'),
        ucshow: 'new', ucnamespace: '0', ucdir: 'newer',
        ucstart: utc(start), ucend: utc(end),
        ucprop: 'title|timestamp|size|tags', uclimit: '500',
        ...next
      }, onStatus);
      all.push(...data.query.usercontribs);
      next = data.continue;           // هل بقيت نتائج؟
    } while (next);
  }
  return all;
}

// ---------- تقدير وقت العمل من أوقات التعديلات (مرتبة من الأقدم) ----------
// ويكيبيديا لا تسجّل وقت العمل: نقسم التعديلات إلى جلسات، وننسب كل فاصل إلى الصفحة التي حُفظت في آخره
function workTime(contribs) {
  const pages = new Map();
  let total = 0;
  let sessions = 0;
  let previous = -Infinity;
  for (const c of contribs) {
    const time = Date.parse(c.timestamp);
    let minutes = (time - previous) / 60000;
    if (minutes > CONFIG.sessionGap) {
      minutes = CONFIG.sessionLead;
      sessions++;
    }
    previous = time;
    total += minutes;
    pages.set(c.title, (pages.get(c.title) || 0) + minutes);
  }
  return { total, sessions, pages };
}

// ---------- مؤشرات الإنشاء الآلي ----------
// قرائن لا إثبات: آثار تتركها أدوات الذكاء الاصطناعي في النص، وسرعة أول حفظ
const AI_TRACES = [
  [/utm_source=(chatgpt|openai|copilot)|chatgpt\.com/i, 'روابط من أداة ذكاء اصطناعي'],
  [/oaicite|contentReference|turn\d+(search|view|news)\d+/i, 'بقايا استشهادات روبوت محادثة'],
  [/\*\*[^*\n]{2,80}\*\*|^#{2,4} \S/m, 'تنسيق Markdown لا ويكي'],
  [/as an ai language model|بصفتي نموذج|كنموذج لغوي|بالتأكيد[!،]? إليك/i, 'عبارات روبوت محادثة']
];

function aiSigns(text, item) {
  const evidence = [];
  for (const [pattern, label] of AI_TRACES) {
    const hit = text.match(pattern);
    if (!hit) continue;
    const quote = text.slice(Math.max(0, hit.index - 40), hit.index + hit[0].length + 40).replace(/\s+/g, ' ').trim();
    evidence.push({ label, quote });
  }
  const traced = evidence.length > 0;
  const fast = item.gap > 0 && item.firstSize / item.gap > CONFIG.pasteRate;
  if (fast) {
    evidence.push({ label: 'نص طويل حُفظ بعد وقت قصير',
      detail: `أول حفظ ${item.firstSize.toLocaleString('en')} بايت، بعد ${Math.round(item.gap * 10) / 10} دقيقة من حفظه السابق` });
  }
  return { level: traced ? 'مرتفع' : fast ? 'متوسط' : 'منخفض', evidence, reasons: evidence.map(e => e.label) };
}

// ---------- ما عمل عليه مشارك واحد خلال المدة: كل مقالة عدّلها، لا ما أنشأه فقط ----------
// الوقت يُحسب من كل تعديلاته في كل النطاقات، والجدول من المقالات وحدها
async function getUserWork(user, start, end, onStatus) {
  const utc = text => new Date(text).toISOString().replace(/\.\d+Z$/, 'Z');
  const work = new Map();
  const all = [];
  let next = {};
  do {
    const data = await api({
      action: 'query', list: 'usercontribs', ucuser: user, ucdir: 'newer',
      ucstart: utc(start), ucend: utc(end), ucprop: 'title|timestamp|sizediff|flags|tags', uclimit: '500',
      ...next
    }, onStatus);
    for (const c of data.query.usercontribs) {
      all.push(c);
      if (c.ns !== 0) continue;
      const item = work.get(c.title) || { title: c.title, edits: 0, added: 0, removed: 0, created: false, last: '' };
      item.edits++;
      if (c.sizediff > 0) item.added += c.sizediff;
      else item.removed -= c.sizediff || 0;
      item.last = c.timestamp;
      if (c.new && !(c.tags || []).includes('mw-new-redirect')) item.created = true;
      work.set(c.title, item);
    }
    onStatus(`جلب تعديلاته: ${work.size} مقالة حتى الآن`);
    next = data.continue;
  } while (next);

  // الحجم الحالي، مع استبعاد التحويلات والمحذوف
  const titles = [...work.keys()];
  for (let i = 0; i < titles.length; i += 50) {
    onStatus(`جلب الأحجام: ${Math.min(i + 50, titles.length)} من ${titles.length}`);
    const data = await api({ action: 'query', prop: 'info', titles: titles.slice(i, i + 50).join('|') }, onStatus);
    for (const page of data.query.pages) {
      if (page.missing || page.redirect) work.delete(page.title);
      else if (work.has(page.title)) work.get(page.title).size = page.length;
    }
  }
  const time = workTime(all);
  for (const item of work.values()) item.minutes = time.pages.get(item.title);
  // أول حفظ لكل مقالة أنشأها: حجمه، والدقائق منذ حفظه السابق (إن كان في الجلسة نفسها)
  all.forEach((c, i) => {
    const item = c.new && work.get(c.title);
    if (!item || !i) return;
    const gap = (Date.parse(c.timestamp) - Date.parse(all[i - 1].timestamp)) / 60000;
    item.firstSize = c.sizediff;
    if (gap <= CONFIG.sessionGap) item.gap = Math.max(gap, 0.5);
  });
  return { rows: [...work.values()], minutes: time.total, sessions: time.sessions, allEdits: all.length };
}

// عدد كل تعديلات مقالة من جميع المحررين (طلب لكل مقالة، فلا نطلبه إلا لما يُعرض)
async function getEditCount(title, onStatus) {
  let count = 0;
  let next = {};
  for (let round = 0; round < 10; round++) {
    const data = await api({ action: 'query', prop: 'revisions', titles: title, rvprop: 'ids', rvlimit: 'max', ...next }, onStatus);
    count += (data.query.pages[0].revisions || []).length;
    next = data.continue;
    if (!next) return String(count);
  }
  return count + '+';
}

// ---------- الحجم الحالي والإحداثيات، مع تتبّع التحويلات ----------
// known: أحجام معروفة (العنوان ← الحجم) فلا نطلبها من جديد، ويستعملها التقرير الدوري
async function getInfo(titles, onStatus, known = new Map()) {
  const normalized = new Map();
  const redirects = new Map();
  const pages = new Map();

  const pending = [];
  for (const title of titles) {
    if (known.has(title)) pages.set(title, { title, length: known.get(title) });
    else pending.push(title);
  }

  for (let i = 0; i < pending.length; i += 50) {   // الحد 50 عنوانًا في الطلب
    onStatus(`جلب بيانات المقالات: ${Math.min(i + 50, pending.length)} من ${pending.length}`);
    const data = await api({
      action: 'query', prop: 'info|coordinates', colimit: 'max', redirects: '1',
      titles: pending.slice(i, i + 50).join('|')
    }, onStatus);

    for (const n of data.query.normalized || []) normalized.set(n.from, n.to);
    for (const r of data.query.redirects || []) redirects.set(r.from, r.to);
    for (const p of data.query.pages || []) pages.set(p.title, p);
    await sleep(100);                 // نرفق بخوادم ويكيبيديا
  }

  const resolve = title => {
    const t = normalized.get(title) || title;
    return redirects.get(t) || t;
  };
  return { pages, redirects, resolve };
}

// ---------- جمع كل شيء في نموذج واحد ----------
// setup = { page, from, to, tz, mode } وما تُرك فارغًا نكتشفه من الصفحة
async function loadModel(setup, onStatus, known) {
  const found = await discover(setup.page, onStatus);
  const from = setup.from || (found.dates && found.dates.from);
  const to = setup.to || (found.dates && found.dates.to);
  const tz = setup.tz || found.tz;

  if (!from || !to) throw new Error('لم أجد تاريخي البداية والنهاية في صفحة المسابقة. حدّدهما في الأعلى ثم اضغط «عرض البيانات».');
  if (from > to) throw new Error('تاريخ البداية بعد تاريخ النهاية.');
  if (!found.participants.length) throw new Error('لم أجد أسماء مشاركين في صفحات هذه المسابقة.');

  const reserved = [...new Set(found.rows.map(r => r.title))];
  const mode = setup.mode || (CONFIG.contests[found.page] || {}).mode || (reserved.length ? 'listed' : 'all');
  const start = `${from}T00:00:00${tz}`;
  const end = `${to}T23:59:59${tz}`;
  const started = Date.parse(start) <= Date.now();

  const creations = started ? await getCreations(found.participants, start, end, onStatus) : [];
  const titles = started
    ? [...new Set([...(mode === 'listed' ? reserved : []), ...creations.map(c => c.title)])]
    : [];
  const info = await getInfo(titles, onStatus, known);
  const listed = new Set(reserved.map(info.resolve));

  // قاعدة العدّ: أنشأها مشارك خلال المدة وليست تحويلة (وفي وضع «listed»: مسجَّلة في المسابقة)
  const articles = new Map();
  const outside = new Set();
  for (const c of creations) {
    const page = info.pages.get(c.title);
    const isRedirect = (c.tags || []).includes('mw-new-redirect') || info.redirects.has(c.title);
    if (isRedirect || !page || page.missing || articles.has(c.title)) continue;
    if (!listed.has(c.title)) {
      outside.add(c.title);
      if (mode === 'listed') continue;
    }
    const point = (page.coordinates || []).find(p => p.globe === 'earth');
    articles.set(c.title, {
      title: c.title, user: c.user, time: c.timestamp,
      firstSize: c.size, size: page.length,
      lat: point && point.lat, lon: point && point.lon
    });
  }

  // فئة المشارك = الفئة التي فيها أغلب صفوفه
  const votes = {};
  for (const { user, group } of found.rows) {
    if (!user || !group) continue;
    votes[user] = votes[user] || {};
    votes[user][group] = (votes[user][group] || 0) + 1;
  }
  const groups = {};
  for (const [user, v] of Object.entries(votes)) groups[user] = Object.keys(v).sort((a, b) => v[b] - v[a])[0];

  const used = new Set(Object.values(groups));
  if (used.size) {
    for (const a of articles.values()) {
      if (!groups[a.user]) { groups[a.user] = 'other'; used.add('other'); }
    }
  }
  const groupNames = GROUP_ORDER.filter(key => used.has(key))
    .map(key => [key, key === 'other' ? 'دون فئة' : 'الفئة ' + key]);

  return {
    fetchedAt: new Date().toISOString(),
    setup: { page: found.page, name: found.name, from, to, tz, mode },
    articles: [...articles.values()],
    groups,
    groupNames,
    participants: found.participants.length,
    names: found.participants,
    listed: listed.size,
    outside: outside.size,
    started
  };
}
