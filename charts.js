// أدوات العرض: عناصر وتلميحات وأعمدة مجسّمة، دون أي مكتبة

// ينشئ عنصرًا. النصوص تُضاف نصًا لا HTML، فلا خطر من محتوى ويكيبيديا
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'style') node.style.cssText = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.filter(c => c !== null && c !== undefined && c !== false));
  return node;
}

const numberFormat = new Intl.NumberFormat('en-US');
const num = n => numberFormat.format(n);
const ltr = text => el('bdi', { dir: 'ltr' }, text);
// يعزل نصًا لاتينيًا داخل جملة عربية حتى لا ينقلب ترتيبه (يعمل في النصوص العادية أيضًا)
const iso = text => '⁦' + text + '⁩';
const bytes = n => iso(n >= 1048576
  ? (n / 1048576).toFixed(2) + ' MB'
  : (n / 1024).toFixed(1) + ' KB');

// ---------- وصلات وجداول وتقليب صفحات (مشتركة) ----------
const wikiUrl = title => CONFIG.wiki + encodeURIComponent(title.replace(/ /g, '_'));
const wikiLink = (title, label = title) => el('a', { href: wikiUrl(title), target: '_blank', rel: 'noopener' }, label);
const empty = text => el('p', { class: 'hint' }, text || 'لا توجد بيانات لهذا الاختيار.');
const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0);
const table = (headers, rows) => el('table', {},
  el('thead', {}, el('tr', {}, ...headers.map(h => el('th', {}, h)))),
  el('tbody', {}, ...rows));

// go تُستدعى برقم الصفحة المطلوبة
function pager(box, page, pages, go, note = '') {
  const button = (label, target, disabled) => {
    const b = el('button', { type: 'button', disabled: disabled ? '' : null }, label);
    b.addEventListener('click', () => go(target));
    return b;
  };
  box.replaceChildren(
    button('السابق', page - 1, page === 1),
    el('span', {}, `صفحة ${num(page)} من ${num(pages)}${note}`),
    button('التالي', page + 1, page === pages));
}

// ---------- ألوان العدد اليومي ----------
// العدد مكتوب دائمًا داخل اللون، فلا يعتمد المعنى على اللون وحده
function levelBadge(count) {
  const level = levelOf(count);
  return level ? el('span', { class: 'badge level-' + level.key }, num(count)) : num(count);
}

const levelLegend = () => el('ul', { class: 'legend' }, ...levelRanges().map(level =>
  el('li', {}, el('i', { class: 'level-' + level.key }), `${level.range} مقالة في اليوم`)));

// ---------- التلميح عند المرور أو التركيز ----------
function withTip(node, text) {
  node.setAttribute('data-tip', text);
  node.setAttribute('tabindex', '0');
  node.setAttribute('aria-label', text);
  return node;
}

function setupTooltip() {
  const tip = document.getElementById('tooltip');
  const show = event => {
    const target = event.target.closest && event.target.closest('[data-tip]');
    if (!target) { tip.hidden = true; return; }
    tip.textContent = target.getAttribute('data-tip');
    tip.hidden = false;
    const box = target.getBoundingClientRect();
    const left = box.left + box.width / 2 - tip.offsetWidth / 2;
    tip.style.left = Math.max(8, Math.min(left, innerWidth - tip.offsetWidth - 8)) + 'px';
    tip.style.top = Math.max(8, box.top - tip.offsetHeight - 8) + 'px';
  };
  document.addEventListener('pointerover', show);
  document.addEventListener('focusin', show);
  document.addEventListener('focusout', () => { tip.hidden = true; });
  addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });
}

// ---------- أعمدة مجسّمة ----------
// إسقاط مائل: ارتفاع الوجه الأمامي هو القيمة الحقيقية، فالتجسيم لا يشوّه المقارنة
function columns(items) {
  const max = Math.max(1, ...items.map(i => i.value));
  const dense = items.length > 16;
  const every = Math.ceil(items.length / 8);
  return el('div', { class: 'columns' + (dense ? ' dense' : '') }, ...items.map((item, i) =>
    withTip(el('div', { class: 'column' },
      el('div', { class: 'track' },
        el('span', { class: 'cap' }, item.value && (!dense || item.value === max) ? num(item.value) : ''),
        el('div', {
          class: 'bar' + (item.value ? '' : ' zero'),
          style: `height: calc((100% - 30px) * ${item.value / max}); animation-delay: ${i * 25}ms`
        })),
      el('span', { class: 'axis' }, !dense || i % every === 0 ? item.label : ' ')
    ), item.tip)
  ));
}
