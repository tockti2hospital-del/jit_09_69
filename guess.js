/* เดาชื่อโรคที่พิมพ์ผิดสำหรับช่องค้นหาบนเว็บ
 * โค้ดชุดเดียวกับส่วน "เดาชื่อโรคที่พิมพ์ผิด" ใน apps-script/Code.gs ถ้าแก้ที่หนึ่ง ให้แก้อีกที่ให้ตรงกัน */
window.GUESS = (function () {
  function norm_(s) {
    return String(s || '').toLowerCase()
      .replace(/ํา/g, 'ำ')
      .replace(/[\s​-‍﻿\-_.,;:()\/\\'"’“”]/g, '');
  }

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

  return { guess: guess_, longer: guessLonger_ };
})();
