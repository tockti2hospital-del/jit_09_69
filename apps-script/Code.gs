/**
 * บอท LINE แสดงภาพเกณฑ์สอบสวนโรค (Google Apps Script)
 *
 * ตั้งค่าที่ Project Settings > Script properties:
 *   LINE_TOKEN      Channel access token (long-lived)
 *   BASE_URL        เช่น https://ชื่อผู้ใช้.github.io/ชื่อrepo/   (ต้องลงท้าย /)
 *   SECRET          รหัสลับ (สุ่มเอง) ต่อท้าย webhook เป็น ?key=รหัส
 *   ALLOWED_GROUPS  (ตัวสำรอง) groupId ที่อนุญาต คั่นด้วยจุลภาค ใช้เฉพาะกลุ่มที่ยังไม่มีแถวใน Sheet
 *   ALLOWED_USERS   (ตัวสำรอง) userId ที่อนุญาตให้ใช้แชตส่วนตัว คั่นด้วยจุลภาค ใช้เฉพาะคนที่ยังไม่มีแถวใน Sheet
 *   SHEET_ID        สร้างให้อัตโนมัติเมื่อรันฟังก์ชัน setup() (ทะเบียนกลุ่มอยู่ใน Google Sheet)
 *   REG_URL         (ไม่บังคับ) ลิงก์หน้าลงทะเบียนที่จะส่งเข้ากลุ่ม ถ้าไม่ตั้งจะใช้ฟอร์มพื้นฐานของ Apps Script
 *   ADMIN_EMAIL     (ไม่บังคับ) อีเมลรับแจ้งเตือนใบสมัครใหม่ ถ้าไม่ตั้งจะส่งถึงเจ้าของสคริปต์
 *   ADMIN_LINE_ID   (ไม่บังคับ) userId ผู้รับแจ้งเตือนใบสมัครใน LINE ตั้งจากปุ่มในหลังบ้านได้
 *   ADMIN_PASSWORD  รหัสผ่านเข้าระบบหลังบ้าน (admin.html) ตั้งที่นี่เท่านั้น ห้ามเขียนในโค้ด
 *                   (ถ้าตั้ง ADMIN_EMAIL ไว้ ตอนล็อกอินต้องใส่อีเมลนี้ด้วย)
 *
 * วิธีอนุมัติ: ระบบหลังบ้าน admin.html หรือเปิด Google Sheet > คอลัมน์ "สถานะ" > เลือก "เปิดใช้"
 *
 * เมนูล่างจอในแชตส่วนตัว (ต่างกันตามสถานะ ลงทะเบียน/รอตรวจสอบ/พร้อมใช้): รัน setupRichMenu() 1 ครั้งใน editor
 *
 * เวอร์ชัน 2.5.0 (29 ธ.ค. 2569): เดาชื่อโรคที่พิมพ์ผิด (มั่นใจส่งภาพเลย ไม่ชัดมีปุ่มให้เลือก)
 * เวอร์ชัน 2.4.1 (28 ธ.ค. 2569): เพิ่มปุ่มหน้าเว็บในเมนูล่างจอ (ต้องรัน setupRichMenu() ใหม่)
 * เวอร์ชัน 2.4.0 (28 ธ.ค. 2569): แจ้งเตือนใบสมัครใหม่เข้า LINE ของผู้ดูแล พร้อมปุ่มอนุมัติ (อีเมลยังส่งเหมือนเดิม)
 * เวอร์ชัน 2.3.0 (28 ธ.ค. 2569): แชตส่วนตัวแตะเมนูเลือกหมวด/โรคได้ (รายบุคคลต้องขอใช้และได้รับอนุมัติก่อน)
 * เวอร์ชัน 2.2.1 (20 ธ.ค. 2569): ล็อกอินหลังบ้านด้วยอีเมล + รหัสผ่าน
 * เวอร์ชัน 2.2.0 (19 ธ.ค. 2569): ระบบหลังบ้าน (จัดการหน่วยงาน) + แท็บ "อัปเดตรายโรค" + ชื่อ CDC@Criteria
 */

var MANIFEST_TTL_SEC = 300;
var MAX_QUICK_REPLIES = 13;
var BOT_NAME = 'CDC@Criteria';
var CODE_VERSION = '2.5.0';

function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function out_(s) { return ContentService.createTextOutput(s); }
function csv_(s) { return String(s || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean); }

// ---------------------------------------------------------------- ทะเบียนกลุ่ม (Google Sheet)
var SHEET_NAME = 'ทะเบียนกลุ่ม';
var ST_PENDING = 'รอตรวจสอบ', ST_ACTIVE = 'เปิดใช้', ST_OFF = 'ปิด';
var ORG_TYPES = ['โรงพยาบาล', 'สำนักงานสาธารณสุขอำเภอ', 'สำนักงานสาธารณสุขจังหวัด', 'รพ.สต.', 'อื่นๆ'];
var HEADERS = ['เวลาที่ยื่น', 'รหัสกลุ่ม', 'สถานะ', 'ประเภทหน่วยงาน', 'ชื่อหน่วยงาน', 'จังหวัด', 'อำเภอ',
  'ชื่อผู้ติดต่อ', 'ตำแหน่ง', 'เบอร์โทร/LINE ID', 'จำนวนสมาชิกโดยประมาณ', 'หมายเหตุผู้ดูแล'];
var NCOL = 12;
var PROVINCES = ['กรุงเทพมหานคร', 'กระบี่', 'กาญจนบุรี', 'กาฬสินธุ์', 'กำแพงเพชร', 'ขอนแก่น', 'จันทบุรี', 'ฉะเชิงเทรา', 'ชลบุรี', 'ชัยนาท', 'ชัยภูมิ', 'ชุมพร', 'เชียงราย', 'เชียงใหม่', 'ตรัง', 'ตราด', 'ตาก', 'นครนายก', 'นครปฐม', 'นครพนม', 'นครราชสีมา', 'นครศรีธรรมราช', 'นครสวรรค์', 'นนทบุรี', 'นราธิวาส', 'น่าน', 'บึงกาฬ', 'บุรีรัมย์', 'ปทุมธานี', 'ประจวบคีรีขันธ์', 'ปราจีนบุรี', 'ปัตตานี', 'พระนครศรีอยุธยา', 'พะเยา', 'พังงา', 'พัทลุง', 'พิจิตร', 'พิษณุโลก', 'เพชรบุรี', 'เพชรบูรณ์', 'แพร่', 'ภูเก็ต', 'มหาสารคาม', 'มุกดาหาร', 'แม่ฮ่องสอน', 'ยโสธร', 'ยะลา', 'ร้อยเอ็ด', 'ระนอง', 'ระยอง', 'ราชบุรี', 'ลพบุรี', 'ลำปาง', 'ลำพูน', 'เลย', 'ศรีสะเกษ', 'สกลนคร', 'สงขลา', 'สตูล', 'สมุทรปราการ', 'สมุทรสงคราม', 'สมุทรสาคร', 'สระแก้ว', 'สระบุรี', 'สิงห์บุรี', 'สุโขทัย', 'สุพรรณบุรี', 'สุราษฎร์ธานี', 'สุรินทร์', 'หนองคาย', 'หนองบัวลำภู', 'อ่างทอง', 'อำนาจเจริญ', 'อุดรธานี', 'อุตรดิตถ์', 'อุทัยธานี', 'อุบลราชธานี'];

function sheet_() {
  var id = prop_('SHEET_ID');
  if (!id) return null;
  var ss = SpreadsheetApp.openById(id);
  return ss.getSheetByName(SHEET_NAME) || ss.getSheets()[0];
}
function nowStr_() { return Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm'); }
function clearCache_() { var c = CacheService.getScriptCache(); c.remove('reg'); c.remove('pub'); }

/** อ่านทุกแถว คืน null ถ้ายังไม่ได้ตั้ง SHEET_ID */
function rows_() {
  var sh = sheet_();
  if (!sh) return null;
  var n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, NCOL).getValues().map(function (v, i) { return { row: i + 2, v: v }; });
}
function findRow_(rs, gid) {
  for (var i = 0; i < rs.length; i++) if (String(rs[i].v[1]).trim() === gid) return rs[i];
  return null;
}
function writeRow_(sh, row, vals) {
  var rg = sh.getRange(row, 1, 1, NCOL);
  rg.setNumberFormat('@');  // เก็บเป็นข้อความทั้งหมด (กันเลข 0 หน้าเบอร์โทรหาย และกันสูตร)
  rg.setValues([vals]);
}

/** แผนที่ groupId -> สถานะ (แคช 60 วินาที) คืน null ถ้าใช้ Sheet ไม่ได้ */
function registry_() {
  var cache = CacheService.getScriptCache(), s = cache.get('reg');
  if (s) return JSON.parse(s);
  var rs;
  try { rs = rows_(); } catch (err) { console.error('อ่าน Sheet ไม่ได้: ' + err); return null; }
  if (!rs) return null;
  var map = {};
  rs.forEach(function (r) { var g = String(r.v[1]).trim(); if (g) map[g] = String(r.v[2]).trim(); });
  cache.put('reg', JSON.stringify(map), 60);
  return map;
}

/** รหัสในทะเบียนเป็นของรายบุคคล (userId ขึ้นต้น U) ไม่ใช่กลุ่ม (C) หรือห้อง (R) */
function isUserId_(id) { return /^U[0-9a-f]{32}$/.test(String(id || '').trim()); }

function isAllowed_(gid, uid) {
  var reg = registry_();
  if (gid) {
    if (reg && reg[gid]) return reg[gid] === ST_ACTIVE;  // มีแถวใน Sheet: ยึดสถานะใน Sheet
    return csv_(prop_('ALLOWED_GROUPS')).indexOf(gid) >= 0;  // ไม่มีแถว: ใช้รายการสำรอง
  }
  if (!uid) return false;
  if (reg && reg[uid]) return reg[uid] === ST_ACTIVE;
  return csv_(prop_('ALLOWED_USERS')).indexOf(uid) >= 0;
}

/** บันทึกกลุ่ม (หรือ userId ของแชตส่วนตัว) ลง Sheet เป็น "รอตรวจสอบ" ถ้ายังไม่มี คืน {status, org} หรือ null ถ้าระบบ Sheet ยังไม่พร้อม */
function upsertPending_(gid) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var rs = rows_();
    if (rs === null) return null;
    var f = findRow_(rs, gid);
    if (f) return { status: String(f.v[2]).trim(), org: String(f.v[4]).trim() };
    var sh = sheet_();
    writeRow_(sh, sh.getLastRow() + 1, [nowStr_(), gid, ST_PENDING, '', '', '', '', '', '', '', '', isUserId_(gid) ? 'แชตส่วนตัว ยังไม่กรอกฟอร์ม' : 'บอทเข้ากลุ่มแล้ว ยังไม่กรอกฟอร์ม']);
    clearCache_();
    return { status: ST_PENDING, org: '' };
  } finally { lock.releaseLock(); }
}

function regLink_(gid) {
  var base = prop_('REG_URL') || (ScriptApp.getService().getUrl() + '?page=register');
  return base + (base.indexOf('?') >= 0 ? '&' : '?') + 'g=' + encodeURIComponent(gid);
}

function provinceOf_(s) {
  s = String(s || '').replace(/^\s*(จังหวัด|จ\.)\s*/, '').trim();
  if (s === 'กรุงเทพ' || s === 'กทม.' || s === 'กทม') s = 'กรุงเทพมหานคร';
  return PROVINCES.indexOf(s) >= 0 ? s : '';
}

/** รับใบสมัคร (เรียกจากฟอร์มของ Apps Script หรือจากหน้าเว็บผ่าน doPost) */
function register_(f) {
  f = f || {};
  if (f.website) return { ok: true, message: 'ok' };  // ช่องล่อบอท (honeypot) คนจริงไม่เห็น
  function clean(s, n) { return String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n); }
  var gid = clean(f.g, 80);
  var type = clean(f.type, 60), org = clean(f.org, 120), dist = clean(f.district, 60);
  var name = clean(f.name, 80), pos = clean(f.position, 80), tel = clean(f.contact, 60), size = clean(f.size, 10);
  var prov = provinceOf_(f.province);
  var person = isUserId_(gid), who = person ? 'บัญชีนี้' : 'กลุ่มนี้';
  if (!gid) return { ok: false, message: 'ลิงก์ไม่ถูกต้อง กรุณากดลิงก์จากข้อความของบอทอีกครั้ง' };
  if (ORG_TYPES.indexOf(type) < 0) return { ok: false, message: 'กรุณาเลือกประเภทหน่วยงาน' };
  if (org.length < 3) return { ok: false, message: 'กรุณากรอกชื่อหน่วยงาน' };
  if (!prov) return { ok: false, message: 'กรุณาเลือกจังหวัดจากรายการ' };
  if (name.length < 2) return { ok: false, message: 'กรุณากรอกชื่อผู้ติดต่อ' };
  if (tel.length < 5) return { ok: false, message: 'กรุณากรอกเบอร์โทรหรือ LINE ID' };
  if (!(f.consent === true || f.consent === 'true' || f.consent === 'on')) return { ok: false, message: 'กรุณาติ๊กยินยอมก่อนส่ง' };

  var cache = CacheService.getScriptCache(), rk = 'rl_' + gid;
  var tries = Number(cache.get(rk) || 0);
  if (tries >= 6) return { ok: false, message: 'ส่งบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่' };
  cache.put(rk, String(tries + 1), 600);

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var rs = rows_();
    if (rs === null) return { ok: false, message: 'ระบบลงทะเบียนยังไม่พร้อม กรุณาติดต่อผู้ดูแล' };
    var ex = findRow_(rs, gid);
    if (!ex && person) return { ok: false, message: 'ไม่พบบัญชีนี้ กรุณาเปิดแชตกับบอท ส่ง /ขอใช้ แล้วกดลิงก์ใหม่' };
    if (!ex) return { ok: false, message: 'ไม่พบกลุ่มนี้ กรุณาเชิญบอทเข้ากลุ่ม หรือพิมพ์ /ขอใช้ ในกลุ่ม แล้วกดลิงก์ใหม่' };
    var st = String(ex.v[2]).trim();
    if (st === ST_ACTIVE) return { ok: false, message: who + 'เปิดใช้งานแล้ว' };
    if (st === ST_OFF) return { ok: false, message: who + 'ถูกปิดการใช้งาน กรุณาติดต่อผู้ดูแล' };
    var isNew = !String(ex.v[4]).trim();
    writeRow_(sheet_(), ex.row, [nowStr_(), gid, ST_PENDING, type, org, prov, dist, name, pos, tel, size, String(ex.v[11] || '')]);
    clearCache_();
    notifyAdmin_(isNew, org, type, prov, name, tel, person);
  } finally { lock.releaseLock(); }
  if (person) setMenu_(gid, 'pending', true);
  if (isNew) notifyLine_(gid, org, type, prov, name, person);  // เฉพาะใบสมัครครั้งแรก (ประหยัดโควตา push) แก้ไขใบสมัครแจ้งทางอีเมลอย่างเดียว
  return { ok: true, message: 'ส่งใบสมัครเรียบร้อย ผู้ดูแลจะตรวจสอบและเปิดใช้งานให้ครับ' };
}
/** ฟอร์ม HtmlService เรียกชื่อนี้ */
function submitRegistration(f) {
  try { return register_(f); }
  catch (err) { console.error('register error: ' + (err && err.stack || err)); return { ok: false, message: 'ระบบขัดข้อง กรุณาลองใหม่อีกครั้ง' }; }
}

function notifyAdmin_(isNew, org, type, prov, name, tel, person) {
  try {
    var to = prop_('ADMIN_EMAIL') || Session.getEffectiveUser().getEmail();
    if (!to) return;
    var url = '';
    try { url = SpreadsheetApp.openById(prop_('SHEET_ID')).getUrl(); } catch (e2) {}
    MailApp.sendEmail(to, '[' + BOT_NAME + '] ใบสมัครใหม่' + (person ? ' (แชตส่วนตัว)' : '') + ': ' + (person ? name + ' · ' : '') + org,
      (isNew ? 'มีใบสมัครใหม่' : 'มีการแก้ไขใบสมัคร') + '\n\nใช้งานแบบ: ' + (person ? 'แชตส่วนตัว (รายบุคคล)' : 'กลุ่ม LINE') + '\nหน่วยงาน: ' + org + '\nประเภท: ' + type + '\nจังหวัด: ' + prov +
      '\nผู้ติดต่อ: ' + name + ' (' + tel + ')\n\nอนุมัติได้ที่ระบบหลังบ้าน (admin.html) หรือเปลี่ยนคอลัมน์ "สถานะ" ในชีทเป็น "เปิดใช้"\n' + url);
  } catch (err) { console.error('ส่งอีเมลแจ้งเตือนไม่ได้: ' + err); }
}

/** ส่งข้อความหาผู้ใช้โดยตรง (push นับในโควตารายเดือนของ LINE) */
function push_(to, messages) {
  lineApi_('post', 'https://api.line.me/v2/bot/message/push', { contentType: 'application/json', payload: JSON.stringify({ to: to, messages: messages }) });
}

/** แจ้งใบสมัครใหม่เข้า LINE ของผู้ดูแล 1 ข้อความ ถ้าส่งไม่ได้ (เช่นโควตาหมด) ไม่กระทบการลงทะเบียน และยังมีอีเมล */
function notifyLine_(gid, org, type, prov, name, person) {
  try {
    var to = prop_('ADMIN_LINE_ID').trim();
    if (!to) return;
    var kind = person ? '👤 รายบุคคล' : '👥 กลุ่ม LINE';
    function line(k, v) {
      return { type: 'box', layout: 'horizontal', spacing: 'md', contents: [{ type: 'text', text: k, size: 'sm', color: '#6B7A73', flex: 2 },
        { type: 'text', text: v || '-', size: 'sm', color: '#14241C', wrap: true, flex: 5 }] };
    }
    push_(to, [{
      type: 'flex',
      altText: trunc_('🔔 ใบสมัครใหม่ (' + kind + ') ' + org, 390),
      contents: {
        type: 'bubble',
        header: { type: 'box', layout: 'vertical', backgroundColor: '#FFF4D6', paddingAll: '14px',
          contents: [{ type: 'text', text: '🔔 ใบสมัครใหม่', weight: 'bold', color: '#7A5300', size: 'lg' },
            { type: 'text', text: kind, color: '#7A5300', size: 'sm' }] },
        body: { type: 'box', layout: 'vertical', spacing: 'md',
          contents: [{ type: 'text', text: org, weight: 'bold', wrap: true }, line('ประเภท', type), line('จังหวัด', prov), line('ผู้ติดต่อ', name)] },
        // เปิดใน Safari/Chrome แทนเบราว์เซอร์ของ LINE เพื่อให้เครื่องเติมรหัสผ่านให้ได้ ส่วน #a= คือใบสมัครที่จะเลื่อนไปหา
        footer: { type: 'box', layout: 'vertical', spacing: 'sm', contents: [{ type: 'button', style: 'primary', color: '#06C755',
          action: { type: 'postback', label: 'อนุมัติ', data: adminData_('approve', gid), displayText: trunc_('อนุมัติ ' + org, 100) } },
          { type: 'button', style: 'secondary', action: { type: 'uri', label: 'เปิดในหลังบ้าน', uri: baseUrl_() + 'admin.html?openExternalBrowser=1#a=' + encodeURIComponent(gid) } }] }
      }
    }]);
  } catch (err) { console.error('ส่งแจ้งเตือน LINE ไม่ได้: ' + err); }
}

/** ข้อมูลปุ่มของผู้ดูแล มีลายเซ็นกำกับ (คนที่รู้แค่รหัสกลุ่มหรือ SECRET ปลอมปุ่มอนุมัติไม่ได้) */
function adminSig_(op, gid) {
  var key = prop_('ADMIN_LINE_KEY');
  return key ? Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(op + '|' + gid, key)).replace(/=+$/, '') : '';
}
function adminData_(op, gid) { return 'adm=' + op + '&g=' + gid + '&t=' + adminSig_(op, gid); }

/** ปุ่มอนุมัติ/ยกเลิกอนุมัติในแชต LINE ใช้ได้เฉพาะบัญชีที่ตั้งเป็นผู้รับแจ้งเตือน ในแชตส่วนตัวเท่านั้น */
function adminAction_(uid, data) {
  var p = String(data).match(/^adm=(approve|undo)&g=(\w+)&t=([\w-]+)$/), sig = p && adminSig_(p[1], p[2]);
  if (!p || !uid || uid !== prop_('ADMIN_LINE_ID').trim() || !sig || !safeEq_(p[3], sig)) return [text_('ปุ่มนี้ใช้ไม่ได้ กรุณาจัดการในหลังบ้านครับ')];
  var gid = p[2], from = p[1] === 'approve' ? ST_PENDING : ST_ACTIVE, to = p[1] === 'approve' ? ST_ACTIVE : ST_PENDING, name, org;
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var r = findRow_(rows_() || [], gid);
    if (!r) return [text_('ไม่พบใบสมัครนี้ อาจถูกลบไปแล้วครับ')];
    var vals = r.v.map(function (x) { return String(x == null ? '' : x); }), st = vals[2].trim();
    org = vals[4].trim(); name = (isUserId_(gid) && vals[7].trim() ? vals[7].trim() + ' · ' : '') + org;
    if (st !== from) return [text_('ไม่ได้เปลี่ยนอะไรครับ ' + name + ' มีสถานะ “' + st + '” อยู่แล้ว')];
    vals[2] = to;
    writeRow_(sheet_(), r.row, vals);
    clearCache_();
  } finally { lock.releaseLock(); }
  setMenu_(gid, menuState_(to, org), true);
  if (to === ST_PENDING) return [text_('↩️ ยกเลิกแล้ว ' + name + ' กลับเป็น “' + ST_PENDING + '”')];
  var msg = text_('✅ เปิดใช้ให้ ' + name + ' แล้วครับ');
  msg.quickReply = { items: [{ type: 'action', action: { type: 'postback', label: 'ยกเลิกการอนุมัติ', data: adminData_('undo', gid), displayText: 'ยกเลิกการอนุมัติ' } }] };
  return [msg];
}

/** หลังบ้าน: ตั้ง/ยกเลิกผู้รับแจ้งเตือนใน LINE (ต้องเป็นรายบุคคลที่เปิดใช้แล้ว) ส่งข้อความทดสอบให้ก่อนบันทึก */
function adminNotify_(b) {
  var p = PropertiesService.getScriptProperties();
  if (!b.on) { p.deleteProperty('ADMIN_LINE_ID'); p.deleteProperty('ADMIN_LINE_KEY'); return { ok: true, notifyId: '' }; }
  var gid = String(b.gid || '').trim();
  if (!isUserId_(gid) || !isAllowed_('', gid)) return { ok: false, message: 'ต้องเป็นผู้ใช้รายบุคคลที่เปิดใช้แล้ว' };
  try { push_(gid, [text_('🔔 ตั้งค่าแล้ว เมื่อมีใบสมัครใหม่ บอทจะแจ้งเตือนที่แชตนี้ครับ')]); }
  catch (err) { console.error('ทดสอบแจ้งเตือนไม่ได้: ' + err); return { ok: false, message: 'ส่งข้อความทดสอบไม่ได้ ตรวจว่ายังเป็นเพื่อนกับบอท และโควตาข้อความ LINE ยังไม่หมด' }; }
  p.setProperty('ADMIN_LINE_ID', gid);
  p.setProperty('ADMIN_LINE_KEY', Utilities.getUuid() + Utilities.getUuid());  // ตั้งผู้รับใหม่ = ปุ่มในการ์ดเก่าใช้ไม่ได้
  return { ok: true, notifyId: gid };
}

/** ข้อมูลสาธารณะสำหรับหน้าเว็บ: ตัวเลขสรุป + รายชื่อหน่วยงาน (ไม่มีรหัสกลุ่ม ชื่อผู้ติดต่อ เบอร์โทร และไม่รวมผู้ใช้รายบุคคล) */
function publicData_() {
  var cache = CacheService.getScriptCache(), s = cache.get('pub');
  if (s) return JSON.parse(s);
  var rs = rows_() || [];
  var list = [], byType = {}, orgSet = {}, provSet = {}, active = 0, pending = 0;
  ORG_TYPES.forEach(function (t) { byType[t] = { total: 0, active: 0, pending: 0 }; });
  rs.forEach(function (r) {
    var st = String(r.v[2]).trim(), org = String(r.v[4]).trim();
    if (!org || st === ST_OFF || isUserId_(r.v[1])) return;
    var type = String(r.v[3]).trim(), prov = String(r.v[5]).trim(), isA = st === ST_ACTIVE;
    list.push({ org: org, type: type, province: prov, district: String(r.v[6]).trim(), status: isA ? 'active' : 'pending' });
    if (isA) active++; else pending++;
    if (!byType[type]) byType[type] = { total: 0, active: 0, pending: 0 };
    byType[type].total++; byType[type][isA ? 'active' : 'pending']++;
    orgSet[type + '|' + org + '|' + prov] = 1; provSet[prov] = 1;
  });
  list.sort(function (a, b) {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
    return (a.province + a.org).localeCompare(b.province + b.org, 'th');
  });
  var data = { ok: true, stats: { groups: list.length, active: active, pending: pending, orgs: Object.keys(orgSet).length,
    provinces: Object.keys(provSet).length, byType: byType }, list: list, updates: diseaseUpdates_(), updated: nowStr_() };
  cache.put('pub', JSON.stringify(data), 120);
  return data;
}

/** รันครั้งเดียวใน editor: สร้าง Google Sheet ทะเบียนกลุ่ม และเก็บ SHEET_ID ให้เอง */
function setup() {
  var p = PropertiesService.getScriptProperties();
  var id = p.getProperty('SHEET_ID');
  if (id) { console.log('มี Sheet อยู่แล้ว: ' + SpreadsheetApp.openById(id).getUrl()); return; }
  var ss = SpreadsheetApp.create('ทะเบียนกลุ่มบอทเกณฑ์สอบสวนโรค');
  var sh = ss.getSheets()[0];
  sh.setName(SHEET_NAME);
  sh.getRange(1, 1, 1, NCOL).setValues([HEADERS]).setFontWeight('bold').setBackground('#e7f8ee');
  sh.setFrozenRows(1);
  sh.getRange('A2:L1000').setNumberFormat('@');
  sh.getRange('C2:C1000').setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList([ST_PENDING, ST_ACTIVE, ST_OFF], true).setAllowInvalid(false).build());
  sh.getRange('D2:D1000').setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList(ORG_TYPES, true).setAllowInvalid(true).build());
  [150, 330, 100, 190, 240, 130, 120, 150, 140, 150, 110, 240].forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  p.setProperty('SHEET_ID', ss.getId());
  console.log('สร้าง Sheet แล้ว เปิดดูที่: ' + ss.getUrl());
}

/** (ไม่บังคับ) ย้ายกลุ่มใน ALLOWED_GROUPS เดิมเข้า Sheet เป็น "เปิดใช้" */
function migrateAllowedGroups() {
  var rs = rows_();
  if (rs === null) { console.log('ยังไม่ได้รัน setup()'); return; }
  var sh = sheet_(), added = 0;
  csv_(prop_('ALLOWED_GROUPS')).forEach(function (g) {
    if (g === 'none' || findRow_(rs, g)) return;
    writeRow_(sh, sh.getLastRow() + 1, [nowStr_(), g, ST_ACTIVE, '', '', '', '', '', '', '', '', 'ย้ายจาก ALLOWED_GROUPS']);
    added++;
  });
  clearCache_();
  console.log('ย้ายเข้า Sheet ' + added + ' กลุ่ม');
}

// ---------------------------------------------------------------- แท็บ "อัปเดตรายโรค" (แสดงบนเว็บ)
var UPD_SHEET = 'อัปเดตรายโรค';
var TH_MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
function isDate_(v) { return Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime()); }
function thDate_(v) {
  if (!isDate_(v)) return String(v == null ? '' : v).trim();
  var p = Utilities.formatDate(v, 'Asia/Bangkok', 'yyyy-M-d').split('-');
  return Number(p[2]) + ' ' + TH_MON[Number(p[1]) - 1] + ' ' + (Number(p[0]) + 543);
}
function updSheet_() {
  var id = prop_('SHEET_ID'); if (!id) return null;
  return SpreadsheetApp.openById(id).getSheetByName(UPD_SHEET);
}
/** รายการอัปเดตรายโรค ล่าสุดก่อน (สูงสุด 50) ถ้ายังไม่มีแท็บจะได้รายการว่าง */
function diseaseUpdates_() {
  try {
    var sh = updSheet_(); if (!sh || sh.getLastRow() < 2) return [];
    var vals = sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues(), out = [];
    vals.forEach(function (v, i) {
      var n = String(v[0] == null ? '' : v[0]).trim(); if (!n) return;
      out.push({ n: n, d: thDate_(v[1]), note: String(v[2] == null ? '' : v[2]).trim(), _t: isDate_(v[1]) ? v[1].getTime() : 0, _i: i });
    });
    out.sort(function (a, b) { return (b._t - a._t) || (b._i - a._i); });
    return out.slice(0, 50).map(function (u) { return { n: u.n, d: u.d, note: u.note }; });
  } catch (err) { console.error('อ่านแท็บอัปเดตรายโรคไม่ได้: ' + err); return []; }
}
/** รันครั้งเดียวใน editor: สร้างแท็บ "อัปเดตรายโรค" ใน Sheet เดิม และเช็กว่าตั้งรหัสหลังบ้านแล้วหรือยัง */
function setupExtras() {
  var id = prop_('SHEET_ID');
  if (!id) { console.log('ยังไม่ได้รัน setup()'); return; }
  var ss = SpreadsheetApp.openById(id);
  if (ss.getSheetByName(UPD_SHEET)) console.log('มีแท็บ "' + UPD_SHEET + '" อยู่แล้ว');
  else {
    var sh = ss.insertSheet(UPD_SHEET);
    sh.getRange(1, 1, 1, 3).setValues([['โรค', 'วันที่อัปเดต', 'หมายเหตุ']]).setFontWeight('bold').setBackground('#e7f8ee');
    sh.setFrozenRows(1); sh.setColumnWidth(1, 260); sh.setColumnWidth(2, 130); sh.setColumnWidth(3, 420);
    console.log('สร้างแท็บ "' + UPD_SHEET + '" แล้ว');
  }
  console.log('ADMIN_PASSWORD: ' + (prop_('ADMIN_PASSWORD') ? 'ตั้งแล้ว' : 'ยังไม่ได้ตั้ง (ตั้งที่ Project Settings > Script properties)'));
}

// ---------------------------------------------------------------- ระบบหลังบ้าน (admin.html)
// คำขอเป็น POST JSON {action:'admin', op, token, ...} ล็อกอินด้วย ADMIN_PASSWORD ได้ token อายุ 2 ชม. (ต่ออายุทุกครั้งที่ใช้)
var ADMIN_TTL_SEC = 7200, ADMIN_MAX_FAIL = 5, ADMIN_LOCK_SEC = 900;

function admin_(b) {
  var op = String(b.op || '');
  if (op === 'login') return adminLogin_(String(b.password == null ? '' : b.password), String(b.email == null ? '' : b.email));
  if (!adminCheck_(b.token)) return { ok: false, auth: false, message: 'หมดเวลาใช้งาน กรุณาเข้าสู่ระบบใหม่' };
  if (op === 'logout') { CacheService.getScriptCache().remove('adm_' + b.token); return { ok: true }; }
  if (op === 'list') return adminList_();
  if (op === 'notify') return adminNotify_(b);
  if (op === 'save' || op === 'delete') {
    var d = op === 'save' ? adminSave_(b) : adminDelete_(b);
    if (d.ok) setMenu_(String(b.gid).trim(), d.item ? menuState_(d.item.status, d.item.org) : 'register', true);
    return d;
  }
  return { ok: false, message: 'ไม่รู้จักคำสั่ง' };
}

function sha_(s) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8); }
function safeEq_(a, b) {  // เทียบรหัสแบบใช้เวลาเท่ากันเสมอ
  var x = sha_(a), y = sha_(b), d = 0;
  for (var i = 0; i < x.length; i++) d |= (x[i] ^ y[i]);
  return d === 0;
}

function adminLogin_(pw, email) {
  var cache = CacheService.getScriptCache();
  var fails = Number(cache.get('adm_fail') || 0);
  if (fails >= ADMIN_MAX_FAIL) return { ok: false, message: 'ใส่รหัสผิดหลายครั้ง ระบบล็อกไว้ 15 นาที' };
  var real = prop_('ADMIN_PASSWORD');
  if (!real) return { ok: false, message: 'ยังไม่ได้ตั้ง ADMIN_PASSWORD ใน Script properties' };
  var wantEmail = prop_('ADMIN_EMAIL').trim().toLowerCase();  // ถ้าตั้ง ADMIN_EMAIL ไว้ ต้องใส่อีเมลให้ตรงด้วย
  var emailOk = !wantEmail || safeEq_(String(email || '').trim().toLowerCase(), wantEmail);
  if (!pw || !safeEq_(pw, real) || !emailOk) {
    cache.put('adm_fail', String(fails + 1), ADMIN_LOCK_SEC);
    Utilities.sleep(700);
    var left = ADMIN_MAX_FAIL - fails - 1;
    return { ok: false, message: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' + (left > 0 ? ' (ลองได้อีก ' + left + ' ครั้ง)' : ' ระบบล็อกไว้ 15 นาที') };
  }
  cache.remove('adm_fail');
  var t = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  cache.put('adm_' + t, '1', ADMIN_TTL_SEC);
  return { ok: true, token: t, ttl: ADMIN_TTL_SEC, version: CODE_VERSION };
}

function adminCheck_(t) {
  t = String(t || '');
  if (!/^[0-9a-f]{64}$/.test(t)) return false;
  var c = CacheService.getScriptCache();
  if (!c.get('adm_' + t)) return false;
  c.put('adm_' + t, '1', ADMIN_TTL_SEC);
  return true;
}

var ADMIN_FIELDS = ['time', 'gid', 'status', 'type', 'org', 'province', 'district', 'name', 'position', 'contact', 'size', 'note'];
function rowObj_(r) {
  var o = { row: r.row };
  ADMIN_FIELDS.forEach(function (k, i) { o[k] = String(r.v[i] == null ? '' : r.v[i]).trim(); });
  return o;
}

function adminList_() {
  var rs = rows_();
  if (rs === null) return { ok: false, message: 'ยังไม่ได้ตั้งค่า Sheet (รัน setup())' };
  var items = rs.filter(function (r) { return String(r.v[1]).trim(); }).map(rowObj_);
  return { ok: true, items: items, orgTypes: ORG_TYPES, statuses: [ST_PENDING, ST_ACTIVE, ST_OFF], provinces: PROVINCES, at: nowStr_(), notifyId: prop_('ADMIN_LINE_ID').trim(), version: CODE_VERSION };
}

/** หาแถวจากเลขแถว และรหัสกลุ่มต้องตรงด้วย (กันแก้ผิดแถว ถ้ามีคนแก้ชีทระหว่างนั้น) */
function adminFind_(rs, row, gid) {
  row = Number(row); gid = String(gid || '').trim();
  if (!gid) return null;
  for (var i = 0; i < rs.length; i++) if (rs[i].row === row && String(rs[i].v[1]).trim() === gid) return rs[i];
  return null;
}

function adminSave_(b) {
  var f = b.f || {};
  function clean(s, n) { return String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n); }
  var status = clean(f.status, 20);
  if ([ST_PENDING, ST_ACTIVE, ST_OFF].indexOf(status) < 0) return { ok: false, message: 'สถานะไม่ถูกต้อง' };
  var type = clean(f.type, 60);
  if (type && ORG_TYPES.indexOf(type) < 0) return { ok: false, message: 'ประเภทหน่วยงานไม่ถูกต้อง' };
  var prov = clean(f.province, 60);
  if (prov) { prov = provinceOf_(prov); if (!prov) return { ok: false, message: 'ชื่อจังหวัดไม่ถูกต้อง' }; }
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var rs = rows_();
    if (rs === null) return { ok: false, message: 'ยังไม่ได้ตั้งค่า Sheet' };
    var r = adminFind_(rs, b.row, b.gid);
    if (!r) return { ok: false, message: 'ข้อมูลในชีทเปลี่ยนไปแล้ว กรุณากดโหลดใหม่' };
    var vals = [String(r.v[0] == null ? '' : r.v[0]), String(r.v[1]).trim(), status, type, clean(f.org, 120), prov, clean(f.district, 60),
      clean(f.name, 80), clean(f.position, 80), clean(f.contact, 60), clean(f.size, 10), clean(f.note, 300)];
    writeRow_(sheet_(), r.row, vals);
    clearCache_();
    return { ok: true, item: rowObj_({ row: r.row, v: vals }) };
  } finally { lock.releaseLock(); }
}

function adminDelete_(b) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var rs = rows_();
    if (rs === null) return { ok: false, message: 'ยังไม่ได้ตั้งค่า Sheet' };
    var r = adminFind_(rs, b.row, b.gid);
    if (!r) return { ok: false, message: 'ข้อมูลในชีทเปลี่ยนไปแล้ว กรุณากดโหลดใหม่' };
    sheet_().deleteRow(r.row);
    clearCache_();
    return { ok: true };
  } finally { lock.releaseLock(); }
}

// ---------------------------------------------------------------- web endpoint
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function doGet(e) {
  var p = (e && e.parameter) || {};
  try {
    if (p.page === 'register') return registerPage_(p.g || '');
    if (p.action === 'public') return json_(publicData_());
  } catch (err) { console.error('doGet error: ' + err); return json_({ ok: false, message: 'error' }); }
  return out_('OK');
}

function esc_(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

/** ฟอร์มลงทะเบียนพื้นฐาน (ใช้ทดสอบ/สำรอง หน้าเว็บหลักอยู่ที่ GitHub Pages) */
function registerPage_(g) {
  var opt = function (a) { return a.map(function (x) { return '<option>' + esc_(x) + '</option>'; }).join(''); };
  var html = '<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<style>body{font-family:"Noto Sans Thai","Leelawadee UI",Tahoma,sans-serif;max-width:520px;margin:0 auto;padding:20px;line-height:1.6}' +
    'label{display:block;margin:12px 0 4px;font-weight:600}input,select{width:100%;padding:10px;font:inherit;border:1px solid #bbb;border-radius:8px;box-sizing:border-box}' +
    'button{margin-top:18px;padding:12px 22px;font:inherit;font-weight:600;background:#06c755;color:#fff;border:0;border-radius:999px}#m{margin-top:14px;font-weight:600}.hp{position:absolute;left:-9999px}</style></head><body>' +
    '<h2>ลงทะเบียนใช้บอทเกณฑ์สอบสวนโรค</h2><p>กรอกข้อมูลหน่วยงานของกลุ่ม LINE นี้ ผู้ดูแลจะตรวจสอบและเปิดใช้ให้</p>' +
    '<form id="f"><input type="hidden" name="g" value="' + esc_(g) + '">' +
    '<div class="hp"><input name="website" tabindex="-1" autocomplete="off"></div>' +
    '<label>ประเภทหน่วยงาน</label><select name="type" required><option value="">เลือก</option>' + opt(ORG_TYPES) + '</select>' +
    '<label>ชื่อหน่วยงาน</label><input name="org" required>' +
    '<label>จังหวัด</label><input name="province" list="pv" required><datalist id="pv">' + opt(PROVINCES) + '</datalist>' +
    '<label>อำเภอ (ถ้ามี)</label><input name="district">' +
    '<label>ชื่อผู้ติดต่อ</label><input name="name" required>' +
    '<label>ตำแหน่ง</label><input name="position">' +
    '<label>เบอร์โทร หรือ LINE ID</label><input name="contact" required>' +
    '<label>จำนวนสมาชิกในกลุ่มโดยประมาณ</label><input name="size" inputmode="numeric">' +
    '<label style="font-weight:400"><input type="checkbox" name="consent" style="width:auto"> ยินยอมให้แสดงชื่อหน่วยงานในรายชื่อสาธารณะ และเก็บข้อมูลติดต่อเพื่อการประสานงาน</label>' +
    '<button type="submit">ส่งใบสมัคร</button><div id="m"></div></form>' +
    '<script>document.getElementById("f").addEventListener("submit",function(ev){ev.preventDefault();var fd=new FormData(ev.target),o={};' +
    'fd.forEach(function(v,k){o[k]=v});o.consent=ev.target.consent.checked;var m=document.getElementById("m");m.textContent="กำลังส่ง...";' +
    'google.script.run.withSuccessHandler(function(r){m.textContent=(r.ok?"✅ ":"⚠️ ")+r.message}).withFailureHandler(function(){m.textContent="⚠️ ส่งไม่สำเร็จ ลองใหม่อีกครั้ง"}).submitRegistration(o)});</script></body></html>';
  return HtmlService.createHtmlOutput(html).setTitle('ลงทะเบียนใช้บอท').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// ---------------------------------------------------------------- webhook
var DBG_ = null;  // บันทึกเหตุการณ์ล่าสุด (ไม่เก็บเนื้อหาข้อความ เก็บแค่ชนิด/ผลลัพธ์)

function doPost(e) {
  // ใบสมัครจากหน้าเว็บ (ไม่มี ?key แต่ต้องมี groupId ที่บอทบันทึกไว้แล้ว)
  var b0 = null;
  try { b0 = JSON.parse(e.postData.contents); } catch (err0) { /* ไม่ใช่ JSON ไปต่อที่ webhook */ }
  if (b0 && b0.action === 'admin') {
    try { return json_(admin_(b0)); }
    catch (errA) { console.error('admin error: ' + (errA && errA.stack || errA)); return json_({ ok: false, message: 'ระบบขัดข้อง กรุณาลองใหม่อีกครั้ง' }); }
  }
  if (b0 && b0.action === 'register') {
    try { return json_(register_(b0)); }
    catch (errR) { console.error('register error: ' + (errR && errR.stack || errR)); return json_({ ok: false, message: 'ระบบขัดข้อง กรุณาลองใหม่อีกครั้ง' }); }
  }

  DBG_ = { t: new Date().toISOString(), params: Object.keys((e && e.parameter) || {}), keyMatch: false, events: [] };
  try {
    var key = prop_('SECRET');
    DBG_.keyMatch = !!key && !!e && !!e.parameter && e.parameter.key === key;
    if (!DBG_.keyMatch) { DBG_.note = key ? 'รหัส ?key ไม่ตรงกับ SECRET' : 'ยังไม่ได้ตั้ง SECRET'; return out_('ignored'); }
    var body = JSON.parse(e.postData.contents);
    (body.events || []).forEach(function (ev) {
      try { handleEvent_(ev); } catch (err) { DBG_.events.push({ error: String(err && err.message || err) }); console.error('event error: ' + (err && err.stack || err)); }
    });
    if (!(body.events || []).length) DBG_.note = 'ไม่มี events (เช่นปุ่ม Verify)';
  } catch (err) {
    DBG_.error = String(err && err.message || err);
    console.error('doPost error: ' + (err && err.stack || err));
  } finally {
    saveDebug_();
  }
  return out_('OK');
}

function saveDebug_() {
  try {
    var arr = JSON.parse(prop_('debug_log') || '[]');
    arr.push(DBG_);
    var s = JSON.stringify(arr);
    while (s.length > 8000 && arr.length > 1) { arr.shift(); s = JSON.stringify(arr); }
    PropertiesService.getScriptProperties().setProperty('debug_log', s);
  } catch (err) { console.error('saveDebug error: ' + err); }
}

/** รันใน editor เพื่อดูเหตุการณ์ล่าสุดที่ webhook ได้รับ (ไม่มีข้อความแชตหรือรหัสลับ) */
function showDebug() {
  var arr = JSON.parse(prop_('debug_log') || '[]');
  console.log('จำนวนครั้งที่บันทึก: ' + arr.length);
  arr.forEach(function (d) { console.log(JSON.stringify(d)); });
}

function handleEvent_(ev) {
  var src = ev.source || {};
  var gid = src.groupId || src.roomId || '';
  var uid = src.userId || '';
  var dbgEv = { type: ev.type, src: src.type, msgType: ev.message && ev.message.type, hasToken: !!ev.replyToken };
  if (DBG_) DBG_.events.push(dbgEv);

  if (ev.type === 'join') {
    if (isAllowed_(gid, uid)) {
      return reply_(ev.replyToken, [text_('👋 สวัสดีครับ ' + BOT_NAME + ' บอทเกณฑ์สอบสวนโรคมาแล้ว!\nพิมพ์ /ชื่อโรค เช่น /หัด หรือ /รายชื่อโรค ได้เลย 🩺\n(บอทตอบเฉพาะข้อความที่ขึ้นต้นด้วย /)')]);
    }
    return reply_(ev.replyToken, registerMessages_(gid, true));
  }

  var cmd = null, isDm = !gid && !!uid;
  if (ev.type === 'follow') {  // แอดเพื่อน หรือปลดบล็อก: ส่งเมนูให้แตะเลือกได้เลย (ถ้ายังไม่อนุมัติ จะได้การ์ดขอใช้งาน)
    cmd = { cmd: 'menu', arg: '', hello: true };
  } else if (ev.type === 'message' && ev.message && ev.message.type === 'text') {
    cmd = parseCommand_(ev.message.text);
    if (!cmd) { dbgEv.result = 'ไม่ใช่คำสั่ง (ไม่ขึ้นต้นด้วย /)'; return; }  // ไม่ตอบ ไม่บันทึกเนื้อหา
    dbgEv.cmd = cmd.cmd;
  } else if (ev.type === 'postback' && ev.postback && ev.postback.data) {
    cmd = parsePostback_(ev.postback.data);
  } else {
    return;
  }

  if (cmd.cmd === 'admin') {  // ปุ่มอนุมัติของผู้ดูแล ไม่ทำงานในกลุ่ม
    if (isDm) reply_(ev.replyToken, adminAction_(uid, cmd.arg));
    return;
  }
  if (cmd.cmd === 'groupid') {  // อนุญาตเสมอ เพื่อใช้ตอนตั้งค่า
    return reply_(ev.replyToken, [text_(gid ? 'groupId ของกลุ่มนี้:\n' + gid : 'userId ของคุณ:\n' + uid)]);
  }
  if (isDm && isAllowed_('', uid)) setMenu_(uid, 'ready', !!cmd.hello);  // เผื่ออนุมัติในชีทโดยตรง
  if (cmd.cmd === 'register') return reply_(ev.replyToken, registerMessages_(gid, false, uid));
  if (isDm && !isAllowed_('', uid)) { dbgEv.result = 'แชตส่วนตัวยังไม่ได้รับอนุมัติ'; return reply_(ev.replyToken, registerMessages_('', false, uid)); }
  if (!isAllowed_(gid, uid)) { dbgEv.result = 'ไม่อยู่ในรายการอนุญาต (เงียบ)'; return; }  // กลุ่มที่ไม่ได้รับอนุญาต: เงียบ

  var m;
  try { m = getManifest_(cmd.cmd === 'reload'); }
  catch (err) {
    console.error('manifest error: ' + err);
    return reply_(ev.replyToken, [text_('โหลดข้อมูลเกณฑ์ไม่ได้ในขณะนี้ ลองใหม่อีกครั้ง')]);
  }
  var msgs = buildReply_(cmd, m);
  if (cmd.hello) msgs.unshift(text_('👋 สวัสดีครับ ' + BOT_NAME + ' พร้อมใช้งานแล้ว แตะเลือกหมวดแล้วเลือกโรคได้เลย ไม่ต้องพิมพ์ครับ'));
  reply_(ev.replyToken, isDm ? withMenuButtons_(msgs, cmd, m) : msgs);
}

/** การ์ดขอใช้งานในแชตส่วนตัว (รายบุคคล ใช้ทะเบียนเดียวกับกลุ่ม) */
function personMessages_(uid) {
  if (!uid) return [];
  var ready = [regCard_('เปิดใช้งานแล้ว', '#E8F7EE', '#067A37', 'บัญชีนี้ดูเกณฑ์ในแชตส่วนตัวได้แล้ว', 'แตะปุ่มด้านล่างเพื่อเลือกหมวดและโรค', '', '', true, true)];
  if (isAllowed_('', uid)) return ready;
  var row;
  try { row = upsertPending_(uid); } catch (err) { console.error('upsertPending error: ' + err); row = null; }
  if (!row) return [text_('ระบบขอใช้งานยังไม่พร้อม กรุณาลองใหม่อีกครั้งภายหลังครับ')];
  setMenu_(uid, menuState_(row.status, row.org));
  if (row.status === ST_ACTIVE) { clearCache_(); return ready; }  // เพิ่งอนุมัติในชีท แต่แคชยังเป็นค่าเก่า
  if (row.status === ST_OFF) return [text_('บัญชีนี้ยังไม่ได้รับอนุญาตให้ใช้ในแชตส่วนตัว หากต้องการใช้งาน กรุณาติดต่อผู้ดูแลครับ')];
  if (row.org) return [regCard_('รอตรวจสอบ', '#FFF4D6', '#7A5300', 'ได้รับคำขอใช้งานของคุณแล้ว',
    'ผู้ดูแลกำลังตรวจสอบ แตะ “เช็กสถานะ” ได้ทุกเมื่อ ถ้าอนุมัติแล้วเมนูเลือกโรคจะขึ้นทันที', 'แก้ไขคำขอ', regLink_(uid), false, true)];
  return [regCard_(BOT_NAME + ' · บอทเกณฑ์สอบสวนโรค', '#E8F7EE', '#067A37', 'สวัสดีครับ ขอเปิดใช้งานก่อนนะครับ',
    'กรอกข้อมูลสั้นๆ ครั้งเดียว เมื่อผู้ดูแลอนุมัติแล้ว แตะเลือกโรคดูเกณฑ์ได้เลย ไม่ต้องพิมพ์', 'ขอใช้งาน', regLink_(uid), true, true)];
}

/** ข้อความแนะนำการลงทะเบียน (ตอนบอทเข้ากลุ่ม หรือเมื่อพิมพ์ /ขอใช้) */
function registerMessages_(gid, fromJoin, uid) {
  if (!gid) return personMessages_(uid);
  if (!fromJoin && isAllowed_(gid, '')) return [text_('✅ กลุ่มนี้เปิดใช้งานแล้วครับ พิมพ์ /ชื่อโรค ได้เลย เช่น /หัด')];
  var row;
  try { row = upsertPending_(gid); } catch (err) { console.error('upsertPending error: ' + err); row = null; }
  if (!row) return [text_('👋 สวัสดีครับ กลุ่มนี้ยังไม่ได้เปิดใช้งาน\nส่งรหัสกลุ่มนี้ให้ผู้ดูแลเพื่อขอเปิดใช้:\n' + gid)];
  if (row.status === ST_OFF) return [text_('กลุ่มนี้ถูกปิดการใช้งาน หากต้องการเปิดใหม่ กรุณาติดต่อผู้ดูแลครับ')];
  var link = regLink_(gid);
  if (row.org) {
    return [regCard_('รอตรวจสอบ', '#FFF4D6', '#7A5300', 'ได้รับใบสมัครของ ' + row.org + ' แล้ว',
      'ผู้ดูแลกำลังตรวจสอบ เมื่อเปิดใช้แล้วพิมพ์ /ชื่อโรค ได้เลย', 'แก้ไขใบสมัคร', link, false)];
  }
  return [regCard_(BOT_NAME + ' · บอทเกณฑ์สอบสวนโรค', '#E8F7EE', '#067A37', 'สวัสดีครับ กลุ่มนี้ยังไม่ได้เปิดใช้งาน',
    'กรุณาลงทะเบียน แล้วผู้ดูแลจะตรวจสอบและเปิดระบบให้ ครับ', 'ลงทะเบียนเลย', link, true)];
}

/** การ์ด Flex มีปุ่มลงทะเบียน (altText มีลิงก์ไว้สำหรับเครื่องที่แสดงการ์ดไม่ได้) person = การ์ดในแชตส่วนตัว มีปุ่มเปิดเมนู/เช็กสถานะ */
function regCard_(head, headBg, headColor, title, desc, btnLabel, link, primary, person) {
  var foot = [];
  if (link) foot.push({ type: 'button', style: primary ? 'primary' : 'secondary', color: primary ? '#06C755' : undefined,
    action: { type: 'uri', label: btnLabel, uri: link } });
  if (person) foot.push({ type: 'button', style: link ? 'link' : 'primary', color: link ? undefined : '#06C755',
    action: { type: 'postback', label: link ? 'เช็กสถานะ' : 'เลือกโรค', data: 'menu', displayText: link ? 'เช็กสถานะ' : 'เลือกโรค' } });
  else foot.push({ type: 'text', text: 'พิมพ์ /ขอใช้ เพื่อรับการ์ดนี้อีกครั้ง', size: 'xs', color: '#8A9590', align: 'center', margin: 'md' });
  return {
    type: 'flex',
    altText: trunc_(title + '\n' + desc + '\n' + link, 390),
    contents: {
      type: 'bubble',
      header: { type: 'box', layout: 'vertical', backgroundColor: headBg, paddingAll: '14px',
        contents: [{ type: 'text', text: head, weight: 'bold', color: headColor, size: 'md', wrap: true }] },
      body: { type: 'box', layout: 'vertical', spacing: 'sm',
        contents: [{ type: 'text', text: title, weight: 'bold', wrap: true },
          { type: 'text', text: desc, color: '#5B6762', size: 'sm', wrap: true }] },
      footer: { type: 'box', layout: 'vertical', spacing: 'sm', contents: foot }
    }
  };
}

// ---------------------------------------------------------------- คำสั่ง
function parseCommand_(raw) {
  var s = String(raw || '').replace(/[​-‍﻿]/g, '').trim();
  s = s.replace(/^[／⁄]/, '/');
  var arg;
  if (s.charAt(0) === '/') arg = s.slice(1).trim();
  else {
    var mm = s.match(/^เกณฑ์\s+([\s\S]+)$/);
    if (!mm) return null;
    arg = mm[1].trim();
  }
  if (!arg) return { cmd: 'help', arg: '' };
  var head = arg.split(/\s+/)[0].toLowerCase();
  var rest = arg.slice(head.length).trim();
  var table = {
    'groupid': 'groupid', 'group': 'groupid', 'รหัสกลุ่ม': 'groupid',
    'รายชื่อโรค': 'list', 'รายชื่อ': 'list', 'list': 'list',
    'เมนู': 'menu', 'menu': 'menu',
    'เวอร์ชัน': 'version', 'เวอร์ชั่น': 'version', 'version': 'version', 'ver': 'version', 'สถานะ': 'version',
    'รีโหลด': 'reload', 'reload': 'reload',
    'ขอใช้': 'register', 'ลงทะเบียน': 'register', 'สมัคร': 'register', 'register': 'register',
    'help': 'help', 'ช่วยเหลือ': 'help', 'วิธีใช้': 'help', '?': 'help'
  };
  if (table[head]) return { cmd: table[head], arg: rest };
  return { cmd: 'search', arg: arg };
}

/** ข้อมูลจากปุ่ม: menu | help | cat=<ลำดับหมวด>&v=<ฉบับ> | id=<โรค>&v=<ฉบับ> */
function parsePostback_(data) {
  if (data === 'menu' || data === 'help') return { cmd: data, arg: '' };
  if (/^adm=/.test(data)) return { cmd: 'admin', arg: data };
  return { cmd: /^cat=/.test(data) ? 'cat' : 'pick', arg: data };
}

// ---------------------------------------------------------------- ค้นหา
function norm_(s) {
  return String(s || '').toLowerCase()
    .replace(/ํา/g, 'ำ')
    .replace(/[\s​-‍﻿\-_.,;:()\/\\'"’“”]/g, '');
}

function prepare_(m) {
  m.records.forEach(function (r) {
    var seen = {}, list = [], raw = [];
    r.aliases.concat([r.short]).forEach(function (a) {
      var n = norm_(a);
      if (n && !seen[n]) { seen[n] = 1; list.push(n); raw.push(String(a).trim()); }
    });
    r._n = list;
    r._raw = raw;  // ชื่อเต็มก่อนตัดช่องว่าง (ลำดับตรงกับ _n) ใช้แสดงบนปุ่ม
  });
  return m;
}

/** คืน {tier, records}; tier 3=ตรงเป๊ะ 2=ขึ้นต้น 1=มีอยู่ในชื่อ 0=ข้อความพิมพ์ยาวกว่าที่มีชื่อโรคอยู่ข้างใน */
function search_(m, query) {
  var q = norm_(query);
  if (!q) return { tier: -1, records: [] };
  var best = {}, bestTier = -1, bestLen = 0, i, j;
  m.records.forEach(function (r) {
    var t = -1, len = 0;
    for (j = 0; j < r._n.length; j++) {
      var a = r._n[j], tt = -1;
      if (a === q) tt = 3;
      else if (q.length >= 2 && a.indexOf(q) === 0) tt = 2;
      else if (q.length >= 2 && a.indexOf(q) > 0) tt = 1;
      else if (a.length >= 3 && q.indexOf(a) >= 0) tt = 0;
      if (tt > t || (tt === t && tt === 0 && a.length > len)) { t = tt; len = a.length; }
    }
    if (t >= 0) best[r.id] = { r: r, t: t, len: len };
  });
  var ids = Object.keys(best);
  ids.forEach(function (k) { if (best[k].t > bestTier) bestTier = best[k].t; });
  if (bestTier === 0) ids.forEach(function (k) { if (best[k].t === 0 && best[k].len > bestLen) bestLen = best[k].len; });
  var recs = ids.filter(function (k) {
    return best[k].t === bestTier && (bestTier !== 0 || best[k].len === bestLen);
  }).map(function (k) { return best[k].r; }).sort(function (a, b) { return a.id - b.id; });
  return { tier: bestTier, records: recs, len: bestLen };
}

// ---------------------------------------------------------------- เดาชื่อโรคที่พิมพ์ผิด
// เว็บใช้ชุดเดียวกันใน guess.js ถ้าแก้ส่วนนี้ ให้แก้ guess.js ให้ตรงกันด้วย
// คิด "ระยะห่าง" ระหว่างคำที่พิมพ์กับชื่อเรียกทุกชื่อ: ผิดแบบเสียงใกล้กัน (วรรณยุกต์ ส/ศ/ษ ร/ล สระสั้น/ยาว) นับน้อยกว่าผิดคนละตัว
var GUESS_MAX = 4;            // จำนวนปุ่มสูงสุดเมื่อไม่แน่ใจ
var GUESS_SURE = 0.2;         // สัดส่วนที่ผิดได้ไม่เกินนี้ จึงส่งภาพเลย
var GUESS_MAYBE = 0.34;       // สัดส่วนที่ผิดได้ไม่เกินนี้ จึงเสนอเป็นปุ่ม
var GUESS_GAP = 0.7;          // ต้องใกล้กว่าโรคอันดับสองอย่างน้อยเท่านี้ จึงส่งภาพเลย
var TH_MARK = /[\u0e47-\u0e4c]/;   // ็ ่ ้ ๊ ๋ ์
var TH_VOWEL = /[\u0e30-\u0e3a]/;  // ะ ั า ำ ิ ี ึ ื ุ ู
var ALIKE = (function () {
  var map = {};
  ['สศษซ', 'นณ', 'ยญ', 'ดฎ', 'ตฏ', 'ทธฑฒฐถ', 'พภผ', 'คฆข', 'รลฬ', 'ฟฝ', 'บป', 'ชฉฌ', 'ิี', 'ึื', 'ุู', 'ะาั', 'เแ', 'ไใ',
    'aeiouy', 'ck', 'sz', 'fv'].forEach(function (g) {
    g.split('').forEach(function (a) { g.split('').forEach(function (b) { map[a + b] = 1; }); });
  });
  return map;
})();

function fold_(n) { return n.replace(/[ก-ฮ][ิุ]?์/g, ''); }  // ตัดตัวการันต์ (ไม่ออกเสียง)
function digits_(n) { return n.replace(/\D/g, ''); }
function coreLen_(n) { return n.replace(/[\u0e47-\u0e4c]/g, '').length; }

function gapCosts_(s) {  // ค่าของการเกินหรือขาดตัวอักษรแต่ละตัว
  return s.split('').map(function (c, i) {
    if (TH_MARK.test(c)) return 0.25;
    if (i > 0 && s.charAt(i - 1) === c) return 0.4;
    return TH_VOWEL.test(c) ? 0.6 : 1;
  });
}
function subCost_(a, b) {
  if (a === b) return 0;
  if (ALIKE[a + b]) return 0.4;
  return TH_MARK.test(a) && TH_MARK.test(b) ? 0.25 : 1;
}
/** เตรียมคำไว้เทียบ */
function word_(n) {
  var s = fold_(n);
  return { s: s, gap: gapCosts_(s), len: coreLen_(s) };
}
/** ระยะห่างของสองคำจาก word_() (รวมกรณีพิมพ์สลับตัวติดกัน) เลิกคิดเมื่อเกิน max แล้วคืน Infinity */
function dist_(wa, wb, max) {
  var a = wa.s, b = wb.s, ga = wa.gap, gb = wb.gap, prev2 = null, prev = [0], cur, i, j;
  for (j = 1; j <= b.length; j++) prev[j] = prev[j - 1] + gb[j - 1];
  for (i = 1; i <= a.length; i++) {
    cur = [prev[0] + ga[i - 1]];
    var low = cur[0];
    for (j = 1; j <= b.length; j++) {
      var v = Math.min(prev[j] + ga[i - 1], cur[j - 1] + gb[j - 1], prev[j - 1] + subCost_(a.charAt(i - 1), b.charAt(j - 1)));
      if (i > 1 && j > 1 && a.charAt(i - 1) === b.charAt(j - 2) && a.charAt(i - 2) === b.charAt(j - 1)) v = Math.min(v, prev2[j - 2] + 0.6);
      cur[j] = v;
      if (v < low) low = v;
    }
    if (low > max + 1) return Infinity;
    prev2 = prev; prev = cur;
  }
  return prev[b.length] <= max ? prev[b.length] : Infinity;
}

/** คืนโรคที่ชื่อใกล้คำที่พิมพ์ เรียงใกล้สุดก่อน [{r, name, d, ratio, len}] (minLen = พิจารณาเฉพาะชื่อที่ยาวกว่านี้) */
function near_(m, query, minLen) {
  var q = norm_(query).slice(0, 60), forms = [q], out = [];
  if (/^(โรค|ไข้)./.test(q)) forms.push(q.slice(3));
  // ตัวเลขต้องตรงกัน (h1n1 ไม่ใช่ h5n1) เว้นแต่ชื่อนั้นไม่มีตัวเลขเลย
  forms = forms.map(function (f) {
    var noNum = f.replace(/\d/g, '');
    return { num: digits_(f), full: word_(f), plain: noNum.length >= 4 ? word_(noNum) : null };
  });
  m.records.forEach(function (r) {
    var best = null;
    r._n.forEach(function (a, k) {
      if (a.length <= (minLen || 0)) return;
      var num = digits_(a), y = word_(a);
      forms.forEach(function (f) {
        var x = f.num === num ? f.full : (num ? null : f.plain);
        if (!x || Math.min(x.len, y.len) < 2) return;
        var len = Math.max(x.len, y.len), max = len * GUESS_MAYBE;
        if (Math.abs(x.len - y.len) > max * 2.5) return;  // ความยาวต่างกันมาก (ตัวที่ขาดมีค่าอย่างน้อย 0.4)
        var d = dist_(x, y, max);
        if (d < (best ? best.d : Infinity)) best = { r: r, name: r._raw[k], d: d, ratio: d / len, len: len };
      });
    });
    if (best) out.push(best);
  });
  return out.sort(function (a, b) { return (a.d - b.d) || (a.r.id - b.r.id); });
}

/** คืน {sure: true/false, items} ; sure = มั่นใจพอที่จะส่งภาพเลย */
function guess_(m, query, minLen) {
  var c = near_(m, query, minLen), b = c[0];
  if (!b) return { sure: false, items: [] };
  // ชื่อสั้นหรือตัวย่ออังกฤษ ผิดตัวเดียวก็เป็นคนละโรคได้ จึงให้เลือกเองเสมอ
  var longEnough = b.len >= (/^[\x00-\x7f]+$/.test(norm_(query)) ? 6 : 4);
  var sure = longEnough && b.ratio <= GUESS_SURE && (!c[1] || c[1].d - b.d >= GUESS_GAP);
  return { sure: sure, items: c.filter(function (x) { return x.d <= b.d + 1; }).slice(0, GUESS_MAX) };
}

/** เจอชื่อโรคอยู่ในคำแล้ว (ยาว foundLen): เปลี่ยนใจเฉพาะเมื่อชื่อที่ยาวกว่าใกล้กว่าจริงๆ */
function guessLonger_(m, query, foundLen) {
  var none = { sure: false, items: [] }, q = norm_(query), extra = q.length - foundLen;
  if (extra <= 3 && /^(โรค|ไข้)/.test(q)) return none;  // ส่วนที่เกินเป็นแค่คำว่า โรค/ไข้
  var g = guess_(m, query, foundLen), b = g.items[0];
  return b && b.ratio <= GUESS_SURE && b.d < extra ? g : none;
}

// ---------------------------------------------------------------- อีโมจิ
var CAT_EMOJI = [['อันตราย', '☣️'], ['อุบัติใหม่', '🆕'], ['ทางเดินหายใจ', '😷'], ['ทางเดินอาหาร', '🚰'], ['จากสัตว์', '🐾'],
  ['วัคซีน', '💉'], ['ระบบประสาท', '🧠'], ['แมลง', '🦟'], ['จากการสัมผัส', '🤝'], ['ทางเพศ', '🩺'],
  ['ไม่ติดต่อ', '🫀'], ['บาดเจ็บ', '🚑'], ['อาชีพ', '🏭']];
// รูปแบบเทียบกับชื่อที่ตัดช่องว่างและเป็นตัวพิมพ์เล็กแล้ว (norm_) เรียงจากเฉพาะเจาะจงไปทั่วไป
var NAME_EMOJI = [[/หัด(?!เยอรมัน)/, '🔴'], [/พิษสุนัขบ้า/, '🐕'], [/โควิด|โคโรนา|covid/, '🦠'], [/ไข้หวัดนก/, '🐔'],
  [/ไข้หวัดใหญ่|คล้ายไข้หวัด/, '🤧'], [/วัณโรค/, '🫁'], [/ปอดอักเสบ/, '🫁'], [/อหิวาต/, '💧'], [/จมน้ำ|แมงกะพรุน/, '🌊'],
  [/ฝุ่น|pm25/, '🌫️'], [/ตะกั่ว/, '🔩'], [/ซิลิกา/, '🪨'], [/แอสเบสตอส|แร่ใยหิน/, '🧱'], [/อับอากาศ/, '🚧'],
  [/ศัตรูพืช/, '🌾'], [/รังสี|กัมมันตรังสี/, '☢️'], [/สารเคมี/, '🧪'], [/ฮีทสโตรก|ลมร้อน/, '🥵'], [/มือเท้าปาก|hfmd/, '🖐️'],
  [/ตาแดง/, '👀'], [/ฝีดาษวานร|mpox/, '🐒'], [/เอชไอวี|hiv/, '🎗️'], [/บุหรี่ไฟฟ้า/, '🚭'], [/ถนน/, '🚗'], [/ไฟไหม้/, '🔥'],
  [/ก๊าซ|แก๊ส/, '☁️']];

function emojiForCat_(cat) {
  for (var i = 0; i < CAT_EMOJI.length; i++) if (String(cat || '').indexOf(CAT_EMOJI[i][0]) >= 0) return CAT_EMOJI[i][1];
  return '📋';
}
function emojiFor_(rec) {
  var base = norm_(rec.short + ' ' + rec.title);
  for (var i = 0; i < NAME_EMOJI.length; i++) if (NAME_EMOJI[i][0].test(base)) return NAME_EMOJI[i][1];
  return emojiForCat_(rec.category);
}

// ---------------------------------------------------------------- สร้างข้อความตอบ
function text_(t) { return { type: 'text', text: String(t).slice(0, 4900) }; }
function trunc_(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

function buildReply_(cmd, m) {
  switch (cmd.cmd) {
    case 'help':
      return [text_('📖 วิธีใช้ ' + BOT_NAME + ' (ฉบับ ' + m.label + ')\n\n' +
        '🔎 /ชื่อโรค เช่น /หัด /ไข้เลือดออก /PM2.5\n' +
        '🗂️ /เมนู แตะเลือกหมวดและโรค ไม่ต้องพิมพ์ชื่อ\n' +
        '📋 /รายชื่อโรค ดูโรคทั้งหมด\n' +
        '🗓️ /เวอร์ชัน ดูฉบับที่ใช้อยู่\n\n' +
        'บอทตอบเฉพาะข้อความที่ขึ้นต้นด้วย / ส่วนข้อความคุยทั่วไปบอทไม่อ่านนะครับ 🙂')];
    case 'version':
      return [text_('📚 เกณฑ์สอบสวนโรค ฉบับ ' + m.label + '\nจำนวน ' + m.records.length + ' รายการ\n🕒 ข้อมูลสร้างเมื่อ ' + m.generated +
        '\n💬 บอทตอบแล้วเดือนนี้ ' + getCount_() + ' ครั้ง')];
    case 'reload':
      return [text_('🔄 โหลดข้อมูลใหม่แล้ว ฉบับ ' + m.label + ' (' + m.records.length + ' รายการ)')];
    case 'list':
      return listMessages_(m);
    case 'menu':
      return [menuMessage_(m)];
    case 'cat':
      return [catMessage_(cmd.arg, m)];
    case 'pick':
      return pickReply_(cmd.arg, m);
    default:
      return searchReply_(cmd.arg, m);
  }
}

function searchReply_(query, m) {
  var res = search_(m, query);
  // ไม่พบเลย หรือพบแค่ชื่อสั้นๆ ที่ซ่อนอยู่ในคำ (เช่น "หัดเยอรมัล" มีคำว่า "หัด") ให้ลองเดาจากชื่อที่ยาวกว่าก่อน
  if (res.tier <= 0) {
    var g = res.tier === 0 ? guessLonger_(m, query, res.len) : guess_(m, query, 0);
    if (g.sure) return guessedMessages_(query, g.items[0], m);
    if (g.items.length) return [guessMenu_(query, g.items, res.records, m)];
  }
  if (res.records.length === 0) {
    return [text_('🤔 ไม่พบโรค “' + trunc_(query, 40) + '” ลองพิมพ์ชื่ออื่น หรือ /รายชื่อโรค ดูนะครับ')];
  }
  if (res.records.length === 1) return recordMessages_(res.records[0], m);
  var recs = res.records.slice(0, MAX_QUICK_REPLIES);
  var msg = text_('🔎 เจอ ' + res.records.length + ' รายการที่ใกล้เคียง “' + trunc_(query, 40) + '” 👇 เลือกอันที่ต้องการได้เลยครับ' +
    (res.records.length > recs.length ? '\n(แสดง ' + recs.length + ' รายการแรก ลองพิมพ์ให้เฉพาะเจาะจงขึ้นนะครับ)' : ''));
  msg.quickReply = {
    items: recs.map(function (r) {
      return { type: 'action', action: { type: 'postback', label: trunc_(emojiFor_(r) + ' ' + r.short, 20), data: 'id=' + r.id + '&v=' + m.version_id, displayText: trunc_(r.short, 100) } };
    })
  };
  return [msg];
}

/** มั่นใจ: ส่งภาพเลย พร้อมบอกว่าบอทเข้าใจว่าเป็นโรคอะไร */
function guessedMessages_(query, item, m) {
  var msgs = recordMessages_(item.r, m);
  msgs[0].text = '💡 “' + trunc_(query, 40) + '” บอทเข้าใจว่าหมายถึง “' + trunc_(item.name, 60) + '”\n(ถ้าไม่ใช่ ลองพิมพ์ใหม่ หรือดู /รายชื่อโรค)\n\n' + msgs[0].text;
  return msgs;
}

/** ไม่แน่ใจ: ให้เลือกจากปุ่ม (extra = โรคที่ค้นเจอแบบเดิม ใส่ต่อท้าย) */
function guessMenu_(query, items, extra, m) {
  var opts = items.map(function (x) { return { r: x.r, name: x.name }; });
  extra.forEach(function (r) {
    if (!opts.some(function (o) { return o.r.id === r.id; })) opts.push({ r: r, name: r.short });
  });
  var count = {};
  opts.forEach(function (o) { count[o.name] = (count[o.name] || 0) + 1; });
  opts.forEach(function (o) { if (count[o.name] > 1) o.name = o.r.short; });  // ชื่อเรียกซ้ำกันสองโรค ใช้ชื่อหลักแทน
  var msg = text_('🤔 ไม่พบ “' + trunc_(query, 40) + '” หมายถึงโรคไหนครับ 👇 กดเลือกได้เลย\n' +
    opts.slice(0, MAX_QUICK_REPLIES).map(function (o) { return '• ' + o.name; }).join('\n') + '\n(ถ้าไม่มี ดู /รายชื่อโรค)');
  msg.quickReply = {
    items: opts.slice(0, MAX_QUICK_REPLIES).map(function (o) {
      return { type: 'action', action: { type: 'postback', label: trunc_(emojiFor_(o.r) + ' ' + o.name, 20), data: 'id=' + o.r.id + '&v=' + m.version_id, displayText: trunc_(o.name, 100) } };
    })
  };
  return msg;
}

function pickReply_(data, m) {
  var id = (String(data).match(/(?:^|&)id=(\d+)/) || [])[1];
  var v = (String(data).match(/(?:^|&)v=([^&]+)/) || [])[1];
  if (!id) return [];
  if (v && v !== m.version_id) return [text_('เมนูนี้หมดอายุเพราะมีเวอร์ชันใหม่ กรุณาพิมพ์ชื่อโรคใหม่')];
  var rec = m.records.filter(function (r) { return String(r.id) === id; })[0];
  if (!rec) return [text_('ไม่พบรายการ กรุณาพิมพ์ชื่อโรคใหม่')];
  return recordMessages_(rec, m);
}

function baseUrl_() { var b = prop_('BASE_URL'); return b.slice(-1) === '/' ? b : b + '/'; }

function recordMessages_(rec, m) {
  var pages = rec.pages.filter(function (p, i, a) { return a.indexOf(p) === i; });
  var cap = emojiFor_(rec) + ' ' + rec.title + '\n📋 เกณฑ์สอบสวนโรค ฉบับ ' + m.label + ' · หน้า ' + pages.join(', ') + ' ของเอกสาร';
  if (rec.covers && rec.covers.length > 1) cap += '\n🧩 ครอบคลุม: ' + rec.covers.join(', ');
  if (rec.status === 'cancelled') cap += '\n⚠️ สถานะในเอกสาร: ยกเลิก';
  cap += '\n👇 ภาพเกณฑ์ตามนี้เลยครับ';
  var base = baseUrl_() + m.path;
  var msgs = [text_(cap)];
  rec.images.slice(0, 4).forEach(function (im) {
    msgs.push({ type: 'image', originalContentUrl: base + im.img, previewImageUrl: base + im.pre });
  });
  if (rec.images.length > 4) msgs[0].text += '\n(มี ' + rec.images.length + ' ภาพ แสดง 4 ภาพแรกก่อนนะครับ)';
  return msgs;
}

function listMessages_(m) {
  var groups = {}, order = [];
  m.records.forEach(function (r) {
    var c = r.category || 'อื่นๆ';
    if (!groups[c]) { groups[c] = []; order.push(c); }
    groups[c].push(r.covers && r.covers.length > 1 ? r.covers.join('/') : r.short);
  });
  var chunks = [], cur = '📋 รายชื่อโรค ฉบับ ' + m.label + '\n';
  order.forEach(function (c) {
    var block = '\n' + emojiForCat_(c) + ' ' + c + '\n' + groups[c].map(function (n) { return '• ' + n; }).join('\n') + '\n';
    if ((cur + block).length > 4500) { chunks.push(cur); cur = ''; }
    cur += block;
  });
  chunks.push(cur + '\n💡 พิมพ์ /ชื่อโรค เพื่อดูเกณฑ์ เช่น /หัด');
  return chunks.slice(0, 5).map(text_);
}

// ---------------------------------------------------------------- เมนูแตะเลือก (หมวด > โรค)
function categories_(m) {
  var seen = {}, out = [];
  m.records.forEach(function (r) {
    var c = r.category || 'อื่นๆ';
    if (!seen[c]) { seen[c] = { name: c, records: [] }; out.push(seen[c]); }
    seen[c].records.push(r);
  });
  return out;
}

function pickData_(r, m) { return 'id=' + r.id + '&v=' + m.version_id; }
function catData_(i, m) { return 'cat=' + i + '&v=' + m.version_id; }

/** การ์ดรายการแบบแตะได้ทั้งแถว rows: [{icon, label, note, data}] */
function rowsCard_(title, sub, rows, footer) {
  var body = [];
  rows.forEach(function (x, i) {
    if (i) body.push({ type: 'separator', color: '#E6ECE9' });
    var cells = [{ type: 'text', text: x.icon, flex: 0, size: 'md' },
      { type: 'text', text: x.label, wrap: true, size: 'md', color: '#14241C', flex: 1 }];
    if (x.note) cells.push({ type: 'text', text: x.note, flex: 0, size: 'sm', color: '#6B7A73' });
    cells.push({ type: 'text', text: '›', flex: 0, size: 'md', color: '#06A84A' });
    body.push({ type: 'box', layout: 'horizontal', spacing: 'md', paddingTop: '12px', paddingBottom: '12px', alignItems: 'center',
      action: { type: 'postback', data: x.data, displayText: trunc_(x.label, 100) }, contents: cells });
  });
  var bubble = {
    type: 'bubble',
    header: { type: 'box', layout: 'vertical', backgroundColor: '#E8F7EE', paddingAll: '14px',
      contents: [{ type: 'text', text: title, weight: 'bold', color: '#067A37', size: 'lg', wrap: true },
        { type: 'text', text: sub, color: '#3F6B52', size: 'sm', wrap: true }] },
    body: { type: 'box', layout: 'vertical', paddingTop: '4px', paddingBottom: '4px', paddingStart: '16px', paddingEnd: '16px', contents: body }
  };
  if (footer) bubble.footer = footer;
  return { type: 'flex', altText: trunc_(title + ' · ' + sub, 390), contents: bubble };
}

function menuMessage_(m) {
  return rowsCard_('เลือกหมวดโรค', 'เกณฑ์สอบสวนโรค ฉบับ ' + m.label, categories_(m).map(function (c, i) {
    return { icon: emojiForCat_(c.name), label: c.name, note: String(c.records.length), data: catData_(i, m) };
  }));
}

function catMessage_(data, m) {
  var p = String(data).match(/^cat=(\d+)&v=(.+)$/);
  var c = p && p[2] === m.version_id ? categories_(m)[Number(p[1])] : null;
  if (!c) return menuMessage_(m);  // เมนูเก่าจากฉบับก่อน: ส่งเมนูปัจจุบันแทน
  return rowsCard_(emojiForCat_(c.name) + ' ' + c.name, 'แตะโรคเพื่อดูภาพเกณฑ์', c.records.map(function (r) {
    return { icon: emojiFor_(r), label: r.short + (r.status === 'cancelled' ? ' (ยกเลิก)' : ''), data: pickData_(r, m) };
  }), { type: 'box', layout: 'vertical', contents: [{ type: 'button', style: 'secondary', height: 'sm',
    action: { type: 'postback', label: 'ดูหมวดทั้งหมด', data: 'menu', displayText: 'ดูหมวดทั้งหมด' } }] });
}

/** แชตส่วนตัว: ติดปุ่มลัดใต้คำตอบ ให้เลือกโรคต่อได้โดยไม่ต้องพิมพ์ */
function withMenuButtons_(msgs, cmd, m) {
  var last = msgs[msgs.length - 1];
  if (!last || last.quickReply || cmd.cmd === 'menu' || cmd.cmd === 'cat') return msgs;
  function btn(label, data) { return { type: 'action', action: { type: 'postback', label: label, data: data, displayText: label } }; }
  var items = [btn('🗂️ เลือกหมวดโรค', 'menu')];
  var id = cmd.cmd === 'pick' && (String(cmd.arg).match(/^id=(\d+)/) || [])[1];
  if (id) categories_(m).forEach(function (c, i) {
    if (c.records.some(function (r) { return String(r.id) === id; })) items.unshift(btn('↩️ โรคอื่นในหมวดนี้', catData_(i, m)));
  });
  last.quickReply = { items: items };
  return msgs;
}

// ---------------------------------------------------------------- เมนูล่างจอ (rich menu) ตามสถานะรายคน
// register = เมนูตั้งต้นของทุกคน, pending = ส่งใบสมัครแล้ว, ready = อนุมัติแล้ว (LINE ไม่แสดงเมนูนี้ในกลุ่ม)
var RICH_MENUS = {
  register: { img: 'img/richmenu-register.png', bar: 'ลงทะเบียน', areas: [['ลงทะเบียน', 'menu', 0, 1850], ['หน้าเว็บ', 'web', 1850, 650]] },
  pending: { img: 'img/richmenu-pending.png', bar: 'เช็กสถานะ', areas: [['เช็กสถานะ', 'menu', 0, 1850], ['หน้าเว็บ', 'web', 1850, 650]] },
  ready: { img: 'img/richmenu-ready.png', bar: 'เมนู', areas: [['เลือกโรค', 'menu', 0, 1300], ['วิธีใช้', 'help', 1300, 600], ['หน้าเว็บ', 'web', 1900, 600]] }
};
var MENU_CACHE_SEC = 21600;

function lineApi_(method, url, opt) {
  opt = opt || {}; opt.method = method; opt.muteHttpExceptions = true;
  opt.headers = { Authorization: 'Bearer ' + prop_('LINE_TOKEN') };
  var r = UrlFetchApp.fetch(url, opt);
  if (r.getResponseCode() !== 200) throw new Error('LINE ' + r.getResponseCode() + ': ' + r.getContentText());
  return JSON.parse(r.getContentText() || '{}');
}

/** สถานะเมนูจากแถวในทะเบียน */
function menuState_(status, org) { return status === ST_ACTIVE ? 'ready' : status === ST_PENDING && org ? 'pending' : 'register'; }

/** สลับเมนูล่างจอของผู้ใช้หนึ่งคน (จำค่าล่าสุดไว้ ไม่เรียก LINE ซ้ำ) ถ้าสลับไม่ได้จะไม่กระทบงานหลัก */
function setMenu_(uid, state, force) {
  try {
    var ids = JSON.parse(prop_('RICHMENU_IDS') || 'null');
    if (!ids || !isUserId_(uid)) return;  // ยังไม่ได้รัน setupRichMenu()
    var cache = CacheService.getScriptCache(), k = 'rm_' + uid;
    if (!force && cache.get(k) === ids[state]) return;
    var url = 'https://api.line.me/v2/bot/user/' + uid + '/richmenu';
    if (state === 'register') lineApi_('delete', url);  // กลับไปใช้เมนูตั้งต้น
    else lineApi_('post', url + '/' + ids[state]);
    cache.put(k, ids[state], MENU_CACHE_SEC);
  } catch (err) { console.error('สลับเมนูไม่ได้: ' + err); }
}

/** รันครั้งเดียวใน editor (หรือรันซ้ำเมื่อเปลี่ยนภาพ): ติดตั้งเมนูล่างจอทั้ง 3 แบบ แล้วตั้งให้ทุกคนตามสถานะในทะเบียน */
function setupRichMenu() {
  var api = 'https://api.line.me/v2/bot/', p = PropertiesService.getScriptProperties();
  var old = JSON.parse(p.getProperty('RICHMENU_IDS') || '{}'), ids = {};
  Object.keys(RICH_MENUS).forEach(function (state) {
    var d = RICH_MENUS[state];
    var img = UrlFetchApp.fetch(baseUrl_() + d.img + '?t=' + new Date().getTime(), { muteHttpExceptions: true });
    if (img.getResponseCode() !== 200) throw new Error('โหลดภาพ ' + d.img + ' ไม่ได้ HTTP ' + img.getResponseCode());
    ids[state] = lineApi_('post', api + 'richmenu', { contentType: 'application/json', payload: JSON.stringify({
      size: { width: 2500, height: 843 }, selected: true, name: BOT_NAME + ' ' + state, chatBarText: d.bar,
      areas: d.areas.map(function (a) {
        return { bounds: { x: a[2], y: 0, width: a[3], height: 843 }, 
          action: a[1] === 'web' ? { type: 'uri', label: a[0], uri: baseUrl_() } : { type: 'postback', data: a[1], displayText: a[0] } };
      }) }) }).richMenuId;
    lineApi_('post', 'https://api-data.line.me/v2/bot/richmenu/' + ids[state] + '/content', { contentType: 'image/png', payload: img.getContent() });
  });
  lineApi_('post', api + 'user/all/richmenu/' + ids.register);
  p.setProperty('RICHMENU_IDS', JSON.stringify(ids));
  var n = 0;
  (rows_() || []).forEach(function (r) {
    var uid = String(r.v[1]).trim(), state = menuState_(String(r.v[2]).trim(), String(r.v[4]).trim());
    if (isUserId_(uid) && state !== 'register') { setMenu_(uid, state, true); n++; }
  });
  Object.keys(old).forEach(function (k) {
    try { lineApi_('delete', api + 'richmenu/' + old[k]); } catch (err) { console.log('ลบเมนูเก่าไม่ได้ (ไม่กระทบการใช้งาน): ' + err); }
  });
  console.log('ติดตั้งเมนูล่างจอ 3 แบบแล้ว ตั้งเมนูรายคน ' + n + ' คน ปิดแล้วเปิดแชตกับบอทใหม่เพื่อดูเมนู');
}

// ---------------------------------------------------------------- manifest + ตัวนับ + ส่งตอบ
function getManifest_(force) {
  var cache = CacheService.getScriptCache(), s = force ? null : cache.get('manifest');
  if (!s) {
    var r = UrlFetchApp.fetch(baseUrl_() + 'manifest.json?t=' + new Date().getTime(), { muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) throw new Error('manifest HTTP ' + r.getResponseCode());
    s = r.getContentText();
    if (s.length < 90000) cache.put('manifest', s, MANIFEST_TTL_SEC);
  }
  return prepare_(JSON.parse(s));
}

function monthKey_() { return 'replies_' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM'); }
function getCount_() { return Number(prop_(monthKey_())) || 0; }
function bumpCount_() {
  var p = PropertiesService.getScriptProperties();
  p.setProperty(monthKey_(), String(getCount_() + 1));
}

function reply_(token, messages) {
  if (!token || !messages || !messages.length) return;
  var res = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/reply', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + prop_('LINE_TOKEN') },
    payload: JSON.stringify({ replyToken: token, messages: messages.slice(0, 5) })
  });
  if (DBG_) DBG_.events.push({ reply: res.getResponseCode(), body: res.getResponseCode() === 200 ? '' : String(res.getContentText()).slice(0, 200) });
  if (res.getResponseCode() !== 200) console.error('LINE reply ' + res.getResponseCode() + ': ' + res.getContentText());
  else bumpCount_();
}

/** รันเองใน editor เพื่อเช็กการตั้งค่า (ดูผลที่ Execution log) */
function selfCheck() {
  ['LINE_TOKEN', 'BASE_URL', 'SECRET', 'SHEET_ID'].forEach(function (k) {
    console.log(k + ': ' + (prop_(k) ? 'ตั้งแล้ว' : 'ยังไม่ได้ตั้ง'));
  });
  var m = getManifest_(true);
  console.log('manifest OK: ฉบับ ' + m.label + ' ' + m.records.length + ' รายการ');
  var img = UrlFetchApp.fetch(baseUrl_() + m.path + m.records[0].images[0].img, { muteHttpExceptions: true });
  console.log('ภาพตัวอย่าง HTTP ' + img.getResponseCode() + ' ขนาด ' + img.getBlob().getBytes().length + ' bytes');
}