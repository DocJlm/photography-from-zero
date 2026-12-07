/* 光影课堂 — 取景构图练习：拖动取景框，按构图原则自动检查 */
(function (w, d) {
  'use strict';
  var canvas = d.getElementById('framingCanvas');
  if (!canvas) return;
  var ctx = canvas.getContext('2d');
  var W = canvas.width; var H = canvas.height;
  var ASPECT = 1.5;
  var base = 'assets/';
  if (d.currentScript && d.currentScript.src) base = d.currentScript.src.replace(/js\/sim-framing\.js.*$/, '');
  var data = [];
  try { data = JSON.parse(d.getElementById('framing-data').textContent || '[]'); } catch (e) { data = []; }
  function $(id) { return d.getElementById(id); }
  var goalEl = $('framingGoal'); var fbEl = $('framingFeedback'); var counterEl = $('framingCounter');
  if (!data.length) { goalEl.textContent = '练习内容正在准备中。'; return; }

  var idx = 0; var img = new Image(); var loaded = false; var guides = true; var drag = null;
  var crop = { x: 0.2, y: 0.2, w: 0.6, h: 0.6 };
  var place = { x: 0, y: 0, w: W, h: H };

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function ratioWH() { return img.naturalWidth / (img.naturalHeight * ASPECT); }
  function clampCrop() {
    if (crop.w > 1) { crop.w = 1; crop.h = crop.w * ratioWH(); }
    if (crop.h > 1) { crop.h = 1; crop.w = crop.h / ratioWH(); }
    crop.x = clamp(crop.x, 0, 1 - crop.w);
    crop.y = clamp(crop.y, 0, 1 - crop.h);
  }
  function resetCrop() {
    crop.w = 0.62; crop.h = crop.w * ratioWH();
    if (crop.h > 0.9) { crop.h = 0.9; crop.w = crop.h / ratioWH(); }
    crop.x = (1 - crop.w) / 2; crop.y = (1 - crop.h) / 2;
  }

  function render() {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#1b1b1d'; ctx.fillRect(0, 0, W, H);
    if (!loaded) {
      ctx.fillStyle = '#f1f0ec'; ctx.font = '18px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('图片加载中…', W / 2, H / 2);
      return;
    }
    ctx.drawImage(img, place.x, place.y, place.w, place.h);
    var cx = place.x + crop.x * place.w; var cy = place.y + crop.y * place.h;
    var cw = crop.w * place.w; var ch = crop.h * place.h;
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    ctx.fillRect(place.x, place.y, place.w, cy - place.y);
    ctx.fillRect(place.x, cy + ch, place.w, place.y + place.h - cy - ch);
    ctx.fillRect(place.x, cy, cx - place.x, ch);
    ctx.fillRect(cx + cw, cy, place.x + place.w - cx - cw, ch);
    if (guides) {
      ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + cw / 3, cy); ctx.lineTo(cx + cw / 3, cy + ch);
      ctx.moveTo(cx + cw * 2 / 3, cy); ctx.lineTo(cx + cw * 2 / 3, cy + ch);
      ctx.moveTo(cx, cy + ch / 3); ctx.lineTo(cx + cw, cy + ch / 3);
      ctx.moveTo(cx, cy + ch * 2 / 3); ctx.lineTo(cx + cw, cy + ch * 2 / 3);
      ctx.stroke();
    }
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.strokeRect(cx, cy, cw, ch);
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(cx + cw, cy + ch, 12, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#b45309'; ctx.lineWidth = 3; ctx.stroke();
  }

  function toImg(e) {
    var r = canvas.getBoundingClientRect();
    var cx = (e.clientX - r.left) * W / r.width; var cy = (e.clientY - r.top) * H / r.height;
    return { x: (cx - place.x) / place.w, y: (cy - place.y) / place.h, px: cx, py: cy };
  }
  canvas.addEventListener('pointerdown', function (e) {
    if (!loaded) return;
    var p = toImg(e);
    var hx = place.x + (crop.x + crop.w) * place.w; var hy = place.y + (crop.y + crop.h) * place.h;
    var onHandle = Math.sqrt((p.px - hx) * (p.px - hx) + (p.py - hy) * (p.py - hy)) <= 28;
    var inside = p.x >= crop.x && p.x <= crop.x + crop.w && p.y >= crop.y && p.y <= crop.y + crop.h;
    if (onHandle) drag = { mode: 'resize', startX: p.x, w0: crop.w };
    else if (inside) drag = { mode: 'move', ox: p.x - crop.x, oy: p.y - crop.y };
    else { crop.x = p.x - crop.w / 2; crop.y = p.y - crop.h / 2; clampCrop(); drag = { mode: 'move', ox: crop.w / 2, oy: crop.h / 2 }; }
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
    e.preventDefault();
    render();
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!drag) return;
    var p = toImg(e);
    if (drag.mode === 'move') { crop.x = p.x - drag.ox; crop.y = p.y - drag.oy; }
    else {
      var maxW = Math.min(1 - crop.x, (1 - crop.y) / ratioWH());
      crop.w = clamp(drag.w0 + (p.x - drag.startX), 0.2, Math.max(0.2, maxW));
      crop.h = crop.w * ratioWH();
    }
    clampCrop();
    render();
  });
  ['pointerup', 'pointercancel'].forEach(function (t) { canvas.addEventListener(t, function () { drag = null; }); });

  function near(v) { return Math.abs(v - 1 / 3) <= 0.07 || Math.abs(v - 2 / 3) <= 0.07; }
  var CHECKS = {
    'subject-in-frame': function (ex, c) {
      var s = ex.subject;
      var ix = Math.max(0, Math.min(c.x + c.w, s.x + s.w) - Math.max(c.x, s.x));
      var iy = Math.max(0, Math.min(c.y + c.h, s.y + s.h) - Math.max(c.y, s.y));
      var frac = (ix * iy) / (s.w * s.h);
      return { ok: frac >= 0.9, pass: '主体完整地留在画面里。', fail: '主体被裁掉了一部分，取景框要把主体完整框进去。' };
    },
    'subject-third': function (ex, c) {
      var s = ex.subject;
      var rx = (s.x + s.w / 2 - c.x) / c.w; var ry = (s.y + s.h / 2 - c.y) / c.h;
      var axis = ex.thirdsAxis || 'x';
      var ok = axis === 'x' ? near(rx) : (axis === 'y' ? near(ry) : (near(rx) || near(ry)));
      return { ok: ok, pass: '主体落在三分线附近，位置很舒服。', fail: axis === 'y' ? '主体没有落在上或下三分线附近，再挪一挪取景框。' : '主体没有落在左或右三分线附近，再挪一挪取景框。' };
    },
    'headroom': function (ex, c) {
      var gap = (ex.subject.y - c.y) / c.h;
      return { ok: gap >= 0.02 && gap <= 0.18, pass: '头顶留白合适。', fail: gap < 0.02 ? '头顶几乎贴着边框，留一点空间会更有呼吸感。' : '头顶留白太多，主体显得太小太靠下。' };
    },
    'horizon-third': function (ex, c) {
      var hy = (ex.horizon - c.y) / c.h;
      var ok = hy > 0 && hy < 1 && near(hy);
      return { ok: ok, pass: '地平线贴近三分线，画面稳定。', fail: (hy <= 0 || hy >= 1) ? '地平线被裁到画面外了。' : '地平线没有贴近三分线，上移或下移取景框试试。' };
    },
    'horizon-center': function (ex, c) {
      var hy = (ex.horizon - c.y) / c.h;
      return { ok: Math.abs(hy - 0.5) <= 0.07, pass: '地平线居中，对称感很强。', fail: '地平线没有居中，如果想要对称构图就把它放到画面中间。' };
    }
  };

  function check() {
    var ex = data[idx];
    fbEl.innerHTML = '';
    var passed = 0;
    ex.checks.forEach(function (name) {
      var fn = CHECKS[name];
      if (!fn) return;
      var r = fn(ex, crop);
      if (r.ok) passed++;
      var li = d.createElement('li');
      li.className = r.ok ? 'ok' : 'bad';
      li.textContent = (r.ok ? '通过：' : '再试：') + (r.ok ? r.pass : r.fail);
      fbEl.appendChild(li);
    });
    var sum = d.createElement('li');
    sum.textContent = '本次通过 ' + passed + ' / ' + ex.checks.length + ' 项。';
    fbEl.appendChild(sum);
    if (w.PL && w.PL.setFraming) w.PL.setFraming(ex.id, passed, ex.checks.length);
  }

  function load(i) {
    idx = (i + data.length) % data.length;
    var ex = data[idx];
    loaded = false;
    fbEl.innerHTML = '';
    goalEl.textContent = '第 ' + (idx + 1) + ' 题：' + ex.goal;
    counterEl.textContent = '共 ' + data.length + ' 题，当前第 ' + (idx + 1) + ' 题。';
    img = new Image();
    img.onload = function () {
      var s = Math.min(W / img.naturalWidth, H / img.naturalHeight);
      place.w = img.naturalWidth * s; place.h = img.naturalHeight * s;
      place.x = (W - place.w) / 2; place.y = (H - place.h) / 2;
      loaded = true;
      resetCrop();
      render();
    };
    img.onerror = function () { goalEl.textContent = '这张练习图加载失败，请跳过本题。'; };
    img.src = base + 'img/exercises/' + ex.image;
    render();
  }

  $('framingCheck').addEventListener('click', check);
  $('framingReset').addEventListener('click', function () { if (loaded) { resetCrop(); fbEl.innerHTML = ''; render(); } });
  $('framingGuides').addEventListener('click', function () {
    guides = !guides;
    this.setAttribute('aria-pressed', guides ? 'true' : 'false');
    this.textContent = guides ? '参考线：开' : '参考线：关';
    render();
  });
  $('framingPrev').addEventListener('click', function () { load(idx - 1); });
  $('framingNext').addEventListener('click', function () { load(idx + 1); });
  load(0);
})(window, document);
