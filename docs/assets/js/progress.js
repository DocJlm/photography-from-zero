/* 光影课堂 — 进度存储：localStorage，支持导出与导入 */
(function (w) {
  'use strict';
  var KEY = 'photolearn.progress.v1';
  var listeners = [];
  var memory = null;

  function blank() { return { version: 1, completed: {}, homework: {}, quiz: {}, framing: {}, updatedAt: null }; }
  function normalize(s) {
    var out = blank();
    if (!s || typeof s !== 'object') return out;
    ['completed', 'homework', 'quiz', 'framing'].forEach(function (k) {
      if (s[k] && typeof s[k] === 'object' && !Array.isArray(s[k])) out[k] = s[k];
    });
    out.updatedAt = typeof s.updatedAt === 'string' ? s.updatedAt : null;
    return out;
  }
  function read() {
    try { var raw = w.localStorage.getItem(KEY); if (raw) return normalize(JSON.parse(raw)); } catch (e) { /* 读取失败时用内存兜底 */ }
    return memory ? normalize(memory) : blank();
  }
  var state = read();
  function persist() {
    state.updatedAt = new Date().toISOString();
    try { w.localStorage.setItem(KEY, JSON.stringify(state)); memory = null; }
    catch (e) { memory = JSON.parse(JSON.stringify(state)); }
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](state); } catch (err) { if (w.console) w.console.error(err); }
    }
  }

  w.PL = {
    state: function () { return state; },
    on: function (fn) { listeners.push(fn); },
    isCompleted: function (id) { return !!state.completed[id]; },
    setCompleted: function (id, on) { if (on) state.completed[id] = true; else delete state.completed[id]; persist(); },
    isHomeworkDone: function (id) { return !!state.homework[id]; },
    setHomework: function (id, on) { if (on) state.homework[id] = true; else delete state.homework[id]; persist(); },
    getQuiz: function (id) { return state.quiz[id] || null; },
    setQuiz: function (id, answers, score, total) { state.quiz[id] = { answers: answers, score: score, total: total }; persist(); },
    getFraming: function (id) { return state.framing[id] || null; },
    setFraming: function (id, score, total) { state.framing[id] = { score: score, total: total, done: score === total }; persist(); },
    countCompleted: function (ids) { var n = 0; for (var i = 0; i < ids.length; i++) if (state.completed[ids[i]]) n++; return n; },
    exportJSON: function () { return JSON.stringify(state, null, 2); },
    importJSON: function (text) {
      var data;
      try { data = JSON.parse(text); } catch (e) { return { ok: false, msg: '文件不是有效的 JSON。' }; }
      if (!data || typeof data !== 'object' || (!data.completed && !data.homework && !data.quiz && !data.framing)) {
        return { ok: false, msg: '这份数据里没有进度记录。' };
      }
      state = normalize(data);
      persist();
      return { ok: true, msg: '进度已导入。' };
    },
    reset: function () { state = blank(); persist(); }
  };
})(window);
