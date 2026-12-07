/* 光影课堂 — 课时测验：即时反馈，成绩写入进度 */
(function (w, d) {
  'use strict';
  var root = d.querySelector('[data-quiz-root]');
  if (!root) return;
  var article = d.querySelector('.lesson[data-lesson]');
  var lessonId = article ? article.getAttribute('data-lesson') : '';
  var quiz = [];
  try { quiz = JSON.parse(d.getElementById('quiz-data').textContent || '[]'); } catch (e) { quiz = []; }
  if (!Array.isArray(quiz) || !quiz.length) {
    root.innerHTML = '<p class="placeholder-note">这一课的测验正在编写中。</p>';
    return;
  }
  var saved = w.PL.getQuiz(lessonId) || { answers: {}, score: 0, total: quiz.length };
  var answers = {};
  var nodes = [];

  function el(tag, cls, text) {
    var n = d.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  var scoreLine = el('p', 'quiz-score');
  scoreLine.setAttribute('role', 'status');
  root.appendChild(scoreLine);

  function mark(i, j) {
    var n = nodes[i];
    var right = quiz[i].answer === j;
    n.options.forEach(function (opt, k) {
      opt.input.checked = k === j;
      opt.label.classList.toggle('is-correct', k === quiz[i].answer && k === j);
      opt.label.classList.toggle('is-wrong', k === j && !right);
    });
    n.fb.hidden = false;
    n.fb.className = 'quiz-feedback ' + (right ? 'ok' : 'bad');
    n.fb.textContent = (right ? '答对了。' : '答错了，正确答案是「' + quiz[i].options[quiz[i].answer] + '」。') + (quiz[i].explain ? ' ' + quiz[i].explain : '');
  }

  function refreshScore() {
    var answered = Object.keys(answers).length;
    var right = 0;
    Object.keys(answers).forEach(function (k) { if (quiz[k].answer === answers[k]) right++; });
    scoreLine.textContent = answered === quiz.length
      ? '本课测验：答对 ' + right + ' / ' + quiz.length + ' 题。成绩已保存到「我的进度」。'
      : '已答 ' + answered + ' / ' + quiz.length + ' 题。';
    if (answered === quiz.length) w.PL.setQuiz(lessonId, answers, right, quiz.length);
  }

  quiz.forEach(function (item, i) {
    var fs = el('fieldset', 'quiz-item');
    fs.appendChild(el('legend', '', (i + 1) + '. ' + item.q));
    var box = el('div', 'quiz-options');
    var opts = [];
    item.options.forEach(function (text, j) {
      var label = el('label', 'quiz-option');
      var input = el('input');
      input.type = 'radio';
      input.name = 'quiz-' + i;
      input.value = String(j);
      label.appendChild(input);
      label.appendChild(el('span', '', text));
      box.appendChild(label);
      input.addEventListener('change', function () {
        answers[i] = j;
        mark(i, j);
        refreshScore();
      });
      opts.push({ label: label, input: input });
    });
    var fb = el('p', 'quiz-feedback');
    fb.hidden = true;
    fs.appendChild(box);
    fs.appendChild(fb);
    root.appendChild(fs);
    nodes.push({ options: opts, fb: fb });
  });

  Object.keys(saved.answers || {}).forEach(function (k) {
    var i = parseInt(k, 10);
    if (i >= 0 && i < quiz.length) { answers[i] = saved.answers[k]; mark(i, saved.answers[k]); }
  });
  refreshScore();
})(window, document);
