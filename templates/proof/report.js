(function () {
  var report = document.body.dataset.report;
  var key = 'phaseproof:' + report;
  var saved = document.getElementById('saved');
  var cases = Array.prototype.slice.call(document.querySelectorAll('[data-case]'));
  var state = {};
  var store = null;
  document.documentElement.className = 'js';

  function tell(ok) {
    saved.textContent = ok ? 'Your ticks and notes are saved in this browser.' : 'Not saved: this browser does not let this page store anything. Export before you close it.';
    saved.setAttribute('data-state', ok ? 'saved' : 'unsaved');
  }
  try {
    store = window.localStorage;
    store.setItem(key + ':probe', '1');
    store.removeItem(key + ':probe');
    var found = JSON.parse(store.getItem(key) || '{}');
    if (found && typeof found === 'object') state = found;
  } catch (e) {
    if (e.name !== 'SyntaxError') store = null;
  }
  tell(Boolean(store));

  function count() {
    var done = cases.filter(function (c) { return c.querySelector('input').checked; }).length;
    document.getElementById('checked').textContent = done + ' of ' + cases.length + ' checked by you.';
  }
  function save() {
    cases.forEach(function (c) {
      state[c.dataset.case] = { checked: c.querySelector('input').checked, note: c.querySelector('textarea').value };
    });
    try {
      if (store) store.setItem(key, JSON.stringify(state));
      tell(Boolean(store));
    } catch (e) {
      tell(false);
    }
    count();
  }
  cases.forEach(function (c) {
    var was = state[c.dataset.case];
    var box = c.querySelector('input');
    var note = c.querySelector('textarea');
    if (was) {
      box.checked = was.checked === true;
      note.value = typeof was.note === 'string' ? was.note : '';
    }
    box.addEventListener('change', save);
    note.addEventListener('input', save);
  });
  count();

  document.getElementById('export').addEventListener('click', function () {
    var out = {
      report: report,
      phase: document.body.dataset.phase,
      exportedAt: new Date().toISOString(),
      cases: cases.map(function (c) {
        return { case: c.dataset.case, title: c.dataset.title, checked: c.querySelector('input').checked, note: c.querySelector('textarea').value };
      })
    };
    var link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2) + '\n'], { type: 'application/json' }));
    link.download = 'proof-checks-phase-' + out.phase + '.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
  });
})();
