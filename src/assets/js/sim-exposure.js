/* 光影课堂 — 曝光三角模拟器：用画面演示光圈、快门、ISO 的相互作用 */
(function (w, d) {
  'use strict';
  var canvas = d.getElementById('expCanvas');
  if (!canvas) return;
  var ctx = canvas.getContext('2d');
  var W = canvas.width; var H = canvas.height;
  var APERTURES = [1.4, 2, 2.8, 4, 5.6, 8, 11, 16, 22];
  var SHUTTERS = [1 / 4000, 1 / 2000, 1 / 1000, 1 / 500, 1 / 250, 1 / 125, 1 / 60, 1 / 30, 1 / 15, 1 / 8, 1 / 4, 1 / 2, 1, 2];
  var SHUTTER_LABELS = ['1/4000', '1/2000', '1/1000', '1/500', '1/250', '1/125', '1/60', '1/30', '1/15', '1/8', '1/4', '1/2', '1 秒', '2 秒'];
  var ISOS = [100, 200, 400, 800, 1600, 3200, 6400, 12800];
  var SCENE_NAMES = { '15': '晴天', '12': '多云', '9': '日落', '5': '夜晚' };
  var SCENE_KEYS = { '15': 'day', '12': 'cloud', '9': 'sunset', '5': 'night' };
  function $(id) { return d.getElementById(id); }
  var aIn = $('expAperture'); var sIn = $('expShutter'); var iIn = $('expIso'); var scIn = $('expScene');

  function makeCanvas(cw, ch) { var c = d.createElement('canvas'); c.width = cw; c.height = ch; return c; }

  var bgCache = {};
  function background(key) {
    if (bgCache[key]) return bgCache[key];
    var c = makeCanvas(W, H); var g = c.getContext('2d');
    var sky = g.createLinearGradient(0, 0, 0, H * 0.7);
    if (key === 'day') { sky.addColorStop(0, '#3f8fe0'); sky.addColorStop(1, '#cfe6f7'); }
    else if (key === 'cloud') { sky.addColorStop(0, '#93a5b6'); sky.addColorStop(1, '#e6eaed'); }
    else if (key === 'sunset') { sky.addColorStop(0, '#3b2f63'); sky.addColorStop(0.55, '#f08a5d'); sky.addColorStop(1, '#f9d27a'); }
    else { sky.addColorStop(0, '#070b1c'); sky.addColorStop(1, '#1c2547'); }
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    if (key === 'day') { g.fillStyle = '#fff7d6'; g.beginPath(); g.arc(760, 110, 46, 0, Math.PI * 2); g.fill(); }
    else if (key === 'sunset') { g.fillStyle = '#ffe9a8'; g.beginPath(); g.arc(700, 300, 54, 0, Math.PI * 2); g.fill(); }
    else if (key === 'night') {
      g.fillStyle = '#f4f1de'; g.beginPath(); g.arc(790, 110, 30, 0, Math.PI * 2); g.fill();
      for (var s = 0; s < 70; s++) {
        g.fillStyle = 'rgba(255,255,255,' + (0.35 + ((s * 7) % 10) / 16) + ')';
        g.fillRect((s * 137) % W, (s * 61) % 260, 2, 2);
      }
    } else {
      g.fillStyle = 'rgba(255,255,255,.55)';
      for (var k = 0; k < 5; k++) { g.beginPath(); g.ellipse(120 + k * 190, 90 + (k % 2) * 50, 110, 28, 0, 0, Math.PI * 2); g.fill(); }
    }
    var hillColors = { day: ['#7fb069', '#5a8f4d'], cloud: ['#8fae8b', '#6f9069'], sunset: ['#5a3d5c', '#3a2740'], night: ['#141a33', '#0c1022'] };
    for (var layer = 0; layer < 2; layer++) {
      g.fillStyle = hillColors[key][layer];
      g.beginPath(); g.moveTo(0, H);
      for (var x = 0; x <= W; x += 20) {
        var y = 330 + layer * 60 + Math.sin(x / (150 - layer * 40) + layer * 1.7) * (46 - layer * 12) + Math.sin(x / 47 + layer) * 8;
        g.lineTo(x, y);
      }
      g.lineTo(W, H); g.closePath(); g.fill();
    }
    var treeColors = { day: '#2f6b3a', cloud: '#3d6b45', sunset: '#2a1c33', night: '#0a0e1c' };
    [[120, 400, 60], [210, 380, 80], [420, 395, 70], [560, 370, 95], [860, 400, 75], [930, 385, 60]].forEach(function (t) {
      g.fillStyle = key === 'night' ? '#05070f' : '#5b4636';
      g.fillRect(t[0] - 5, t[1], 10, t[2]);
      g.fillStyle = treeColors[key];
      g.beginPath(); g.arc(t[0], t[1] - t[2] * 0.35, t[2] * 0.62, 0, Math.PI * 2); g.fill();
    });
    bgCache[key] = c;
    return c;
  }

  function drawGround(g, key) {
    var cols = { day: ['#6fa85a', '#4f8a3f'], cloud: ['#7d9c78', '#5f7f5c'], sunset: ['#4a3350', '#2c1f33'], night: ['#1a2038', '#0f1424'] };
    var grad = g.createLinearGradient(0, 430, 0, H);
    grad.addColorStop(0, cols[key][0]); grad.addColorStop(1, cols[key][1]);
    g.fillStyle = grad; g.fillRect(0, 430, W, H - 430);
    g.fillStyle = key === 'night' ? '#22283c' : (key === 'sunset' ? '#3a2b3d' : '#8d8a84');
    g.fillRect(0, 500, W, 46);
    g.fillStyle = 'rgba(255,255,255,.55)';
    for (var x = 20; x < W; x += 90) g.fillRect(x, 521, 44, 4);
  }
  function drawPerson(g, x, base, h, color) {
    var head = h * 0.14;
    g.fillStyle = color;
    g.beginPath(); g.arc(x, base - h + head, head, 0, Math.PI * 2); g.fill();
    g.fillRect(x - h * 0.14, base - h + head * 2, h * 0.28, h * 0.42);
    g.fillRect(x - h * 0.13, base - h * 0.44, h * 0.11, h * 0.44);
    g.fillRect(x + h * 0.02, base - h * 0.44, h * 0.11, h * 0.44);
  }
  function drawCyclist(g, x, base, color) {
    var r = 26;
    g.strokeStyle = color; g.lineWidth = 4;
    g.beginPath(); g.arc(x - 38, base - r, r, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(x + 38, base - r, r, 0, Math.PI * 2); g.stroke();
    g.beginPath();
    g.moveTo(x - 38, base - r); g.lineTo(x - 6, base - r - 44); g.lineTo(x + 30, base - r - 40); g.lineTo(x + 38, base - r);
    g.moveTo(x - 6, base - r - 44); g.lineTo(x + 4, base - r);
    g.stroke();
    g.fillStyle = color;
    g.beginPath(); g.arc(x + 6, base - r - 92, 12, 0, Math.PI * 2); g.fill();
    g.fillRect(x - 10, base - r - 78, 26, 40);
  }

  var noise = (function () {
    var c = makeCanvas(256, 256); var g = c.getContext('2d'); var img = g.createImageData(256, 256);
    for (var i = 0; i < img.data.length; i += 4) { var v = Math.floor(Math.random() * 256); img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = 255; }
    g.putImageData(img, 0, 0);
    return c;
  })();
  var small = makeCanvas(2, 2); var sctx = small.getContext('2d');

  function drawBlurred(img, radius) {
    if (radius < 1.2) { ctx.drawImage(img, 0, 0); return; }
    var k = Math.min(16, radius);
    var sw = Math.max(2, Math.round(W / k)); var sh = Math.max(2, Math.round(H / k));
    if (small.width !== sw || small.height !== sh) { small.width = sw; small.height = sh; }
    sctx.imageSmoothingEnabled = true; sctx.imageSmoothingQuality = 'high';
    sctx.clearRect(0, 0, sw, sh); sctx.drawImage(img, 0, 0, sw, sh);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(small, 0, 0, sw, sh, 0, 0, W, H);
  }

  function current() {
    var N = APERTURES[+aIn.value]; var t = SHUTTERS[+sIn.value]; var iso = ISOS[+iIn.value]; var ev = +scIn.value;
    var delta = Math.log2(N * N / t) - Math.log2(iso / 100) - ev;
    return { N: N, t: t, iso: iso, ev: ev, delta: delta };
  }
  var personColor = { day: '#23324a', cloud: '#2b3a4f', sunset: '#1f1524', night: '#0b0e18' };
  var bikeColor = { day: '#c2410c', cloud: '#b45309', sunset: '#2a1a2e', night: '#d9a441' };

  function render() {
    var s = current(); var key = SCENE_KEYS[String(s.ev)];
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    drawBlurred(background(key), 14 / s.N);
    drawGround(ctx, key);
    drawPerson(ctx, 250, 500, 150, personColor[key]);
    var L = 260 * s.t; var n = Math.max(1, Math.min(60, Math.ceil(L / 4)));
    ctx.globalAlpha = n === 1 ? 1 : Math.min(1, 1.8 / n);
    for (var i = 0; i < n; i++) {
      var off = n === 1 ? 0 : (i / (n - 1) - 0.5) * L;
      drawCyclist(ctx, 640 + off, 500, bikeColor[key]);
    }
    ctx.globalAlpha = 1;
    var mult = Math.pow(2, -s.delta);
    if (mult < 1) {
      var v = Math.round(Math.max(0, mult) * 255);
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
      ctx.fillRect(0, 0, W, H);
    } else if (mult > 1) {
      var c = Math.round(Math.min(1, 1 - 1 / mult) * 255);
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = 'rgb(' + c + ',' + c + ',' + c + ')';
      ctx.fillRect(0, 0, W, H);
    }
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = Math.min(0.4, 0.02 + Math.log2(s.iso / 100) / 7 * 0.36);
    ctx.fillStyle = ctx.createPattern(noise, 'repeat');
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  function fmt(n) { return (Math.round(n * 10) / 10).toFixed(1); }
  function update() {
    var s = current(); var dl = s.delta;
    $('expApertureOut').textContent = 'f/' + s.N;
    $('expShutterOut').textContent = SHUTTER_LABELS[+sIn.value];
    $('expIsoOut').textContent = String(s.iso);
    var normal = Math.abs(dl) < 0.15;
    $('expDelta').textContent = normal ? '正常' : (dl > 0 ? '欠曝 ' + fmt(dl) + ' 档' : '过曝 ' + fmt(-dl) + ' 档');
    $('expMeter').style.left = Math.max(2, Math.min(98, 50 - dl * 10)) + '%';
    $('expDof').textContent = s.N <= 2 ? '很浅（背景明显虚化）' : s.N <= 4 ? '较浅' : s.N <= 8 ? '中等' : s.N <= 16 ? '较深' : '很深（前后都清晰）';
    $('expMotion').textContent = s.t <= 1 / 125 ? '凝固' : s.t <= 1 / 30 ? '轻微拖影' : s.t <= 1 / 4 ? '明显拖影' : '严重拖影（需要三脚架）';
    $('expNoise').textContent = s.iso <= 400 ? '低' : s.iso <= 1600 ? '中等' : s.iso <= 6400 ? '明显' : '严重';
    var tip = normal ? '' : (dl > 0 ? '画面偏暗：开大光圈、放慢快门，或提高 ISO。' : '画面偏亮：收小光圈、加快快门，或降低 ISO。');
    $('expStatus').textContent = SCENE_NAMES[String(s.ev)] + '，f/' + s.N + '、' + SHUTTER_LABELS[+sIn.value] + '、ISO ' + s.iso + '：曝光' + (normal ? '正常' : (dl > 0 ? '欠曝' : '过曝')) + '。' + tip;
    render();
  }

  [aIn, sIn, iIn, scIn].forEach(function (el) { el.addEventListener('input', update); el.addEventListener('change', update); });
  var PRESETS = { portrait: [1, 2, 0, '12'], landscape: [6, 4, 0, '15'], night: [1, 6, 3, '5'], motion: [7, 11, 0, '9'] };
  Array.prototype.forEach.call(d.querySelectorAll('[data-preset]'), function (btn) {
    btn.addEventListener('click', function () {
      var p = PRESETS[btn.getAttribute('data-preset')];
      if (!p) return;
      aIn.value = p[0]; sIn.value = p[1]; iIn.value = p[2]; scIn.value = p[3];
      update();
    });
  });
  update();
})(window, document);
