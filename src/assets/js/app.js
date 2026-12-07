/* 光影课堂 — 导航、外观、进度展示 */
(function (w, d) {
  'use strict';
  var PL = w.PL;
  function $(sel, root) { return (root || d).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || d).querySelectorAll(sel)); }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  /* 主菜单 */
  var toggle = $('.nav-toggle');
  var nav = $('#site-nav');
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      var open = nav.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.setAttribute('aria-label', open ? '关闭主菜单' : '打开主菜单');
    });
  }

  /* 深浅外观 */
  var themeBtn = $('[data-toggle-theme]');
  function currentTheme() {
    return d.documentElement.getAttribute('data-theme') ||
      (w.matchMedia && w.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  }
  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      var next = currentTheme() === 'dark' ? 'light' : 'dark';
      d.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('pl.theme', next); } catch (e) { /* 忽略 */ }
    });
  }

  /* 搜索入口 */
  var openSearch = $('[data-open-search]');
  if (openSearch) openSearch.addEventListener('click', function () { if (w.PL_SEARCH_UI) w.PL_SEARCH_UI.open(); });

  var SITE = w.PL_SITE || null;
  var stageLessons = {};
  var lessonById = {};
  if (SITE) {
    SITE.stages.forEach(function (s) { stageLessons[s.id] = s.lessons; });
    SITE.lessons.forEach(function (l) { lessonById[l.id] = l; });
  }

  function renderProgressBars() {
    $$('[data-stage-progress]').forEach(function (el) {
      var id = el.getAttribute('data-stage-progress');
      var ids = stageLessons[id] || [];
      if (!ids.length) return;
      var done = PL.countCompleted(ids);
      var pct = Math.round(done / ids.length * 100);
      var bar = $('.progress-bar', el);
      var span = $('.progress-bar span', el);
      var text = $('.progress-text', el);
      if (span) span.style.width = pct + '%';
      if (bar) bar.setAttribute('aria-valuenow', String(pct));
      if (text) {
        text.textContent = done === 0 ? '尚未开始' :
          (done === ids.length ? '已学完全部 ' + ids.length + ' 课时' : '已学完 ' + done + ' / ' + ids.length + ' 课时（' + pct + '%）');
      }
    });
  }

  function renderLessonStates() {
    $$('[data-lesson-state]').forEach(function (el) {
      var host = el.closest('[data-lesson]');
      var id = host ? host.getAttribute('data-lesson') : null;
      var done = id ? PL.isCompleted(id) : false;
      el.textContent = done ? '已学完' : '未学完';
      el.classList.toggle('is-done', done);
      if (host) host.classList.toggle('is-done', done);
    });
  }

  /* 课时页 */
  var article = $('.lesson[data-lesson]');
  if (article) {
    var id = article.getAttribute('data-lesson');
    var btn = $('[data-complete]');
    var hw = $('[data-homework]');
    var syncLesson = function () {
      if (btn) {
        var done = PL.isCompleted(id);
        btn.setAttribute('aria-pressed', done ? 'true' : 'false');
        btn.textContent = done ? '已学完（点击取消）' : '标记为已学完';
      }
      if (hw) hw.checked = PL.isHomeworkDone(id);
    };
    if (btn) btn.addEventListener('click', function () { PL.setCompleted(id, !PL.isCompleted(id)); });
    if (hw) hw.addEventListener('change', function () { PL.setHomework(id, hw.checked); });
    syncLesson();
    PL.on(syncLesson);
  }

  /* 首页摘要 */
  var summary = $('[data-progress-summary]');
  function renderSummary() {
    if (!summary || !SITE) return;
    var total = SITE.lessons.length;
    var done = PL.countCompleted(SITE.lessons.map(function (l) { return l.id; }));
    var hw = Object.keys(PL.state().homework).length;
    if (!done && !hw) {
      summary.innerHTML = '<p class="muted">还没有开始学习。点「从第一课开始」，学完一课再回来看看。</p>';
      return;
    }
    summary.innerHTML = '<div class="stat-row">' +
      '<div class="stat"><b>' + done + ' / ' + total + '</b><span>已学完课时</span></div>' +
      '<div class="stat"><b>' + hw + ' / ' + total + '</b><span>已完成练习</span></div></div>';
  }

  /* 进度页 */
  var statsEl = $('[data-progress-stats]');
  function stat(value, label) { return '<div class="stat"><b>' + value + '</b><span>' + label + '</span></div>'; }
  function renderProgressPage() {
    if (!statsEl || !SITE) return;
    var ids = SITE.lessons.map(function (l) { return l.id; });
    var st = PL.state();
    var done = PL.countCompleted(ids);
    var hw = Object.keys(st.homework).length;
    var qz = st.quiz;
    var qzKeys = Object.keys(qz);
    var qzRight = 0; var qzTotal = 0;
    qzKeys.forEach(function (k) { qzRight += qz[k].score || 0; qzTotal += qz[k].total || 0; });
    statsEl.innerHTML = stat(done + ' / ' + ids.length, '已学完课时') + stat(hw + ' / ' + ids.length, '已完成练习') +
      stat(qzKeys.length + ' / ' + ids.length, '已做测验') + stat(qzTotal ? Math.round(qzRight / qzTotal * 100) + '%' : '—', '测验正确率');

    var stagesEl = $('[data-progress-stages]');
    stagesEl.innerHTML = SITE.stages.map(function (s) {
      var n = PL.countCompleted(s.lessons);
      var pct = Math.round(n / s.lessons.length * 100);
      return '<div class="stage-progress-row"><a href="' + s.url + '">' + esc(s.title) + '</a>' +
        '<div class="progress" data-stage-progress="' + s.id + '"><div class="progress-bar" role="progressbar" aria-label="阶段进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><span style="width:' + pct + '%"></span></div><p class="progress-text"></p></div></div>';
    }).join('');
    renderProgressBars();

    var hwEl = $('[data-homework-list]');
    var byStage = {};
    SITE.lessons.forEach(function (l) { (byStage[l.stage] = byStage[l.stage] || []).push(l); });
    hwEl.innerHTML = SITE.stages.map(function (s, i) {
      var list = byStage[s.id] || [];
      var done = list.filter(function (l) { return PL.isHomeworkDone(l.id); }).length;
      var open = done > 0 || i === 0;
      return '<details class="hw-stage"' + (open ? ' open' : '') + '><summary><span>' + esc(s.title) + '</span><span class="hw-count">已完成 ' + done + ' / ' + list.length + '</span></summary>' +
        '<ul class="homework-list">' + list.map(function (l) {
          var on = PL.isHomeworkDone(l.id);
          return '<li class="' + (on ? 'is-done' : '') + '"><input type="checkbox" id="hw-' + l.id + '" data-hw-toggle="' + l.id + '"' + (on ? ' checked' : '') + '>' +
            '<div><div class="hw-title"><label for="hw-' + l.id + '"><a href="' + l.url + '">' + esc(l.title) + '</a></label></div>' +
            (l.exercise ? '<div class="hw-text">' + esc(l.exercise) + '</div>' : '') + '</div></li>';
        }).join('') + '</ul></details>';
    }).join('');

    var qEl = $('[data-quiz-list]');
    var rows = SITE.lessons.filter(function (l) { return qz[l.id]; });
    qEl.innerHTML = rows.length ? rows.map(function (l) {
      return '<div class="quiz-row"><a href="' + l.url + '">' + esc(l.stageTitle) + ' · ' + esc(l.title) + '</a><span>' + qz[l.id].score + ' / ' + qz[l.id].total + '</span></div>';
    }).join('') : '<p class="muted">还没有做过测验。</p>';
  }

  var hwList = $('[data-homework-list]');
  if (hwList) {
    hwList.addEventListener('change', function (e) {
      var id = e.target && e.target.getAttribute ? e.target.getAttribute('data-hw-toggle') : null;
      if (id) PL.setHomework(id, e.target.checked);
    });
  }

  var exportBtn = $('[data-export]');
  var importInput = $('[data-import-file]');
  var resetBtn = $('[data-reset]');
  var msg = $('[data-progress-msg]');
  function say(text, ok) { if (msg) { msg.textContent = text; msg.className = 'msg ' + (ok ? 'ok' : 'bad'); } }
  if (exportBtn) {
    exportBtn.addEventListener('click', function () {
      var blob = new Blob([PL.exportJSON()], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = d.createElement('a');
      a.href = url;
      a.download = 'photography-progress-' + new Date().toISOString().slice(0, 10) + '.json';
      d.body.appendChild(a);
      a.click();
      d.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      say('已导出进度文件。', true);
    });
  }
  if (importInput) {
    importInput.addEventListener('change', function () {
      var f = importInput.files && importInput.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        var r = PL.importJSON(String(reader.result || ''));
        say(r.msg, r.ok);
        importInput.value = '';
      };
      reader.onerror = function () { say('读取文件失败。', false); };
      reader.readAsText(f);
    });
  }
  if (resetBtn) {
    resetBtn.addEventListener('click', function () {
      if (w.confirm('确定要清空本机保存的全部进度吗？此操作无法撤销，建议先导出备份。')) {
        PL.reset();
        say('进度已清空。', true);
      }
    });
  }

  function renderAll() {
    renderProgressBars();
    renderLessonStates();
    renderSummary();
    renderProgressPage();
  }
  renderAll();
  PL.on(renderAll);
})(window, document);
