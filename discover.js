// اكتشاف بيانات أي مسابقة من اسم صفحتها
// يفهم ثلاثة أشكال شائعة في ويكيبيديا العربية:
//   1) قوائم بقالب «تقدم تطوير مقالة مشروع ويكي» وفيها خانة المستخدم
//   2) صفحة تقرير لكل مشارك: ‎.../المشاركون/اسم المستخدم
//   3) جداول ويكي فيها وصلات المقالات وأسماء المشاركين

const ROW_PATTERN = /\{\{\s*تقدم تطوير مقالة مشروع ويكي\/صف/;
const NOT_A_LIST = /^(مقدمة|عنوان|مشارك|إعلان|رسالة|إحصاءات|النتائج|الجوائز|ترويسة|تبويب|رأس)$/;
const OTHER_NAMESPACE = /^(:|ملف|صورة|تصنيف|ويكيبيديا|وب|مستخدم|مستخدمة|قالب|نقاش|بوابة|مساعدة|file|image|category|user|template|commons|meta|[a-z]{1,3}:)/i;
const PLACEHOLDER = /^(ال)?مقالة\s*\d*$|^اسم المقالة/;
// صفحة المسابقة قد تكون في «ويكيبيديا:» أو «فعالية:»، وصفحاتها موزعة أحيانًا بينهما
const EVENT_SPACES = [4, 1728];
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

// يقبل رابطًا، أو عنوانًا، أو اختصار «وب:»
function normalizeTitle(input) {
  let text = input.trim();
  const url = text.match(/wikipedia\.org\/wiki\/([^?#]+)/);
  if (url) {
    try { text = decodeURIComponent(url[1]); } catch (e) { text = url[1]; }
  }
  return text.replace(/_/g, ' ').replace(/^وب:/, 'ويكيبيديا:').trim();
}

// من صفحة فرعية إلى صفحة المسابقة نفسها: نقف عند أول جزء يحوي الاسم
function competitionRoot(title, query) {
  const parts = title.split('/');
  const i = parts.findIndex(part => part.includes(query));
  return i < 0 ? title : parts.slice(0, i + 1).join('/');
}

async function searchCompetitions(query) {
  const data = await api({
    action: 'query', list: 'search', srnamespace: EVENT_SPACES.join('|'), srlimit: '200',
    srsort: 'create_timestamp_desc',               // الأحدث أولًا
    srsearch: `intitle:"${query.replace(/["\\]/g, '')}"`
  }, () => {});
  const roots = data.query.search
    .map(result => competitionRoot(result.title, query))
    .filter(t => !/\/(المشاركون|المقالات|قائمة|القوائم)/.test(t) && !NOT_A_LIST.test(t.split('/').pop()) && !/\.(css|js)$/.test(t));
  // إن وُجدت صفحة «فعالية:» فهي الأصل، ونُسقط توأمها في «ويكيبيديا:»
  const events = new Set(roots.filter(t => t.startsWith('فعالية:')).map(t => t.slice(7)));
  return [...new Set(roots)]
    .filter(t => !(t.startsWith('ويكيبيديا:') && events.has(t.slice(10)))).slice(0, 8);
}

// نحذف ما لا يظهر للقارئ حتى لا نعدّ الأمثلة المخفية
const visibleText = text => text
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/<(nowiki|pre)>[\s\S]*?<\/\1>/g, '');

const cleanTitle = title => title.replace(/[\[\]\u200e\u200f\u202a-\u202e]/g, '').replace(/_/g, ' ').trim();

function parsePage(title, text, isMain) {
  const rows = [];
  const users = [];
  const owner = title.match(/\/المشاركون\/([^/]+)$/);
  const pageUser = owner ? cleanUser(owner[1]) : null;
  if (owner && !pageUser) return { rows, users };           // صفحة «مثال»
  if (pageUser) users.push(pageUser);

  const category = title.match(/الفئة\s+(الأولى|الثانية|الثالثة|الرابعة)/);
  const group = category ? category[1] : null;

  // الشكل 1 و2: صفوف القالب
  for (const row of text.split(ROW_PATTERN).slice(1)) {
    rows.push({ title: cleanTitle(field(row, 'المقالة')), user: cleanUser(field(row, 'المستخدم')) || pageUser, group });
  }

  // الشكل 3: جداول ويكي في صفحات القوائم والمشاركين
  if (!isMain && /(قوائم|قائمة|مقالات|المشاركون)/.test(title)) {
    for (const table of text.match(/\{\|[\s\S]*?\n\s*\|\}/g) || []) {
      for (const row of table.split(/\n\s*\|-/)) {
        if (/\(مثال\)/.test(row)) continue;
        const match = row.match(/\{\{\s*مس\d?\s*\|\s*([^}|]+)/) || row.match(/\[\[\s*مستخدم(?:ة)?\s*:\s*([^\]|/]+)/);
        const user = match ? cleanUser(match[1]) : null;
        if (user) users.push(user);
        for (const link of row.matchAll(/\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]/g)) {
          const name = link[1].trim();
          if (!OTHER_NAMESPACE.test(name)) rows.push({ title: cleanTitle(name), user: user || pageUser, group });
        }
      }
    }
  }

  // أسماء المشاركين المعلنة
  for (const m of text.matchAll(/\{\{[^{}]*\/مشارك\s*\|[^{}]*?المستخدم\s*=\s*([^|}\n]+)/g)) users.push(cleanUser(m[1]));
  const listLine = isMain ? /^#+\s*\{\{\s*مس\d?\s*\|\s*([^}|\n]+)/gm
    : /\/المشاركون$/.test(title) ? /^[#*]+\s*(?:\{\{\s*مس\d?\s*\||\[\[\s*مستخدم(?:ة)?\s*:)\s*([^}|\]\n/]+)/gm : null;
  // القائمة المرقّمة في الصفحة الرئيسة نضعها جانبًا: قد تكون أسماء المنظمين والمحكّمين
  const frontList = [];
  if (listLine) for (const m of text.matchAll(listLine)) (isMain ? frontList : users).push(cleanUser(m[1]));

  return { rows, users, frontList };
}

// يبحث عن تاريخي البداية والنهاية، ويعيد null إن لم يجدهما
function detectDates(text, fallbackYear) {
  const plain = text.replace(/'{2,}/g, '').replace(/\([^)\n]{0,30}\)/g, '');
  const ymd = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

  // قالب العد التنازلي: بداية = 28-5-2026
  const a = plain.match(/بداية\s*=\s*(\d{1,2})-(\d{1,2})-(\d{4})/);
  const b = plain.match(/نهاية\s*=\s*(\d{1,2})-(\d{1,2})-(\d{4})/);
  if (a && b) return { from: ymd(a[3], a[2], a[1]), to: ymd(b[3], b[2], b[1]) };

  // نص عادي: «من 12 أكتوبر حتى 22 أكتوبر»
  const pattern = new RegExp(`(\\d{1,2})\\s+(${[...MONTHS, 'إبريل'].join('|')})(?:\\s+(\\d{4}))?`, 'g');
  const found = [...plain.matchAll(pattern)].slice(0, 2).map(m => ({
    d: Number(m[1]), m: MONTHS.indexOf(m[2] === 'إبريل' ? 'أبريل' : m[2]) + 1, y: Number(m[3]) || null
  }));
  if (found.length < 2) return null;
  const [start, end] = found;
  end.y = end.y || start.y || fallbackYear;
  start.y = start.y || (start.m > end.m ? end.y - 1 : end.y);
  return { from: ymd(start.y, start.m, start.d), to: ymd(end.y, end.m, end.d) };
}

async function discover(input, onStatus) {
  onStatus('قراءة صفحة المسابقة…');
  const head = await api({
    action: 'query', prop: 'revisions', titles: normalizeTitle(input), redirects: '1',
    rvprop: 'timestamp', rvlimit: '1', rvdir: 'newer'
  }, onStatus);
  const page = head.query.pages && head.query.pages[0];
  if (!page || page.missing || page.invalid) throw new Error('لا توجد صفحة بهذا الاسم.');
  if (page.ns === 0) throw new Error('هذه مقالة وليست صفحة مسابقة.');
  const title = page.title;
  const base = title.slice(title.indexOf(':') + 1);
  const spaces = EVENT_SPACES.includes(page.ns) ? EVENT_SPACES : [page.ns];
  const prefix = { 4: 'ويكيبيديا:', 1728: 'فعالية:' };
  const roots = [title, ...spaces.filter(ns => ns !== page.ns).map(ns => prefix[ns] + base)];

  onStatus('البحث عن صفحاتها الفرعية…');
  const subpages = [];
  for (const ns of spaces) {
    let next = {};
    do {
      const data = await api({
        action: 'query', list: 'allpages', apnamespace: String(ns), aplimit: '500',
        apprefix: base + '/', apfilterredir: 'nonredirects', ...next
      }, onStatus);
      subpages.push(...data.query.allpages.map(p => p.title));
      next = data.continue;
    } while (next && subpages.length < 1000);
  }

  // صفحات الإعلان والنتائج ونحوها لا نقرؤها فلا نجلبها (عدا المقدمة والرأس ففيهما التاريخ)
  const needed = t => !/\.(css|js)$/.test(t) &&
    (!NOT_A_LIST.test(t.split('/').pop()) || /\/(مقدمة|رأس)$/.test(t));
  const wanted = [...roots, ...subpages.filter(needed)];
  const texts = {};
  for (let i = 0; i < wanted.length; i += 50) {
    onStatus(`قراءة صفحات المسابقة: ${Math.min(i + 50, wanted.length)} من ${wanted.length}`);
    Object.assign(texts, await getPages(wanted.slice(i, i + 50), onStatus));
  }

  const rows = [];
  const users = [];
  const frontList = [];
  let hasRoster = false;                 // هل للمسابقة صفحة مشاركين خاصة؟
  for (const [name, text] of Object.entries(texts)) {
    if (!roots.includes(name) && NOT_A_LIST.test(name.split('/').pop())) continue;
    const parsed = parsePage(name, visibleText(text), roots.includes(name));
    rows.push(...parsed.rows);
    users.push(...parsed.users);
    frontList.push(...(parsed.frontList || []));
    if (/\/المشاركون(\/|$)/.test(name) && parsed.users.some(Boolean)) hasRoster = true;
  }
  if (!hasRoster) users.push(...frontList);

  const year = new Date(page.revisions[0].timestamp).getUTCFullYear();
  const dated = roots.flatMap(root => [texts[root], texts[root + '/مقدمة'], texts[root + '/رأس']]).filter(Boolean).map(visibleText);
  const dates = dated.map(text => detectDates(text, year)).find(Boolean) || null;

  const about = title + ' ' + dated.join(' ');
  const tz = /UTC|التوقيت العالمي/.test(about) ? '+00:00'
    : /الكويت|السعودية|مكة المكرمة|العراق|قطر/.test(about) ? '+03:00' : '+00:00';

  const listRows = rows.filter(row => row.title && !PLACEHOLDER.test(row.title));
  const last = title.split('/').pop();
  return {
    page: title,
    name: last === title ? title.slice(title.indexOf(':') + 1) : last,
    rows: listRows,
    participants: [...new Set([...users, ...listRows.map(r => r.user)].filter(Boolean))],
    dates,
    tz
  };
}
