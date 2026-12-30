(() => {
  'use strict';
  const MONTHS = ['', 'Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4', 'Tháng 5', 'Tháng 6',
    'Tháng 7', 'Tháng 8', 'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12'];
  const BATCH = 48; // photos rendered per scroll step
  const $ = (id) => document.getElementById(id);
  const gallery = $('gallery');
  let photos = [];
  let groups = []; // [{key, year, month, label, places, items:[index]}]
  let rendered = 0; // number of groups rendered

  const src = (p, size) => `photos/${size}/${p.id}.webp`;

  function fmtDate(iso, year) {
    if (!iso) return year ? `năm ${year}` : '';
    const d = new Date(iso);
    return `${d.getDate()} ${MONTHS[d.getMonth() + 1].toLowerCase()}, ${d.getFullYear()}`;
  }

  function buildGroups() {
    const map = new Map();
    // one section per month, newest first; the heading lists the places of that month
    photos.forEach((p) => {
      const d = p.date ? new Date(p.date) : null;
      const year = d ? d.getFullYear() : (p.year || null);
      const key = d ? `${year}-${String(d.getMonth() + 1).padStart(2, '0')}` : (year ? `${year}-00` : 'none');
      if (!map.has(key)) {
        map.set(key, {
          key, year,
          label: d ? `${MONTHS[d.getMonth() + 1]} · ${year}` : (year ? `Năm ${year}` : 'Chưa rõ thời gian'),
          places: new Map(), items: [],
        });
      }
      const g = map.get(key);
      g.items.push(p);
      if (p.place) g.places.set(p.place, 1);
    });
    groups = [...map.values()];
    // keep photos of one place together inside a month (stable sort)
    groups.forEach((g) => {
      const order = [...g.places.keys()];
      const rank = (p) => (p.place ? order.indexOf(p.place) : order.length);
      g.items.sort((a, b) => rank(a) - rank(b));
    });
    // lightbox order = on-screen order
    photos = groups.flatMap((g) => g.items);
    let n = 0;
    groups.forEach((g) => { g.items = g.items.map(() => n++); });
  }

  function tile(i) {
    const p = photos[i];
    const b = document.createElement('button');
    b.className = 'tile';
    b.type = 'button';
    b.dataset.i = i;
    b.style.aspectRatio = `${p.w} / ${p.h}`;
    b.setAttribute('aria-label', [p.place, fmtDate(p.date, p.year)].filter(Boolean).join(' — ') || 'Ảnh');
    const img = new Image();
    img.loading = i < 6 ? 'eager' : 'lazy';
    img.decoding = 'async';
    if (i < 3) img.fetchPriority = 'high';
    img.width = p.w;
    img.height = p.h;
    img.alt = b.getAttribute('aria-label');
    img.sizes = '(max-width: 900px) 50vw, (max-width: 1500px) 33vw, 25vw';
    img.srcset = `${src(p, 's')} 640w, ${src(p, 'm')} 1200w, ${src(p, 'l')} 2048w`;
    img.src = src(p, 'm');
    const done = () => img.classList.add('ok');
    if (img.complete) done(); else { img.onload = done; img.onerror = done; }
    b.appendChild(img);
    return b;
  }

  function renderGroup(g) {
    const sec = document.createElement('section');
    sec.className = 'month';
    sec.id = `m-${g.key}`;
    if (g.year) sec.dataset.year = g.year;
    const h = document.createElement('h2');
    h.textContent = g.label;
    if (g.places.size) {
      const pl = document.createElement('span');
      pl.className = 'pl';
      pl.textContent = [...g.places.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0]).join(' · ');
      h.appendChild(pl);
    }
    const grid = document.createElement('div');
    grid.className = 'grid';
    g.items.forEach((i) => grid.appendChild(tile(i)));
    sec.append(h, grid);
    gallery.appendChild(sec);
  }

  function renderMore(minPhotos = BATCH) {
    let n = 0;
    while (rendered < groups.length && n < minPhotos) {
      renderGroup(groups[rendered]);
      n += groups[rendered].items.length;
      rendered++;
    }
  }

  function renderUntil(predicate) {
    while (rendered < groups.length && !predicate()) renderMore(1);
  }

  function buildYears() {
    const nav = $('years');
    const years = [...new Set(groups.map((g) => g.year).filter(Boolean))];
    years.forEach((y) => {
      const a = document.createElement('a');
      a.href = `#y${y}`;
      a.textContent = y;
      a.addEventListener('click', (e) => {
        e.preventDefault();
        renderUntil(() => document.querySelector(`.month[data-year="${y}"]`));
        const el = document.querySelector(`.month[data-year="${y}"]`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      nav.appendChild(a);
    });
  }

  // highlight current year in the bar
  const yearSpy = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      const y = en.target.dataset.year;
      document.querySelectorAll('#years a').forEach((a) => a.classList.toggle('on', a.textContent === y));
    });
  }, { rootMargin: '-60px 0px -80% 0px' });

  // infinite scroll
  const more = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) {
      renderMore();
      document.querySelectorAll('.month:not([data-spy])').forEach((s) => { s.dataset.spy = 1; yearSpy.observe(s); });
    }
  }, { rootMargin: '1200px 0px' });

  /* ---------- lightbox ---------- */
  const lb = $('lb');
  const lbImg = $('lbImg');
  let cur = -1;
  let opener = null;

  function show(i) {
    cur = (i + photos.length) % photos.length;
    const p = photos[cur];
    lbImg.style.opacity = 0;
    const next = new Image();
    next.onload = next.onerror = () => {
      if (photos[cur] !== p) return;
      lbImg.src = next.src;
      lbImg.alt = [p.place, fmtDate(p.date, p.year)].filter(Boolean).join(' — ');
      lbImg.style.opacity = 1;
    };
    next.src = src(p, 'l');
    $('lbCap').textContent = [p.place, fmtDate(p.date, p.year)].filter(Boolean).join(' · ');
    $('lbNum').textContent = `${cur + 1} / ${photos.length}`;
    [cur + 1, cur - 1].forEach((j) => { const q = photos[(j + photos.length) % photos.length]; new Image().src = src(q, 'l'); });
    history.replaceState({ lb: 1 }, '', `#${p.id}`);
  }

  function open(i, fromEl) {
    opener = fromEl || null;
    if (lb.hidden) {
      history.pushState({ lb: 1 }, '', `#${photos[i].id}`);
      lb.hidden = false;
      document.body.classList.add('lock');
    }
    show(i);
    $('lbClose').focus({ preventScroll: true });
  }

  function close(fromPop) {
    if (lb.hidden) return;
    lb.hidden = true;
    document.body.classList.remove('lock');
    lbImg.removeAttribute('src');
    // reveal the last viewed photo in the grid
    renderUntil(() => document.querySelector(`.tile[data-i="${cur}"]`));
    const t = document.querySelector(`.tile[data-i="${cur}"]`) || opener;
    if (t) { t.scrollIntoView({ block: 'center' }); t.focus({ preventScroll: true }); }
    if (!fromPop) history.back();
  }

  gallery.addEventListener('click', (e) => {
    const t = e.target.closest('.tile');
    if (t) open(+t.dataset.i, t);
  });
  $('lbClose').addEventListener('click', () => close(false));
  $('lbPrev').addEventListener('click', () => show(cur - 1));
  $('lbNext').addEventListener('click', () => show(cur + 1));
  lb.addEventListener('click', (e) => { if (e.target === lb) close(false); });
  window.addEventListener('popstate', () => { if (!lb.hidden) close(true); });
  document.addEventListener('keydown', (e) => {
    if (lb.hidden) return;
    if (e.key === 'Escape') close(false);
    else if (e.key === 'ArrowRight') show(cur + 1);
    else if (e.key === 'ArrowLeft') show(cur - 1);
  });
  // swipe (mobile): left/right = next/prev, down = close
  let sx = 0, sy = 0, st = 0;
  lb.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) { st = 0; return; }
    sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now();
  }, { passive: true });
  lb.addEventListener('touchend', (e) => {
    if (!st) return;
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    st = 0;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) show(cur + (dx < 0 ? 1 : -1));
    else if (dy > 90 && Math.abs(dy) > Math.abs(dx)) close(false);
    else if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
      // tap on the image edges also navigates
      const x = e.changedTouches[0].clientX / window.innerWidth;
      if (x < 0.25) show(cur - 1); else if (x > 0.75) show(cur + 1);
    }
  });

  /* ---------- boot ---------- */
  fetch('photos.json?v=5').then((r) => r.json()).then((data) => {
    photos = data;
    buildGroups();
    buildYears();
    renderMore(BATCH);
    document.querySelectorAll('.month').forEach((s) => { s.dataset.spy = 1; yearSpy.observe(s); });
    more.observe($('sentinel'));
    const places = new Set(photos.map((p) => p.place).filter(Boolean)).size;
    $('count').textContent = `${photos.length} ảnh · ${places} nơi`;
    const id = decodeURIComponent(location.hash.slice(1));
    const i = photos.findIndex((p) => p.id === id);
    if (i >= 0) { history.replaceState(null, '', location.pathname); open(i); }
  });
})();
