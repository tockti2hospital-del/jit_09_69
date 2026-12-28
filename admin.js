/* ระบบหลังบ้าน CDC@Criteria: จัดการหน่วยงาน / ผู้ยื่นขอใช้บอท
 * คุยกับ Apps Script ผ่าน POST (text/plain เพื่อเลี่ยง CORS) {action:'admin', op, token, ...}
 * token เก็บใน sessionStorage (ปิดแท็บแล้วหายเอง) ไม่เก็บรหัสผ่าน */
(function () {
  var C = window.CONFIG || {};
  var KEY = 'cdc_admin_token';
  var ST = { p: 'รอตรวจสอบ', a: 'เปิดใช้', o: 'ปิด' };
  var token = '', ITEMS = [], META = {}, filter = 'all', editing = null;
  var target = decodeURIComponent((location.hash.match(/^#a=([\w%-]+)$/) || [])[1] || '');  // มาจากปุ่มในแจ้งเตือน LINE

  document.querySelectorAll('.brandName').forEach(function (e) { e.textContent = C.botName || e.textContent; });
  try { token = sessionStorage.getItem(KEY) || ''; } catch (e) {}

  function api(body) {
    body.action = 'admin';
    if (body.op !== 'login') body.token = token;
    return fetch(C.apiUrl, { method: 'POST', body: JSON.stringify(body) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d && d.auth === false) { logout(d.message); throw new Error('auth'); }
        return d;
      });
  }
  function setToken(t) { token = t || ''; try { t ? sessionStorage.setItem(KEY, t) : sessionStorage.removeItem(KEY); } catch (e) {} }
  function showMsg(id, txt) { var m = $(id); m.textContent = txt || ''; m.hidden = !txt; }

  /* ---------- ล็อกอิน ---------- */
  function showLogin(msg) {
    $('app').hidden = true; $('loginForm').hidden = false; showMsg('loginMsg', msg);
    try { if (!$('em').value) $('em').value = localStorage.getItem('cdc_admin_email') || ''; } catch (e) {}
    setTimeout(function () { ($('em').value ? $('pw') : $('em')).focus(); }, 50);
  }
  function logout(msg) { setToken(''); showLogin(msg || ''); }
  $('loginForm').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var pw = $('pw').value, em = $('em').value.trim(), btn = $('loginBtn');
    if (!pw || !em) return;
    try { localStorage.setItem('cdc_admin_email', em); } catch (e) {}
    btn.disabled = true; btn.textContent = 'กำลังตรวจสอบ…'; showMsg('loginMsg', '');
    api({ op: 'login', email: em, password: pw }).then(function (d) {
      if (!d.ok) { showMsg('loginMsg', d.message || 'เข้าสู่ระบบไม่สำเร็จ'); return; }
      $('pw').value = ''; setToken(d.token); start();
    }).catch(function (e) { if (e.message !== 'auth') showMsg('loginMsg', 'เชื่อมต่อไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่'); })
      .then(function () { btn.disabled = false; btn.textContent = 'เข้าสู่ระบบ'; });
  });
  $('logoutBtn').addEventListener('click', function () {
    api({ op: 'logout' }).catch(function () {}); logout('ออกจากระบบแล้ว');
  });

  /* ---------- รายการ ---------- */
  function start() { $('loginForm').hidden = true; $('app').hidden = false; load(); }
  function load() {
    $('list').replaceChildren(el('li', { className: 'empty2', textContent: 'กำลังโหลด…' }));
    api({ op: 'list' }).then(function (d) {
      if (!d.ok) { $('list').replaceChildren(el('li', { className: 'empty2', textContent: d.message || 'โหลดไม่สำเร็จ' })); return; }
      ITEMS = d.items || []; META = d;
      $('lastLoad').textContent = 'โหลดล่าสุด ' + d.at + ' · โค้ดบอท v' + (d.version || '?');
      render(); setBadge(); goTarget();
    }).catch(function (e) {
      if (e.message !== 'auth') $('list').replaceChildren(el('li', { className: 'empty2', textContent: 'เชื่อมต่อไม่ได้ ลองกด “โหลดใหม่”' }));
    });
  }
  /** เลื่อนไปที่ใบสมัครที่กดมาจากแจ้งเตือน LINE (ครั้งเดียว) */
  function goTarget() {
    if (!target) return;
    var gid = target; target = ''; history.replaceState(null, '', location.pathname + location.search);
    filter = 'all'; $('q').value = ''; render();
    var li = Array.prototype.filter.call($('list').children, function (x) { return x.dataset.gid === gid; })[0];
    if (!li) { toast('ไม่พบใบสมัครนี้ อาจถูกลบไปแล้ว'); return; }
    li.classList.add('hit'); li.scrollIntoView({ block: 'center' });
  }
  window.addEventListener('hashchange', function () {
    var m = location.hash.match(/^#a=([\w%-]+)$/); if (!m) return;
    target = decodeURIComponent(m[1]); if (token && !$('app').hidden) load();
  });
  $('reloadBtn').addEventListener('click', load);
  $('q').addEventListener('input', render);

  function isPerson(it) { return /^U[0-9a-f]{32}$/.test(it.gid || ''); }  // userId = แชตส่วนตัว (รายบุคคล)
  function stClass(s) { return s === ST.a ? 'a' : s === ST.o ? 'o' : 'p'; }
  function chips() {
    var n = { all: ITEMS.length }; [ST.p, ST.a, ST.o].forEach(function (s) { n[s] = 0; });
    ITEMS.forEach(function (it) { n[it.status] = (n[it.status] || 0) + 1; });
    var box = $('stChips'); box.replaceChildren();
    [['all', 'ทั้งหมด'], [ST.p, ST.p], [ST.a, ST.a], [ST.o, ST.o]].forEach(function (c) {
      var b = el('button', { className: 'chip', type: 'button', textContent: c[1] + ' ' + (n[c[0]] || 0) });
      b.setAttribute('aria-pressed', String(filter === c[0]));
      b.addEventListener('click', function () { filter = c[0]; render(); });
      box.append(b);
    });
  }
  function norm(s) { return String(s || '').toLowerCase().replace(/\s+/g, ''); }
  function render() {
    chips();
    var q = norm($('q').value), box = $('list'); box.replaceChildren();
    var list = ITEMS.filter(function (it) {
      if (filter !== 'all' && it.status !== filter) return false;
      if (!q) return true;
      return norm([it.org, it.province, it.district, it.name, it.contact, it.gid, it.type, it.note, isPerson(it) ? 'แชตส่วนตัว' : 'กลุ่ม'].join(' ')).indexOf(q) >= 0;
    });
    // รอตรวจสอบขึ้นก่อน แล้วเรียงเวลาใหม่ไปเก่า
    list.sort(function (a, b) {
      var pa = a.status === ST.p ? 0 : 1, pb = b.status === ST.p ? 0 : 1;
      return (pa - pb) || String(b.time).localeCompare(String(a.time));
    });
    if (!list.length) { box.append(el('li', { className: 'empty2', textContent: ITEMS.length ? 'ไม่พบรายการที่ตรงกับตัวกรอง' : 'ยังไม่มีกลุ่มที่ลงทะเบียน' })); return; }
    list.forEach(function (it) { box.append(card(it)); });
  }

  function card(it) {
    var li = el('li', { className: 'glass ait' }); li.dataset.gid = it.gid;
    var top = el('div', { className: 'ah' },
      el('div', { className: 'an', textContent: (isPerson(it) ? '👤 ' + (it.name ? it.name + ' · ' : '') : '') + (it.org || '(ยังไม่กรอกฟอร์ม)') }),
      el('span', { className: 'st ' + stClass(it.status), textContent: it.status || ST.p }));
    var meta = el('div', { className: 'am' });
    var place = [it.type, [it.district ? 'อ.' + it.district : '', it.province ? 'จ.' + it.province : ''].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
    if (isPerson(it)) meta.append(el('div', { textContent: 'ขอใช้ในแชตส่วนตัว (รายบุคคล)' }));
    if (place) meta.append(el('div', { textContent: place }));
    if (it.name || it.contact) {
      var who = el('div'); who.append(el('b', { textContent: it.name || '-' }));
      if (it.position) who.append(' (' + it.position + ')');
      if (it.contact) who.append(' · ' + it.contact);
      if (it.size) who.append(' · สมาชิก ~' + it.size + ' คน');
      meta.append(who);
    }
    if (META.notifyId === it.gid) meta.append(el('div', { textContent: '🔔 รับแจ้งเตือนใบสมัครใหม่ทาง LINE' }));
    if (it.note) meta.append(el('div', { textContent: 'หมายเหตุ: ' + it.note }));
    meta.append(el('div', { textContent: 'ยื่นเมื่อ ' + (it.time || '-') }));
    meta.append(el('div', { className: 'gid', textContent: it.gid }));

    var acts = el('div', { className: 'acts' });
    if (it.status !== ST.a) acts.append(actBtn('เปิดใช้', 'primary', function () { quick(it, ST.a); }));
    if (it.status !== ST.o) acts.append(actBtn(it.status === ST.a ? 'ปิดการใช้งาน' : 'ไม่อนุมัติ (ปิด)', '', function () { quick(it, ST.o); }));
    if (it.status === ST.o) acts.append(actBtn('กลับเป็นรอตรวจสอบ', '', function () { quick(it, ST.p); }));
    var isN = META.notifyId === it.gid;
    if (isPerson(it) && (isN || it.status === ST.a)) acts.append(actBtn(isN ? '🔔 หยุดแจ้งเตือน LINE' : '🔔 รับแจ้งเตือน LINE', '', function () { return setNotify(it, !isN); }));
    acts.append(actBtn('แก้ไข', '', function () { openEdit(it); }));
    acts.append(actBtn('ลบ', 'danger', function () { del(it); }));
    li.append(top, meta, acts);
    return li;
  }
  function actBtn(txt, cls, fn) {
    var b = el('button', { className: 'btn sm ' + cls, type: 'button', textContent: txt });
    b.addEventListener('click', function () { if (b.disabled) return; b.disabled = true; Promise.resolve(fn()).then(function () { b.disabled = false; }); });
    return b;
  }

  function save(it, f) {
    return api({ op: 'save', row: it.row, gid: it.gid, f: f }).then(function (d) {
      if (!d.ok) { toast(d.message || 'บันทึกไม่สำเร็จ'); if (/โหลดใหม่/.test(d.message || '')) load(); return false; }
      for (var i = 0; i < ITEMS.length; i++) if (ITEMS[i].row === it.row && ITEMS[i].gid === it.gid) ITEMS[i] = d.item;
      render(); return true;
    }).catch(function (e) { if (e.message !== 'auth') toast('เชื่อมต่อไม่ได้ ลองใหม่'); return false; });
  }
  function fields(it) {
    var f = {}; ['status', 'type', 'org', 'province', 'district', 'name', 'position', 'contact', 'size', 'note'].forEach(function (k) { f[k] = it[k] || ''; });
    return f;
  }
  function quick(it, status) {
    var f = fields(it); f.status = status;
    return save(it, f).then(function (ok) { if (ok) toast((isPerson(it) ? it.name || 'ผู้ใช้รายนี้' : it.org || 'กลุ่มนี้') + ' → ' + status); });
  }
  function setNotify(it, on) {
    return api({ op: 'notify', gid: it.gid, on: on }).then(function (d) {
      if (!d.ok) { toast(d.message || 'ตั้งค่าไม่สำเร็จ'); return; }
      META.notifyId = d.notifyId; render(); toast(on ? 'ส่งข้อความทดสอบเข้า LINE แล้ว' : 'หยุดแจ้งเตือนใน LINE แล้ว');
    }).catch(function (e) { if (e.message !== 'auth') toast('เชื่อมต่อไม่ได้ ลองใหม่'); });
  }
  function del(it) {
    var name = (isPerson(it) && it.name) || it.org || it.gid;
    if (!confirm('ลบ “' + name + '” ออกจากทะเบียน?\n\nลบแล้วกู้คืนไม่ได้ และ' + (isPerson(it) ? 'ผู้ใช้รายนี้' : 'กลุ่มนี้') + 'จะใช้บอทไม่ได้จนกว่าจะลงทะเบียนใหม่\n(ถ้าแค่ต้องการหยุดใช้ชั่วคราว ให้กด “ปิดการใช้งาน” แทน)')) return;
    return api({ op: 'delete', row: it.row, gid: it.gid }).then(function (d) {
      if (!d.ok) { toast(d.message || 'ลบไม่สำเร็จ'); load(); return; }
      toast('ลบ ' + name + ' แล้ว'); load();  // โหลดใหม่ เพราะเลขแถวในชีทเลื่อน
    }).catch(function (e) { if (e.message !== 'auth') toast('เชื่อมต่อไม่ได้ ลองใหม่'); });
  }

  /* ---------- แก้ไข ---------- */
  function fillSelect(sel, opts, val, blank) {
    sel.replaceChildren();
    if (blank) sel.append(el('option', { value: '', textContent: blank }));
    opts.forEach(function (o) { sel.append(el('option', { value: o, textContent: o })); });
    if (val && opts.indexOf(val) < 0) sel.append(el('option', { value: val, textContent: val }));
    sel.value = val || '';
  }
  function openEdit(it) {
    editing = it; showMsg('editMsg', '');
    $('eGid').textContent = (isPerson(it) ? 'รหัสผู้ใช้ ' : 'รหัสกลุ่ม ') + it.gid + ' · แถว ' + it.row + ' ในชีท';
    fillSelect($('eStatus'), META.statuses || [ST.p, ST.a, ST.o], it.status);
    fillSelect($('eType'), META.orgTypes || [], it.type, '— ไม่ระบุ —');
    fillSelect($('eProv'), META.provinces || [], it.province, '— ไม่ระบุ —');
    $('eOrg').value = it.org; $('eDist').value = it.district; $('eName').value = it.name; $('ePos').value = it.position;
    $('eTel').value = it.contact; $('eSize').value = it.size; $('eNote').value = it.note;
    $('edit').showModal();
  }
  $('editCancel').addEventListener('click', function () { $('edit').close(); });
  $('editForm').addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (!editing) return;
    var f = {}, form = $('editForm');
    ['status', 'type', 'org', 'province', 'district', 'name', 'position', 'contact', 'size', 'note'].forEach(function (k) { f[k] = form.elements[k].value; });
    var btn = $('editSave'); btn.disabled = true; btn.textContent = 'กำลังบันทึก…';
    save(editing, f).then(function (ok) {
      btn.disabled = false; btn.textContent = 'บันทึก';
      if (ok) { $('edit').close(); toast('บันทึกแล้ว'); } else showMsg('editMsg', 'บันทึกไม่สำเร็จ ดูข้อความแจ้งเตือนแล้วลองใหม่');
    });
  });

  /* ---------- ตัวเลขบนไอคอนแอป (จำนวนที่รอตรวจสอบ) ----------
   * iPhone: ต้องเพิ่มหน้านี้ลงหน้าจอโฮม แล้วกด "เปิดตัวเลขบนไอคอน" (อนุญาตการแจ้งเตือน) ครั้งเดียว
   * ตัวเลขอัปเดตทุกครั้งที่เปิดหรือโหลดหน้านี้ใหม่ */
  function pendingCount() { return ITEMS.filter(function (it) { return (it.status || ST.p) === ST.p; }).length; }
  function setBadge() {
    var n = pendingCount();
    document.title = (n ? '(' + n + ') ' : '') + 'หลังบ้าน · CDC@Criteria';
    if (!('setAppBadge' in navigator)) return;
    var needPerm = window.Notification && Notification.permission !== 'granted';
    $('badgeBtn').hidden = !needPerm;
    try { (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(function () {}); } catch (e) {}
  }
  $('badgeBtn').addEventListener('click', function () {
    if (!window.Notification) { toast('อุปกรณ์นี้ไม่รองรับ'); return; }
    Notification.requestPermission().then(function (p) {
      if (p === 'granted') { toast('เปิดตัวเลขบนไอคอนแล้ว'); setBadge(); }
      else toast('ยังไม่ได้อนุญาต เปิดได้ที่ การตั้งค่า > การแจ้งเตือน');
    });
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && token && !$('app').hidden) load(); });

  if (!C.apiUrl) { showLogin('ยังไม่ได้ตั้ง apiUrl ใน config.js'); return; }
  if (token) start(); else showLogin('');
})();
