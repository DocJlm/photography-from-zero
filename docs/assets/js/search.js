/* 光影课堂 — 站内搜索：按需加载索引，关键词匹配 */
(function (w, d) {
  'use strict';
  var dialog = d.getElementById('search-dialog');
  if (!dialog) return;
  var input = d.getElementById('search-input');
  var list = d.getElementById('search-results');
  var hint = d.getElementById('search-hint');
  var base = 'assets/';
  if (d.currentScript && d.currentScript.src) base = d.currentScript.src.replace(/js\/search\.js.*$/, '');
  var root = base.replace(/assets\/$/, '');
  var index = null;
  var loading = false;

  function load(cb) {
    if (index) { cb(); return; }
    if (loading) return;
    loading = true;
    var s = d.createElement('script');
    s.src = base + 'js/search-index.js';
    s.onload = function () { index = w.PL_SEARCH || []; cb(); };
    s.onerror = function () { loading = false; hint.textContent = '搜索索引加载失败，请稍后再试。'; };
    d.head.appendChild(s);
  }

  function snippet(text, q) {
    var pos = text.toLowerCase().indexOf(q);
    var start = Math.max(0, pos - 24);
    var part = text.slice(start, start + 90);
    if (start > 0) part = '…' + part;
    return part;
  }

  function addHighlighted(parent, text, q) {
    var lower = text.toLowerCase();
    var pos = lower.indexOf(q);
    if (pos < 0) { parent.textContent = text; return; }
    parent.appendChild(d.createTextNode(text.slice(0, pos)));
    var m = d.createElement('mark');
    m.textContent = text.slice(pos, pos + q.length);
    parent.appendChild(m);
    parent.appendChild(d.createTextNode(text.slice(pos + q.length)));
  }

  function run() {
    var q = input.value.trim().toLowerCase();
    list.innerHTML = '';
    if (!q) { hint.hidden = false; hint.textContent = '输入关键词，例如「光圈」「三分法」「微单」。'; return; }
    if (!index) { hint.hidden = false; hint.textContent = '正在加载索引…'; return; }
    var hits = [];
    for (var i = 0; i < index.length; i++) {
      var e = index[i];
      var t = e.t.toLowerCase();
      var x = (e.x || '').toLowerCase();
      var s = (e.s || '').toLowerCase();
      var rank = t.indexOf(q) >= 0 ? 0 : (s.indexOf(q) >= 0 ? 1 : (x.indexOf(q) >= 0 ? 2 : -1));
      if (rank >= 0) hits.push({ e: e, rank: rank, order: i });
    }
    hits.sort(function (a, b) { return a.rank - b.rank || a.order - b.order; });
    hits = hits.slice(0, 12);
    if (!hits.length) { hint.hidden = false; hint.textContent = '没有找到「' + input.value.trim() + '」相关内容。'; return; }
    hint.hidden = true;
    hits.forEach(function (h) {
      var li = d.createElement('li');
      var a = d.createElement('a');
      a.href = root + h.e.u;
      var kind = d.createElement('span');
      kind.className = 'kind';
      kind.textContent = h.e.k + (h.e.s ? ' · ' + h.e.s : '');
      var title = d.createElement('strong');
      addHighlighted(title, h.e.t, q);
      var snip = d.createElement('span');
      snip.className = 'snip';
      addHighlighted(snip, snippet(h.e.x || '', q), q);
      a.appendChild(kind);
      a.appendChild(title);
      a.appendChild(snip);
      li.appendChild(a);
      list.appendChild(li);
    });
  }

  function open() {
    if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open', '');
    load(function () { input.focus(); run(); });
  }
  function close() {
    if (dialog.close && dialog.open) dialog.close(); else dialog.removeAttribute('open');
  }

  w.PL_SEARCH_UI = { open: open, close: close };
  input.addEventListener('input', function () { if (!index) load(run); else run(); });
  dialog.addEventListener('click', function (e) { if (e.target === dialog) close(); });
  var form = dialog.querySelector('form');
  if (form) form.addEventListener('submit', function (e) { e.preventDefault(); close(); });
})(window, document);
