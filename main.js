/* เลขเวอร์ชันเว็บแอป: เปลี่ยนทุกครั้งที่ออกเวอร์ชันใหม่ */
window.APP_VERSION = '2.3.0';
window.APP_BUILD = '2026-12-29';
(function () {
  var C = window.CONFIG || {};
  var PAGES = ['home', 'orgs', 'criteria', 'start', 'help', 'updates'];
  var app = $('app'), cur = -1, M = null, manifestP;
  var TYPES = ['โรงพยาบาล', 'สำนักงานสาธารณสุขอำเภอ', 'สำนักงานสาธารณสุขจังหวัด', 'รพ.สต.', 'อื่นๆ'];
  var TYPE_SHORT = { 'โรงพยาบาล': 'รพ.', 'สำนักงานสาธารณสุขอำเภอ': 'สสอ.', 'สำนักงานสาธารณสุขจังหวัด': 'สสจ.', 'รพ.สต.': 'รพ.สต.', 'อื่นๆ': 'อื่นๆ' };

  /* ---------- config ---------- */
  document.querySelectorAll('.brandName').forEach(function (e) { e.textContent = C.botName || e.textContent; });
  document.title = C.botName || document.title;
  if (C.orgName) $('orgName').textContent = C.orgName;
  ['addBtn', 'addBtn2'].forEach(function (id) { var a = $(id); if (C.addFriendUrl) { a.href = C.addFriendUrl; a.hidden = false; a.rel = 'noopener'; } });
  if (!C.addFriendUrl) $('noLink').hidden = false;
  if (C.qrImage) { $('qrImg').src = C.qrImage; $('qrBox').hidden = false; }
  if (C.contact) $('contactLine').textContent = C.contact;
  if (C.contact) {
    $('devLine').textContent = C.contact;
    var tel = (String(C.contact).match(/0\d[\d\- ]{7,11}\d/) || [])[0];
    if (tel) { $('devTel').href = 'tel:' + tel.replace(/[^\d]/g, ''); $('devTel').hidden = false; }
  }
  document.querySelectorAll('[data-appver]').forEach(function (e) { e.textContent = 'v' + window.APP_VERSION; e.title = 'เว็บแอปเวอร์ชัน ' + window.APP_VERSION + ' (' + window.APP_BUILD + ')'; });
  document.querySelectorAll('[data-appver-long]').forEach(function (e) { e.textContent = 'เว็บแอปเวอร์ชัน ' + window.APP_VERSION + ' · ' + window.APP_BUILD; });

  /* ---------- สลับหน้า ---------- */
  function parseHash() {
    var h = decodeURIComponent(location.hash.replace(/^#\/?/, '')), p = h.split('?');
    var i = PAGES.indexOf(p[0]); var qs = new URLSearchParams(p[1] || '');
    return { i: i < 0 ? 0 : i, qs: qs };
  }
  function go(i, push) {
    i = Math.max(0, Math.min(PAGES.length - 1, i));
    if (i === cur) return;
    cur = i; app.style.setProperty('--i', i);
    document.querySelectorAll('.page').forEach(function (p, k) { p.classList.toggle('on', k === i); p.inert = k !== i; p.setAttribute('aria-hidden', String(k !== i)); });
    document.querySelectorAll('.nav a').forEach(function (a, k) { if (k === i) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    $('prevBtn').hidden = i === 0; $('nextBtn').hidden = i === PAGES.length - 1;
    if (push !== false) { var nh = '#/' + PAGES[i]; if (location.hash !== nh) history.pushState(null, '', nh); }
    if (PAGES[i] === 'home') playDemo();
  }
  document.querySelectorAll('.nav a').forEach(function (a, k) { a.addEventListener('click', function (e) { e.preventDefault(); go(k); }); });
  document.querySelectorAll('a[href^="#/"]').forEach(function (a) { if (!a.closest('.nav')) a.addEventListener('click', function (e) { e.preventDefault(); var n = PAGES.indexOf(a.getAttribute('href').slice(2)); if (n >= 0) go(n); }); });
  $('prevBtn').addEventListener('click', function () { go(cur - 1); });
  $('nextBtn').addEventListener('click', function () { go(cur + 1); });
  window.addEventListener('popstate', function () { go(parseHash().i, false); });
  document.addEventListener('keydown', function (e) {
    var t = e.target.tagName; if (/INPUT|SELECT|TEXTAREA/.test(t) || $('dlg').open || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowRight') go(cur + 1); else if (e.key === 'ArrowLeft') go(cur - 1);
  });
  (function swipe() {
    var st = $('stage'), x0, y0, ok = false;
    st.addEventListener('touchstart', function (e) { var t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; ok = !e.target.closest('[data-noswipe],input,select,textarea,dialog'); }, { passive: true });
    st.addEventListener('touchend', function (e) {
      if (!ok) return; var t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) go(cur + (dx < 0 ? 1 : -1));
    }, { passive: true });
  })();

  /* ---------- ตัวเลขนับขึ้น ---------- */
  function countTo(e, n) {
    if (reduced() || !isFinite(n)) { e.textContent = isFinite(n) ? n.toLocaleString('th-TH') : '–'; return; }
    var t0 = performance.now();
    (function f(t) { var p = Math.min(1, (t - t0) / 800), v = Math.round(n * (1 - Math.pow(1 - p, 3))); e.textContent = v.toLocaleString('th-TH'); if (p < 1) requestAnimationFrame(f); })(t0);
  }
  var ORGS = [], stF = 'all', shown = 15;
  function renderStats(s, skip) {
    if (!skip) document.querySelectorAll('[data-count]').forEach(function (e) { countTo(e, Number(s[e.dataset.count] || 0)); });
    var box = $('typeCards'); box.replaceChildren();
    TYPES.forEach(function (t) {
      var b = (s.byType || {})[t] || { total: 0, active: 0 };
      var tic = el('span', { className: 'ico' }); tic.innerHTML = icon({ 'โรงพยาบาล': 'hospital', 'สำนักงานสาธารณสุขอำเภอ': 'building', 'สำนักงานสาธารณสุขจังหวัด': 'map', 'รพ.สต.': 'pulse' }[t] || 'users');
      box.append(el('div', { className: 'stat glass glow' }, tic, el('div', { className: 'n', textContent: Number(b.total).toLocaleString('th-TH') }),
        el('div', { className: 'l', textContent: t === 'สำนักงานสาธารณสุขอำเภอ' ? 'สสอ.' : t === 'สำนักงานสาธารณสุขจังหวัด' ? 'สสจ.' : t }),
        el('small', { textContent: 'เปิดใช้ ' + b.active })));
    });
  }
  function renderOrgs() {
    var q = $('oq').value.trim().toLowerCase();
    var rows = ORGS.filter(function (o) { return (stF === 'all' || o.status === stF) && (!q || (o.org + ' ' + o.province + ' ' + o.district + ' ' + o.type).toLowerCase().indexOf(q) >= 0); });
    var body = $('orgBody'); body.replaceChildren();
    if (!rows.length) body.append(el('tr', {}, el('td', { colSpan: 4, className: 'empty', textContent: ORGS.length ? 'ไม่พบหน่วยงานที่ค้นหา' : 'ยังไม่มีหน่วยงานลงทะเบียน เป็นรายแรกได้เลย' })));
    rows.slice(0, shown).forEach(function (o) {
      var where = o.province + (o.district ? ' · อ.' + o.district.replace(/^(อำเภอ|อ\.)\s*/, '') : '');
      body.append(el('tr', {}, el('td', { className: 'org', textContent: o.org }), el('td', { textContent: TYPE_SHORT[o.type] || o.type || '-' }), el('td', { textContent: where }),
        el('td', {}, el('span', { className: 'pill2 ' + o.status, textContent: o.status === 'active' ? 'เปิดใช้แล้ว' : 'รอตรวจสอบ' }))));
    });
    $('orgMore').hidden = rows.length <= shown;
  }
  function loadPublic() {
    if (!C.apiUrl) { $('statsErr').hidden = false; return; }
    fetch(C.apiUrl + '?action=public').then(function (r) { return r.json(); }).then(function (d) {
      if (!d.ok) throw 0; ORGS = d.list || []; renderStats(d.stats); renderOrgs(); renderUpdates(d.updates || []); setUpd(d.updates || []);
    }).catch(function () {
      document.querySelectorAll('[data-count]').forEach(function (e) { e.textContent = '–'; }); renderStats({ byType: {} }, true);
      document.querySelectorAll('[data-count]').forEach(function (e) { e.textContent = '–'; });
      $('statsErr').hidden = false; $('orgBody').replaceChildren(el('tr', {}, el('td', { colSpan: 4, className: 'empty', textContent: 'โหลดรายชื่อไม่สำเร็จ ลองรีเฟรชหน้านี้' })));
    });
  }
  $('oq').addEventListener('input', function () { shown = 15; renderOrgs(); });
  $('orgMoreBtn').addEventListener('click', function () { shown += 30; renderOrgs(); });
  document.querySelectorAll('[data-st]').forEach(function (c) { c.addEventListener('click', function () {
    stF = c.dataset.st; shown = 15; document.querySelectorAll('[data-st]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === c)); }); renderOrgs(); }); });

  /* ---------- สไลด์ฟีเจอร์ (หน้าแรก) ---------- */
  (function () {
    var vp = $('carVp'), dots = $('dots'), n = vp.children.length, idx = 0, hold = false, tm;
    for (var k = 0; k < n; k++) (function (k) { var b = el('button', { type: 'button', ariaLabel: 'สไลด์ ' + (k + 1) }); b.setAttribute('aria-label', 'สไลด์ ' + (k + 1)); b.addEventListener('click', function () { goS(k); }); dots.append(b); })(k);
    function mark() { Array.prototype.forEach.call(dots.children, function (b, k) { b.setAttribute('aria-current', String(k === idx)); }); }
    function goS(k) { idx = k; vp.scrollTo({ left: k * vp.clientWidth, behavior: reduced() ? 'auto' : 'smooth' }); mark(); }
    vp.addEventListener('scroll', function () { var k = Math.round(vp.scrollLeft / Math.max(1, vp.clientWidth)); if (k !== idx) { idx = k; mark(); } }, { passive: true });
    ['pointerenter', 'focusin', 'touchstart'].forEach(function (ev) { $('car').addEventListener(ev, function () { hold = true; }, { passive: true }); });
    ['pointerleave', 'focusout'].forEach(function (ev) { $('car').addEventListener(ev, function () { hold = false; }); });
    mark();
    if (!reduced()) tm = setInterval(function () { if (!hold && cur === 0 && !document.hidden) goS((idx + 1) % n); }, 4500);
  })();

  /* ---------- ตัวอย่างแชต (หน้าแรก) ---------- */
  var demoTok = 0;
  function playDemo() {
    var tok = ++demoTok, me = $('demoMe'), bot = $('demoBot'); me.textContent = ''; bot.classList.remove('show');
    var txt = '/หัด', k = 0;
    if (reduced()) { me.textContent = txt; bot.classList.add('show'); return; }
    function typeNext() {
      if (tok !== demoTok) return;
      if (k < txt.length) { me.textContent = txt.slice(0, ++k); setTimeout(typeNext, 160); } else setTimeout(function () { if (tok === demoTok) bot.classList.add('show'); }, 650);
    }
    setTimeout(typeNext, 700);
  }

  /* ---------- ค้นหาเกณฑ์ ---------- */
  function norm(s) { return String(s || '').toLowerCase().replace(/\u0e4d\u0e32/g, '\u0e33').replace(/[\s\u200b-\u200d\ufeff\-_.,;:()\/\\'"\u2019\u201c\u201d]/g, ''); }
  function search(q) { return find(q).records; }
  /** tier: -1 ไม่พบ, 0 พบแค่ชื่อที่ซ่อนอยู่ในคำที่พิมพ์, 1-3 พบตรง */
  function find(q) {
    var n = norm(q); if (!n) return { tier: 3, len: 0, records: M.records.slice() };
    var best = [];
    M.records.forEach(function (r) {
      var t = -1, len = 0;
      r._n.forEach(function (a) {
        var tt = -1;
        if (a === n) tt = 3; else if (n.length >= 2 && a.indexOf(n) === 0) tt = 2; else if (n.length >= 2 && a.indexOf(n) >= 0) tt = 1; else if (a.length >= 3 && n.indexOf(a) >= 0) tt = 0;
        if (tt > t || (tt === t && tt === 0 && a.length > len)) { t = tt; len = a.length; }
      });
      if (t >= 0) best.push({ r: r, t: t, len: len });
    });
    var top = Math.max.apply(null, [-1].concat(best.map(function (b) { return b.t; })));
    var topLen = Math.max.apply(null, [0].concat(best.filter(function (b) { return b.t === 0; }).map(function (b) { return b.len; })));
    return { tier: top, len: topLen, records: best.filter(function (b) { return b.t === top && (top !== 0 || b.len === topLen); }).map(function (b) { return b.r; }) };
  }
  /** ค้นหา ถ้าไม่พบตรงๆ ให้เดาจากชื่อที่ใกล้เคียง (guess.js) */
  function searchOrGuess(q) {
    var f = find(q);
    if (f.tier > 0 || !window.GUESS) return { guessed: false, records: f.records };
    var g = f.tier === 0 ? GUESS.longer(M, q, f.len) : GUESS.guess(M, q, 0);
    if (!g.items.length) return { guessed: false, records: f.records };
    var recs = (g.sure ? g.items.slice(0, 1) : g.items).map(function (x) { return x.r; });
    if (!g.sure) f.records.forEach(function (r) { if (recs.indexOf(r) < 0) recs.push(r); });
    return { guessed: true, records: recs };
  }
  var cat = 'all';
  /* อัปเดตรายโรคจากชีท: จับคู่ด้วยชื่อโรค */
  var UPD = {};
  function setUpd(list) {
    UPD = {};
    (list || []).forEach(function (u) { var k = norm(u.n); if (k && !UPD[k]) UPD[k] = u; });
    if (M) renderCriteria();
  }
  function updOf(r) {
    var keys = [r.short, r.title].concat(r.covers || []).map(norm);
    for (var i = 0; i < keys.length; i++) if (keys[i] && UPD[keys[i]]) return UPD[keys[i]];
    return null;
  }
  function verOf(r) { return r.ver_label || M.label; }
  function row(r, n) {
    var u = updOf(r);
    var sub = el('small', { className: 'dl-s' });
    sub.append('ฉบับ ' + verOf(r) + ' · หน้า ' + Array.from(new Set(r.pages)).join(', ') + (r.images.length > 1 ? ' · ' + r.images.length + ' ภาพ' : ''));
    if (u) sub.append(el('span', { className: 'tag new', textContent: 'อัปเดต ' + u.d }));
    if (r.status === 'cancelled') sub.append(el('span', { className: 'tag off', textContent: 'ยกเลิก' }));
    var b = el('button', { className: 'dl-row', type: 'button', title: r.title || r.short },
      el('span', { className: 'dl-no', textContent: String(n) }),
      el('span', { className: 'dl-tx' }, el('span', { className: 'dl-n', textContent: r.short }), sub),
      el('span', { className: 'dl-go' }));
    b.lastChild.innerHTML = icon('right');
    b.setAttribute('aria-label', r.short + ' ฉบับ ' + verOf(r) + (u ? ' อัปเดต ' + u.d : '') + ' แตะเพื่อดูภาพเกณฑ์');
    b.addEventListener('click', function () { openDlg(r); });
    return el('li', {}, b);
  }

  function renderCriteria() {
    var q = $('q').value.trim(), res = searchOrGuess(q), found = res.records.filter(function (r) { return cat === 'all' || (r.category || 'อื่นๆ') === cat; }), box = $('results'); box.replaceChildren();
    $('meta').textContent = q || cat !== 'all' ? (found.length ? (res.guessed ? 'ไม่พบ “' + q + '” ตรงๆ อาจหมายถึงโรคนี้' : 'พบ ' + found.length + ' รายการ') : '') : 'ทั้งหมด ' + M.records.length + ' รายการ · ฉบับ ' + M.label + ' · แตะชื่อโรคเพื่อดูภาพเกณฑ์';
    if (!found.length) { box.append(el('li', { className: 'empty', textContent: 'ไม่พบโรค “' + q + '” ลองชื่ออื่นหรือชื่อภาษาอังกฤษ' })); return; }
    found.forEach(function (r, k) { box.append(row(r, k + 1)); });
  }
  function buildChips() {
    var cats = Array.from(new Set(M.records.map(function (r) { return r.category || 'อื่นๆ'; })));
    var box = $('catChips'); box.replaceChildren();
    ['all'].concat(cats).forEach(function (c) {
      var b = el('button', { className: 'chip', type: 'button', textContent: c === 'all' ? 'ทุกหมวด' : c.replace(/^โรคติดต่อ/, '').replace(/^โรค/, '') || c }); b.setAttribute('aria-pressed', String(c === cat));
      b.addEventListener('click', function () { cat = c; Array.prototype.forEach.call(box.children, function (x) { x.setAttribute('aria-pressed', String(x === b)); }); renderCriteria(); }); box.append(b);
    });
  }
  function openDlg(r) {
    var pages = Array.from(new Set(r.pages)).join(', ');
    $('dtitle').replaceChildren(document.createTextNode(r.title || r.short), el('small', { textContent: 'เกณฑ์สอบสวนโรค ฉบับ ' + verOf(r) + (updOf(r) ? ' · อัปเดต ' + updOf(r).d : '') + (M.effective ? ' (มีผล ' + M.effective + ')' : '') + ' · หน้า ' + pages + (r.status === 'cancelled' ? ' · สถานะในเอกสาร: ยกเลิก' : '') + (r.covers && r.covers.length > 1 ? ' · ครอบคลุม: ' + r.covers.join(', ') : '') }));
    var body = $('dbody'); body.replaceChildren();
    var share = el('button', { className: 'btn sm', type: 'button' }); share.innerHTML = icon('copy') + 'คัดลอกลิงก์';
    share.addEventListener('click', function () { var u = location.origin + location.pathname + '#/criteria?q=' + encodeURIComponent(r.short) + '&open=1'; copyText(u).then(function () { toast('คัดลอกลิงก์แล้ว'); }); });
    body.append(el('div', { className: 'acts' }, share));
    r.images.forEach(function (im) {
      var full = M.base + im.img, a = el('a', { className: 'btn sm', href: full, target: '_blank', rel: 'noopener' }); a.innerHTML = icon('ext') + 'ภาพเต็ม หน้า ' + im.page;
      body.append(a, el('img', { src: full, alt: 'ภาพเกณฑ์สอบสวนโรค ' + r.short + ' หน้า ' + im.page, loading: 'lazy', style: 'margin-top:10px' }));
    });
    body.scrollTop = 0; $('dlg').showModal();
  }
  $('dclose').addEventListener('click', function () { $('dlg').close(); });
  $('dlg').addEventListener('click', function (e) { if (e.target === $('dlg')) $('dlg').close(); });
  $('q').addEventListener('input', function () { if (M) renderCriteria(); });

  manifestP = fetch((C.manifestUrl || 'manifest.json') + '?t=' + Date.now()).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (m) {
    M = m; M.base = m.path; M.records.forEach(function (r) {
      var seen = {}; r._n = []; r._raw = [];
      r.aliases.concat([r.short]).forEach(function (a) { var n = norm(a); if (n && !seen[n]) { seen[n] = 1; r._n.push(n); r._raw.push(a); } });
    });
    $('ver').textContent = 'ฉบับที่ใช้: ' + M.label + (M.effective ? ' (มีผลตั้งแต่ ' + M.effective + ')' : '') + ' · ' + M.records.length + ' รายการ';
    var d = M.records.filter(function (r) { return /หัด \(Measles\)/.test(r.short + r.title); })[0];
    if (d) { $('demoTitle').textContent = '🔴 ' + d.title; $('demoSub').textContent = '📋 เกณฑ์สอบสวนโรค ฉบับ ' + M.label + ' · หน้า ' + d.pages[0]; var i = $('demoImg'); i.src = M.base + d.images[0].pre; i.hidden = false; }
    buildChips(); renderCriteria(); renderVerCard(); return M;
  }).catch(function () { $('meta').textContent = 'โหลดรายการไม่สำเร็จ ลองรีเฟรชหน้านี้'; $('ver').textContent = ''; });

  /* ---------- หน้าอัปเดต ---------- */
  function renderVerCard() {
    if (!M) return;
    $('upVer').textContent = 'เกณฑ์ฉบับ ' + M.label;
    $('upEff').textContent = M.effective ? 'มีผล ' + M.effective : '';
    $('upCount').textContent = M.records.length + ' รายการ · ' + Array.from(new Set(M.records.map(function(r){return r.category||'อื่นๆ';}))).length + ' หมวดหมู่';
  }
  function renderUpdates(list) {
    var body = $('upBody'); body.replaceChildren();
    if (!list || !list.length) {
      body.append(el('p', { className: 'empty', textContent: 'ยังไม่มีอัปเดตรายโรค เมื่อผู้ดูแลกรอกข้อมูลในชีท "อัปเดตรายโรค" ข้อมูลจะแสดงที่นี่' }));
      return;
    }
    list.forEach(function (u) {
      var d = el('details');
      var sm = el('summary');
      var emoji = u.emoji || '📋';
      sm.innerHTML = emoji + ' ' + u.n;
      var dateTag = el('small', { textContent: u.d, style: 'margin-left:auto;white-space:nowrap;color:var(--mu);font-weight:400' });
      sm.append(dateTag);
      d.append(sm);
      d.append(el('p', { textContent: u.note || 'อัปเดตเกณฑ์สอบสวนโรคนี้ตามฉบับล่าสุด' }));
      body.append(d);
    });
  }

  /* ---------- คัดลอกคำสั่ง ---------- */
  document.querySelectorAll('[data-copy]').forEach(function (b) { b.addEventListener('click', function () { copyText(b.dataset.copy).then(function () { toast('คัดลอก ' + b.dataset.copy + ' แล้ว'); }); }); });

  /* ---------- เริ่มต้น ---------- */
  loadPublic();
  var h = parseHash(); go(h.i, false); history.replaceState(null, '', '#/' + PAGES[h.i] + (h.qs.toString() ? '?' + h.qs.toString() : ''));
  if (h.qs.get('q')) { $('q').value = h.qs.get('q'); manifestP.then(function () { if (!M) return; renderCriteria(); if (h.qs.get('open')) { var f = search($('q').value); if (f.length) openDlg(f[0]); } }); }
})();
