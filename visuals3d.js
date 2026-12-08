// الأقسام ثلاثية الأبعاد: منصة التتويج، والكرة الأرضية، وإمالة البطاقات (دون مكتبات)

const calmMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- منصة التتويج ----------
// winners = [{ name, count, note }] مرتبين من الأول
function podium(title, winners) {
  const places = [1, 0, 2].filter(i => winners[i]);   // الثاني ثم الأول ثم الثالث
  return el('div', { class: 'podium-group' },
    title ? el('h3', {}, title) : null,
    el('div', { class: 'podium' }, ...places.map(i =>
      el('div', { class: `place place-${i + 1}` },
        el('div', { class: 'winner' },
          el('span', { class: 'medal' }, ['🥇', '🥈', '🥉'][i]),
          el('button', { type: 'button', class: 'linklike', 'data-user': winners[i].name }, winners[i].name),
          el('span', { class: 'score' }, num(winners[i].count)),
          el('small', {}, winners[i].note)),
        el('div', { class: 'block' }, el('span', {}, i + 1))))));
}

// ---------- كرة أرضية دوّارة (إسقاط متعامد على canvas) ----------
const REGIONS = [
  ['أفريقيا', 3, 21], ['أوروبا', 52, 15], ['آسيا', 45, 90], ['أمريكا الشمالية', 45, -100],
  ['أمريكا الجنوبية', -15, -60], ['أستراليا', -25, 134]
];

function createGlobe(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { lat: 22, lon: 45 };
  let points = [];
  let spinning = !calmMotion;
  let drag = null;
  let screen = [];                 // مواضع النقاط الظاهرة، للبحث عند المرور

  const rad = degrees => degrees * Math.PI / 180;
  function project(lat, lon) {
    const phi = rad(lat), lambda = rad(lon - view.lon), phi0 = rad(view.lat);
    return {
      x: Math.cos(phi) * Math.sin(lambda),
      y: Math.cos(phi0) * Math.sin(phi) - Math.sin(phi0) * Math.cos(phi) * Math.cos(lambda),
      z: Math.sin(phi0) * Math.sin(phi) + Math.cos(phi0) * Math.cos(phi) * Math.cos(lambda)
    };
  }

  function draw() {
    const size = canvas.clientWidth;
    if (!size) return;
    const ratio = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(size * ratio)) canvas.width = canvas.height = Math.round(size * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, size, size);
    const c = size / 2;
    const r = size / 2 - 18;

    // الهالة ثم الكرة مضاءة من أعلى اليسار
    const halo = ctx.createRadialGradient(c, c, r * 0.9, c, c, r + 18);
    halo.addColorStop(0, 'rgba(51,140,237,.35)');
    halo.addColorStop(1, 'rgba(51,140,237,0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(c, c, r + 18, 0, 2 * Math.PI); ctx.fill();

    const ocean = ctx.createRadialGradient(c - r * 0.4, c - r * 0.45, r * 0.1, c, c, r);
    ocean.addColorStop(0, '#244a7c');
    ocean.addColorStop(0.7, '#122646');
    ocean.addColorStop(1, '#091428');
    ctx.fillStyle = ocean;
    ctx.beginPath(); ctx.arc(c, c, r, 0, 2 * Math.PI); ctx.fill();

    // خطوط الطول والعرض
    ctx.strokeStyle = 'rgba(157,200,247,.16)';
    ctx.lineWidth = 1;
    const line = pointsOnLine => {
      ctx.beginPath();
      let pen = false;
      for (const [lat, lon] of pointsOnLine) {
        const p = project(lat, lon);
        if (p.z <= 0) { pen = false; continue; }
        ctx[pen ? 'lineTo' : 'moveTo'](c + p.x * r, c - p.y * r);
        pen = true;
      }
      ctx.stroke();
    };
    for (let lon = -180; lon < 180; lon += 30) line(Array.from({ length: 37 }, (_, i) => [-90 + i * 5, lon]));
    for (let lat = -60; lat <= 60; lat += 30) line(Array.from({ length: 73 }, (_, i) => [lat, -180 + i * 5]));

    // أسماء القارات للاستدلال
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const [name, lat, lon] of REGIONS) {
      const p = project(lat, lon);
      if (p.z < 0.35) continue;
      ctx.fillStyle = `rgba(238,242,250,${0.25 + 0.35 * p.z})`;
      ctx.fillText(name, c + p.x * r, c - p.y * r);
    }

    // المقالات
    screen = [];
    for (const point of points) {
      const p = project(point.lat, point.lon);
      if (p.z <= 0) continue;
      const x = c + p.x * r, y = c - p.y * r;
      ctx.fillStyle = `rgba(122,190,255,${0.35 + 0.65 * p.z})`;
      ctx.beginPath(); ctx.arc(x, y, 1.4 + 1.8 * p.z, 0, 2 * Math.PI); ctx.fill();
      screen.push({ x, y, point });
    }
  }

  const nearest = event => {
    const box = canvas.getBoundingClientRect();
    const x = event.clientX - box.left, y = event.clientY - box.top;
    let best = null, distance = 9;
    for (const s of screen) {
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < distance) { best = s; distance = d; }
    }
    return best;
  };

  const tip = () => document.getElementById('tooltip');
  canvas.addEventListener('pointerdown', e => {
    drag = { x: e.clientX, y: e.clientY, moved: 0 };
    spinning = false;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      view.lon -= dx * 0.4;
      view.lat = Math.max(-80, Math.min(80, view.lat + dy * 0.4));
      drag = { x: e.clientX, y: e.clientY, moved: drag.moved + Math.abs(dx) + Math.abs(dy) };
      draw();
      return;
    }
    const hit = nearest(e);
    const box = tip();
    box.hidden = !hit;
    if (hit) {
      box.textContent = `${hit.point.title} · ${hit.point.user}`;
      box.style.left = Math.min(e.clientX + 10, innerWidth - 270) + 'px';
      box.style.top = (e.clientY - 40) + 'px';
    }
  });
  canvas.addEventListener('pointerup', e => {
    const wasClick = drag && drag.moved < 6;
    drag = null;
    const hit = wasClick && nearest(e);
    if (hit) window.open(CONFIG.wiki + encodeURIComponent(hit.point.title.replace(/ /g, '_')), '_blank', 'noopener');
  });
  canvas.addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('pointerleave', () => { tip().hidden = true; });
  canvas.addEventListener('keydown', e => {
    const step = { ArrowLeft: [0, -10], ArrowRight: [0, 10], ArrowUp: [10, 0], ArrowDown: [-10, 0] }[e.key];
    if (!step) return;
    e.preventDefault();
    spinning = false;
    view.lat = Math.max(-80, Math.min(80, view.lat + step[0]));
    view.lon += step[1];
    draw();
  });

  // الدوران: حلقة الرسم تعمل فقط والكرة ظاهرة وتدور، وتتوقف تمامًا فيما عدا ذلك
  let visible = false, frameId = 0;
  function frame() {
    frameId = 0;
    if (!spinning || !visible) return;
    view.lon += 0.15;
    draw();
    wake();
  }
  function wake() { if (!frameId && spinning && visible) frameId = requestAnimationFrame(frame); }
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); }).observe(canvas);
  addEventListener('resize', draw);

  return {
    setPoints(list) { points = list; draw(); },
    lookAt(lat, lon) { view.lat = lat; view.lon = lon; spinning = false; draw(); },
    toggleSpin() { spinning = !spinning; wake(); return spinning; }
  };
}

// ---------- إمالة البطاقات مع حركة المؤشر ----------
function setupTilt() {
  if (calmMotion || !matchMedia('(hover: hover)').matches) return;
  let current = null;
  const reset = () => { if (current) current.style.transform = ''; current = null; };
  document.addEventListener('pointermove', e => {
    const card = e.target.closest && e.target.closest('.tilt');
    if (card !== current) reset();
    if (!card) return;
    current = card;
    const box = card.getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width - 0.5;
    const y = (e.clientY - box.top) / box.height - 0.5;
    card.style.transform = `perspective(600px) rotateX(${-y * 10}deg) rotateY(${x * 10}deg) translateY(-3px)`;
  });
  document.addEventListener('pointerleave', reset);
}

// ---------- عدّاد متصاعد ----------
function countUp(node, target, format) {
  if (calmMotion) { node.textContent = format(target); return; }
  const duration = 900;
  const begin = performance.now();
  let done = false;
  const finish = () => { done = true; node.textContent = format(target); };
  const step = now => {
    if (done) return;
    const t = Math.min((now - begin) / duration, 1);
    node.textContent = format(Math.round(target * (1 - (1 - t) ** 3)));
    if (t < 1) requestAnimationFrame(step);
    else finish();
  };
  node.textContent = format(0);
  requestAnimationFrame(step);
  setTimeout(finish, duration + 300);   // ضمان القيمة النهائية إن توقفت الحركة
}
