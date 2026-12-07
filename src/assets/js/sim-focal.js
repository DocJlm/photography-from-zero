/* 光影课堂 — 焦段与透视模拟器：真实透视投影，演示距离决定透视、焦段只负责裁切 */
(function (w, d) {
  'use strict';
  var view = d.getElementById('focalCanvas');
  if (!view) return;
  var top = d.getElementById('focalTop');
  var vctx = view.getContext('2d'); var tctx = top.getContext('2d');
  var W = view.width; var H = view.height; var TW = top.width; var TH = top.height;
  var FOCALS = [16, 24, 35, 50, 85, 135, 200];
  var CAM_H = 1.5;
  var TREES = [[-4, 12, 5.2], [5, 16, 5.6], [-8, 24, 6], [9, 30, 6.4], [-14, 45, 7]];
  var BUILDINGS = [[-52, 170, 20, 30], [-26, 220, 18, 46], [2, 190, 22, 24], [28, 250, 20, 58], [56, 200, 22, 36]];
  function $(id) { return d.getElementById(id); }
  var fIn = $('focalLength'); var dIn = $('focalDist');
  var state = { f: 50, dist: 3 };
  function fpx() { return state.f / 36 * W; }
  function px(X, Z) { return W / 2 + fpx() * X / Z; }
  function py(Y, Z) { return H / 2 - fpx() * (Y - CAM_H) / Z; }

  function drawView() {
    var f = fpx();
    var sky = vctx.createLinearGradient(0, 0, 0, H / 2);
    sky.addColorStop(0, '#6fa8dc'); sky.addColorStop(1, '#dbe9f6');
    vctx.fillStyle = sky; vctx.fillRect(0, 0, W, H);
    var ground = vctx.createLinearGradient(0, H / 2, 0, H);
    ground.addColorStop(0, '#9cc08a'); ground.addColorStop(1, '#5e8f52');
    vctx.fillStyle = ground; vctx.fillRect(0, H / 2, W, H / 2);
    vctx.strokeStyle = 'rgba(0,0,0,.12)'; vctx.lineWidth = 1;
    [1, 2, 3, 5, 8, 12, 20, 35, 60, 100].forEach(function (Z) {
      var y = py(0, Z);
      if (y > H / 2 && y < H + 60) { vctx.beginPath(); vctx.moveTo(0, y); vctx.lineTo(W, y); vctx.stroke(); }
    });
    for (var X = -20; X <= 20; X += 2) {
      vctx.beginPath(); vctx.moveTo(px(X, 0.4), py(0, 0.4)); vctx.lineTo(px(X, 200), py(0, 200)); vctx.stroke();
    }
    var items = [];
    BUILDINGS.forEach(function (b) {
      items.push({ Z: b[1], draw: function () {
        var x1 = px(b[0], b[1]); var x2 = px(b[0] + b[2], b[1]); var y1 = py(b[3], b[1]); var y2 = py(0, b[1]);
        vctx.fillStyle = '#8f9aa5'; vctx.fillRect(x1, y1, x2 - x1, y2 - y1);
        vctx.fillStyle = 'rgba(255,255,255,.35)';
        var cols = 4; var rows = Math.max(3, Math.round(b[3] / 4));
        for (var i = 0; i < cols; i++) for (var j = 0; j < rows; j++) {
          vctx.fillRect(x1 + (x2 - x1) * (i + 0.25) / cols, y1 + (y2 - y1) * (j + 0.3) / (rows + 0.4), (x2 - x1) / cols * 0.5, (y2 - y1) / (rows + 0.4) * 0.5);
        }
      } });
    });
    TREES.forEach(function (t) {
      items.push({ Z: t[1], draw: function () {
        var x = px(t[0], t[1]); var base = py(0, t[1]); var topY = py(t[2], t[1]);
        var tw = Math.max(2, f * 0.3 / t[1]);
        vctx.fillStyle = '#5b4636'; vctx.fillRect(x - tw / 2, topY + (base - topY) * 0.45, tw, (base - topY) * 0.55);
        vctx.fillStyle = '#2f6b3a'; vctx.beginPath(); vctx.arc(x, topY + (base - topY) * 0.32, (base - topY) * 0.36, 0, Math.PI * 2); vctx.fill();
      } });
    });
    items.push({ Z: state.dist, draw: function () {
      var x = px(0, state.dist); var base = py(0, state.dist); var head = py(1.7, state.dist); var hpx = base - head;
      vctx.fillStyle = '#c2410c';
      vctx.beginPath(); vctx.arc(x, head + hpx * 0.09, hpx * 0.09, 0, Math.PI * 2); vctx.fill();
      vctx.fillRect(x - hpx * 0.14, head + hpx * 0.18, hpx * 0.28, hpx * 0.4);
      vctx.fillStyle = '#23324a';
      vctx.fillRect(x - hpx * 0.13, head + hpx * 0.58, hpx * 0.11, hpx * 0.42);
      vctx.fillRect(x + hpx * 0.02, head + hpx * 0.58, hpx * 0.11, hpx * 0.42);
    } });
    items.sort(function (a, b) { return b.Z - a.Z; });
    items.forEach(function (it) { it.draw(); });
  }

  function drawTop() {
    var zToY = function (Z) { return TH - 24 - Math.min(Z, 70) / 70 * (TH - 48); };
    var xToX = function (X) { return TW / 2 + X * 9; };
    tctx.fillStyle = '#f6f5f2'; tctx.fillRect(0, 0, TW, TH);
    var spread = Math.tan(Math.atan(18 / state.f)) * (TH - 48);
    tctx.fillStyle = 'rgba(180,83,9,.14)';
    tctx.beginPath(); tctx.moveTo(TW / 2, zToY(0)); tctx.lineTo(TW / 2 - spread, 24); tctx.lineTo(TW / 2 + spread, 24); tctx.closePath(); tctx.fill();
    tctx.strokeStyle = '#b45309'; tctx.lineWidth = 2;
    tctx.beginPath(); tctx.moveTo(TW / 2, zToY(0)); tctx.lineTo(TW / 2 - spread, 24);
    tctx.moveTo(TW / 2, zToY(0)); tctx.lineTo(TW / 2 + spread, 24); tctx.stroke();
    tctx.fillStyle = '#2f6b3a';
    TREES.forEach(function (t) { tctx.beginPath(); tctx.arc(xToX(t[0]), zToY(t[1]), 5, 0, Math.PI * 2); tctx.fill(); });
    tctx.fillStyle = '#8f9aa5';
    BUILDINGS.forEach(function (b) { tctx.fillRect(xToX(b[0]), zToY(b[1]) - 4, b[2] * 9, 8); });
    tctx.fillStyle = '#c2410c'; tctx.beginPath(); tctx.arc(TW / 2, zToY(state.dist), 6, 0, Math.PI * 2); tctx.fill();
    tctx.fillStyle = '#1b1b1d'; tctx.fillRect(TW / 2 - 10, zToY(0) - 4, 20, 12);
    tctx.font = '13px sans-serif'; tctx.fillStyle = '#55555c';
    tctx.textAlign = 'right';
    tctx.fillText('相机', TW / 2 - 16, zToY(0) + 6);
    tctx.textAlign = 'left';
    tctx.fillText('主体 ' + state.dist.toFixed(1) + ' 米', TW / 2 + 12, zToY(state.dist) + 4);
    tctx.fillText('远处的树和楼', TW - 110, 16);
  }

  function update() {
    state.f = FOCALS[+fIn.value]; state.dist = (+dIn.value) / 10;
    $('focalLengthOut').textContent = state.f + 'mm';
    $('focalDistOut').textContent = state.dist.toFixed(1) + ' 米';
    var angle = 2 * Math.atan(18 / state.f) * 180 / Math.PI;
    $('focalAngle').textContent = angle.toFixed(1) + '°';
    var frac = (state.f / 36 * W) * 1.7 / state.dist / H;
    $('focalSubject').textContent = Math.round(frac * 100) + '%';
    var ratio = (5.2 / 12) * state.dist / 1.7;
    $('focalBg').textContent = '×' + ratio.toFixed(2) + (ratio < 0.45 ? '（背景显得很小、很远）' : ratio < 1.2 ? '（背景和主体差不多大）' : '（背景显得很大、很近）');
    $('focalStatus').textContent = state.f + 'mm，站在 ' + state.dist.toFixed(1) + ' 米外：主体占画面高度 ' + Math.round(frac * 100) + '%，背景相对主体 ×' + ratio.toFixed(2) + '。';
    drawView(); drawTop();
  }

  fIn.addEventListener('input', update); dIn.addEventListener('input', update);
  var PRESETS = { 'wide-near': [1, 20], 'tele-far': [4, 71], 'standard': [3, 40] };
  Array.prototype.forEach.call(d.querySelectorAll('[data-fpreset]'), function (btn) {
    btn.addEventListener('click', function () {
      var p = PRESETS[btn.getAttribute('data-fpreset')];
      if (!p) return;
      fIn.value = p[0]; dIn.value = p[1];
      update();
    });
  });
  update();
})(window, document);
