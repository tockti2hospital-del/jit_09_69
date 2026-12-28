(function () {
  var C = window.CONFIG || {};
  var PROVINCES = ['กรุงเทพมหานคร','กระบี่','กาญจนบุรี','กาฬสินธุ์','กำแพงเพชร','ขอนแก่น','จันทบุรี','ฉะเชิงเทรา','ชลบุรี','ชัยนาท','ชัยภูมิ','ชุมพร','เชียงราย','เชียงใหม่','ตรัง','ตราด','ตาก','นครนายก','นครปฐม','นครพนม','นครราชสีมา','นครศรีธรรมราช','นครสวรรค์','นนทบุรี','นราธิวาส','น่าน','บึงกาฬ','บุรีรัมย์','ปทุมธานี','ประจวบคีรีขันธ์','ปราจีนบุรี','ปัตตานี','พระนครศรีอยุธยา','พะเยา','พังงา','พัทลุง','พิจิตร','พิษณุโลก','เพชรบุรี','เพชรบูรณ์','แพร่','ภูเก็ต','มหาสารคาม','มุกดาหาร','แม่ฮ่องสอน','ยโสธร','ยะลา','ร้อยเอ็ด','ระนอง','ระยอง','ราชบุรี','ลพบุรี','ลำปาง','ลำพูน','เลย','ศรีสะเกษ','สกลนคร','สงขลา','สตูล','สมุทรปราการ','สมุทรสงคราม','สมุทรสาคร','สระแก้ว','สระบุรี','สิงห์บุรี','สุโขทัย','สุพรรณบุรี','สุราษฎร์ธานี','สุรินทร์','หนองคาย','หนองบัวลำภู','อ่างทอง','อำนาจเจริญ','อุดรธานี','อุตรดิตถ์','อุทัยธานี','อุบลราชธานี'];
  var NAMES = ['หน่วยงาน', 'ผู้ติดต่อ', 'ยืนยัน'];
  document.querySelectorAll('.brandName').forEach(function (e) { e.textContent = C.botName || e.textContent; });
  var sel = $('province'); PROVINCES.forEach(function (p) { sel.append(el('option', { textContent: p })); });
  var g = new URLSearchParams(location.search).get('g') || '';
  if (!g) { $('noG').hidden = false; return; }
  if (/^U[0-9a-f]{32}$/.test(g)) {  // userId = ขอใช้ในแชตส่วนตัว (รายบุคคล) ไม่ขึ้นรายชื่อสาธารณะ
    $('regTitle').textContent = 'ขอใช้งานในแชตส่วนตัว';
    document.querySelector('label[for=name]').textContent = 'ชื่อ-สกุล';
    $('sizeF').hidden = true;
    $('consentTx').textContent = 'ยินยอมให้เก็บชื่อ หน่วยงาน และช่องทางติดต่อ เพื่อให้ผู้ดูแลตรวจสอบสิทธิ์และประสานงาน (ไม่แสดงในรายชื่อสาธารณะ)';
    $('doneTx').textContent = 'ผู้ดูแลจะตรวจสอบให้ กลับไปที่แชตกับบอทแล้วแตะ “เช็กสถานะ” ถ้าอนุมัติแล้วเมนูเลือกโรคจะขึ้นทันที';
    $('doneLink').hidden = true;
  }
  $('form').hidden = false;
  var step = 0, f = $('form'), v = function (n) { return f.elements[n].value.trim(); };

  function fieldErr(input, msg) {
    var er = input.closest('.f').querySelector('.er'); if (er) { er.textContent = msg || ''; er.hidden = !msg; }
    input.setAttribute('aria-invalid', String(!!msg));
  }
  function validate(s) {
    var bad = null;
    function chk(n, ok, msg) { var el_ = f.elements[n]; fieldErr(el_, ok ? '' : msg); if (!ok && !bad) bad = el_; }
    if (s === 0) { chk('type', !!v('type'), 'กรุณาเลือกประเภทหน่วยงาน'); chk('org', v('org').length >= 3, 'กรุณากรอกชื่อหน่วยงาน'); chk('province', !!v('province'), 'กรุณาเลือกจังหวัด'); }
    if (s === 1) { chk('name', v('name').length >= 2, 'กรุณากรอกชื่อผู้ติดต่อ'); chk('contact', v('contact').length >= 5, 'กรุณากรอกเบอร์โทรหรือ LINE ID'); }
    if (s === 2) { var ok = f.elements.consent.checked; $('consentEr').textContent = ok ? '' : 'กรุณาติ๊กยินยอมก่อนส่ง'; $('consentEr').hidden = ok; if (!ok) bad = f.elements.consent; }
    if (bad) bad.focus();
    return !bad;
  }
  function show(n) {
    step = n;
    document.querySelectorAll('.step-pane').forEach(function (p) { p.hidden = Number(p.dataset.s) !== n; });
    document.querySelectorAll('.prog i').forEach(function (i, k) { i.classList.toggle('on', k <= n); });
    $('stepName').textContent = 'ขั้นที่ ' + (n + 1) + ' จาก 3 · ' + NAMES[n];
    $('back').hidden = n === 0;
    $('next').innerHTML = (n === 2 ? 'ส่งใบสมัคร' : 'ถัดไป' + icon('arrow'));
    $('msg').hidden = true;
    if (n === 2) {
      var rows = [['ประเภท', v('type')], ['หน่วยงาน', v('org')], ['จังหวัด', v('province') + (v('district') ? ' · อ.' + v('district').replace(/^(อำเภอ|อ\.)\s*/, '') : '')], ['ผู้ติดต่อ', v('name') + (v('position') ? ' (' + v('position') + ')' : '')], ['ช่องทางติดต่อ', v('contact')]];
      $('sum').replaceChildren.apply($('sum'), rows.map(function (r) { return el('div', {}, el('span', { textContent: r[0] }), el('b', { textContent: r[1] })); }));
    }
    window.scrollTo(0, 0); var w = document.querySelector('.regwrap'); if (w) w.scrollTop = 0;
  }
  $('back').addEventListener('click', function () { show(step - 1); });
  f.addEventListener('input', function (e) { if (e.target.closest('.f')) fieldErr(e.target, ''); });

  f.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (!validate(step)) return;
    if (step < 2) { show(step + 1); return; }
    if (!C.apiUrl) { var m = $('msg'); m.textContent = 'ยังไม่ได้ตั้งค่าระบบ กรุณาติดต่อผู้ดูแล'; m.hidden = false; return; }
    var btn = $('next'); btn.disabled = true; btn.textContent = 'กำลังส่ง…'; $('msg').hidden = true;
    var body = { action: 'register', g: g, type: v('type'), org: v('org'), province: v('province'), district: v('district'), name: v('name'),
      position: v('position'), contact: v('contact'), size: v('size'), consent: true, website: v('website') };
    fetch(C.apiUrl, { method: 'POST', body: JSON.stringify(body) }).then(function (r) { return r.json(); }).then(function (d) {
      if (d.ok) { f.hidden = true; $('done').hidden = false; window.scrollTo(0, 0); }
      else { var m = $('msg'); m.textContent = d.message || 'ส่งไม่สำเร็จ ลองใหม่อีกครั้ง'; m.hidden = false; }
    }).catch(function () { var m = $('msg'); m.textContent = 'ส่งไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง'; m.hidden = false; })
      .then(function () { btn.disabled = false; btn.innerHTML = 'ส่งใบสมัคร'; });
  });
})();
