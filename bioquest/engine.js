/* BioQuest – Entdecke das Leben. Lernlogik; alle Inhalte kommen aus content/*.json. */
(() => {
  'use strict';
  const KEY = 'bioquest-v1', DAY = 864e5, INTERVALS = [1, 3, 7, 30];
  const $ = (sel, el = document) => el.querySelector(sel), $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const shuffle = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
  const today = () => new Date().toISOString().slice(0, 10);
  const fmtDate = t => new Date(t).toLocaleDateString('de-DE');
  const view = () => $('#view');

  // ---------------- State ----------------
  const blank = () => ({ v: 1, goals: {}, q: {}, lessons: {}, tests: [], checks: {}, time: {}, lexikon: {}, badges: {}, atlasSeen: {},
    settings: { sound: true, hint: 'off' }, school: { current: [] }, parentTests: [], missed: [], reviews: 0, lastVariant: {} });
  let S = blank(), storageOk = true;
  try { const raw = localStorage.getItem(KEY); if (raw) S = { ...blank(), ...JSON.parse(raw) }; } catch { storageOk = false; }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { storageOk = false; showStorageWarning(); } }
  function showStorageWarning() { const w = $('#storage-warning'); if (w) w.hidden = storageOk; }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  // ---------------- Content ----------------
  let CUR = null, GL = null, SRC = null; const MODS = {};
  const BUILD = document.querySelector('meta[name="bioquest-build"]')?.content || '';
  const versioned = url => BUILD ? url + (url.includes('?') ? '&' : '?') + 'v=' + BUILD : url;
  async function loadJSON(url) { const r = await fetch(versioned(url), { cache: 'no-cache' }); if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); }
  async function loadContent() {
    [CUR, GL, SRC] = await Promise.all([loadJSON('content/curriculum.json'), loadJSON('content/glossar.json'), loadJSON('content/sources.json'), window.BioSkeletons.ready]);
    for (const [id, url] of Object.entries(CUR.available)) MODS[id] = await loadJSON(url);
  }
  const allLessons = () => Object.values(MODS).flatMap(m => m.lessons.map(l => ({ ...l, module: m })));
  const lessonById = id => allLessons().find(l => l.id === id);
  // All question items of a module with metadata
  function questionPool(mod, { lessons = null, includeCheck = true, includeFree = true } = {}) {
    const out = [];
    for (const l of mod.lessons) if (!lessons || lessons.includes(l.id)) for (const q of l.pruefen) out.push({ ...q, lesson: l.id });
    if (includeCheck) for (const q of mod.check) { const l = mod.lessons.find(x => x.goals.includes(q.goal)); if (!lessons || lessons.includes(l.id)) out.push({ ...q, lesson: l.id }); }
    if (includeFree) for (const q of mod.freeTasks || []) { const l = mod.lessons.find(x => x.goals.includes(q.goal)); if (!lessons || lessons.includes(l.id)) out.push({ ...q, type: 'free', lesson: l.id }); }
    return out;
  }

  // ---------------- Sound ----------------
  let ac = null;
  function tone(ok) {
    if (!S.settings.sound) return;
    try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = ok ? 660 : 220; o.type = 'sine'; g.gain.setValueAtTime(0.06, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.25);
      o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.26); } catch { }
  }

  // ---------------- Active time ----------------
  let lastTick = Date.now(), lastInput = Date.now();
  for (const ev of ['pointerdown', 'keydown', 'scroll', 'input']) addEventListener(ev, () => { lastInput = Date.now(); }, { passive: true });
  function tick() { const n = Date.now(), gap = (n - lastTick) / 1000; lastTick = n;
    if (!document.hidden && n - lastInput < 60000 && gap > 0 && gap < 20) { S.time[today()] = (S.time[today()] || 0) + gap; save(); } }
  setInterval(tick, 10000); document.addEventListener('visibilitychange', tick);

  // ---------------- Learning objectives & spaced repetition ----------------
  function goalRec(id) { return S.goals[id] || (S.goals[id] = { n: 0, right: 0, first: 0, hinted: 0, wrong: 0, stage: null, due: null, last: null, errs: {} }); }
  // Record one answer. kind: 'lesson'|'review'|'test'|'check'
  function record(q, ok, { hints = 0, kind = 'lesson', variant = 'v1' } = {}) {
    const g = goalRec(q.goal), now = Date.now(), qs = S.q[q.id] || (S.q[q.id] = { n: 0, ok: 0, wrong: 0 });
    qs.n++; if (ok) qs.ok++; else qs.wrong++;
    S.lastVariant[q.id] = variant;
    g.n++; g.last = now;
    if (ok && !hints) { g.right++; if (g.n === 1 || g.lastOk !== false) g.first++; }
    if (ok && hints) g.hinted++;
    if (!ok) { g.wrong++; g.errs[q.id] = (g.errs[q.id] || 0) + 1; }
    // Spacing: only an independent correct answer on a due goal advances; wrong answers reset (points are never taken away).
    if (!ok) { g.stage = -1; g.due = now + DAY; }
    else if (hints) { if (g.stage == null) g.stage = -1; g.due = Math.min(g.due || Infinity, now + DAY); }
    else if (g.stage == null || g.stage === -1) { g.stage = 0; g.due = now + DAY; }
    else if (g.due <= now) { g.stage = Math.min(4, g.stage + 1); g.due = g.stage >= 4 ? now + 30 * DAY : now + INTERVALS[g.stage] * DAY; if (kind === 'review') S.reviews++; }
    g.lastOk = ok;
    save();
  }
  function goalStatus(id) {
    const g = S.goals[id]; if (!g || !g.n) return 'neu';
    if (g.stage === -1 || (g.due && g.due <= Date.now() && g.stage < 2)) return 'wiederholen';
    if (g.stage >= 2) return g.due <= Date.now() ? 'wiederholen' : 'sicher';
    return 'arbeit';
  }
  const STATUS = { neu: 'Noch nicht gelernt', arbeit: 'In Bearbeitung', wiederholen: 'Wiederholung nötig', sicher: 'Sicher verstanden' };
  function lessonStatus(l) {
    const st = l.goals.map(goalStatus), done = !!S.lessons[l.id]?.done;
    if (!done && st.every(s => s === 'neu')) return 'neu';
    if (st.includes('wiederholen')) return 'wiederholen';
    const checkOk = (S.checks[l.module?.id || 'skelett'] || []).some(c => c.passed && c.at > (S.lessons[l.id]?.done || Infinity));
    if (done && (st.every(s => s === 'sicher') || (checkOk && !st.includes('neu')))) return 'sicher';
    return 'arbeit';
  }
  const chip = s => '<span class="status st-' + s + '">' + STATUS[s] + '</span>';
  const dueGoals = () => Object.entries(S.goals).filter(([, g]) => g.due && g.due <= Date.now()).map(([id]) => id);

  // ---------------- Family sync bridge ----------------
  const FL = () => window.FamilyLearning;
  const EXAM_COUNT = 24, CHECK_COUNT = 10, LESSON_COUNT = 5; // must match server-catalog counts
  // The family adapter must speak the API this page was built for. An older adapter (e.g. served from an old
  // service-worker cache) would build a wrong lesson_id, so results then wait here and are sent after the update.
  const ADAPTER_API = 4, QUEUED_NOTE = '<p class="muted">Ergebnis ist gespeichert. Es wird an das Familienprofil übertragen, sobald die App vollständig aktualisiert ist.</p>';
  const adapterOk = () => { const f = FL(); return !!(f && f.api === ADAPTER_API && f.begin && f.complete); };
  async function deliver(job) {
    // The attempt identity is created once and kept with the job, so a repeated hand-over reuses the same
    // event_id (the adapter then keeps the existing record instead of creating a second event).
    if (!job.identity) {
      const identity = FL().begin(job.items.map(() => ({})), { lessonId: job.lessonId });
      if (!identity || identity.lesson_id !== job.lessonId) throw new Error('adapter_mismatch');
      job.identity = identity; save();
    }
    const items = job.items;
    const round = { familyAttempt: job.identity, familyCompletedAt: job.completedAt, list: items, results: items, rev: false, right: items.filter(i => i.ok).length,
      evidence: items.map(i => ({ question_id: i.qid, variant_id: i.variant || 'v1', choice_id: i.ok ? 0 : 1, hints: i.hints || 0 })),
      materialVersion: job.materialVersion, holdTopic: job.holdTopic, hints: items.reduce((a, i) => a + (i.hints || 0), 0) };
    await FL().complete(round);
  }
  // Every result goes through one ordered outbox in bioquest-v1 (localStorage). It is handed to the family adapter
  // in completion order, only when the adapter has the expected API. If the adapter is missing or older,
  // results stay here and are handed over on a later start.
  let draining = Promise.resolve(), lastDrainError = null;
  function drainOutbox() {
    draining = draining.then(async () => {
      lastDrainError = null;
      while ((S.familyOutbox || []).length && adapterOk()) {
        try { await deliver(S.familyOutbox[0]); } catch (e) { lastDrainError = e.message; return; }
        S.familyOutbox.shift(); save();
      }
    });
    return draining;
  }
  async function sendEvent({ lessonId, items, holdTopic, kind }) {
    // items: [{qid, variant, ok, hints}]. Only the stable question IDs and correctness leave the device.
    const job = { lessonId, items: items.map(i => ({ qid: i.qid, variant: i.variant || 'v1', ok: !!i.ok, hints: i.hints || 0 })), holdTopic, kind,
      materialVersion: Object.values(MODS)[0]?.version, completedAt: new Date().toISOString() };
    (S.familyOutbox = S.familyOutbox || []).push(job); save();
    await drainOutbox();
    if (!S.familyOutbox.includes(job)) return { saved: true, kind };
    return lastDrainError && lastDrainError !== 'adapter_mismatch' ? { queued: true, error: lastDrainError, kind } : { queued: true, kind };
  }

  // ---------------- Shell / routing ----------------
  let route = { name: 'home' };
  function go(name, params = {}) { tick(); route = { name, ...params }; render(); window.scrollTo(0, 0); }
  function render() {
    const cur = { lesson: 'module', atlas: 'module', check: 'module', missed: 'gaps' }[route.name] || route.name;
    $$('nav.main button').forEach(b => b.setAttribute('aria-current', String(b.dataset.go === cur)));
    const r = ROUTES[route.name] || ROUTES.home; r(route);
  }
  function header(title, back = 'home') { return '<div class="crumb"><button class="link" data-go="' + back + '">← Zurück</button></div><h2>' + esc(title) + '</h2>'; }

  // ---------------- Term popovers & translations ----------------
  function termButton(t, label) { return '<button class="term" data-term="' + esc(t) + '">' + esc(label || t) + '</button>'; }
  function linkTerms(text, terms) {
    let out = esc(text); const used = new Set();
    for (const t of [...terms].sort((a, b) => b.length - a.length)) {
      if (used.has(t)) continue; const re = new RegExp('(^|[^\\wäöüÄÖÜß>])(' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')(?![\\wäöüß])');
      if (re.test(out)) { out = out.replace(re, (m, a, b) => a + '\u0001' + t + '\u0002' + b + '\u0003'); used.add(t); }
    }
    return out.replace(/\u0001(.*?)\u0002(.*?)\u0003/g, (m, t, label) => termButton(t, label));
  }
  function termInfo(t) {
    const g = GL.terms[t]; if (!g) return '';
    const tr = S.settings.hint === 'uk' ? '<p class="tr">🇺🇦 ' + esc(g.uk) + '</p>' : S.settings.hint === 'ru' ? '<p class="tr">RU: ' + esc(g.ru) + '</p>' : '';
    return '<strong>' + esc(g.de) + '</strong><p>' + esc(g.def) + '</p>' + tr;
  }
  function popover(html, anchor) {
    $('#pop')?.remove(); const p = document.createElement('div'); p.id = 'pop'; p.className = 'pop'; p.setAttribute('role', 'dialog');
    p.innerHTML = html + '<button class="link" data-close>Schließen</button>'; document.body.append(p);
    const r = anchor.getBoundingClientRect(); p.style.top = (scrollY + r.bottom + 6) + 'px'; p.style.left = Math.max(8, Math.min(innerWidth - p.offsetWidth - 8, r.left)) + 'px';
    $('[data-close]', p).onclick = () => p.remove();
  }
  document.addEventListener('click', e => { const t = e.target.closest('.term'); if (t) { e.preventDefault(); popover(termInfo(t.dataset.term), t); return; }
    if (!e.target.closest('#pop')) $('#pop')?.remove(); });

  // ---------------- Atlas ----------------
  const SPECIES = { mensch: 'Mensch', hund: 'Hund', katze: 'Katze', pferd: 'Pferd' };
  function boneInfo(species, id) {
    const b = GL.bones[id]; if (!b) return '';
    const note = GL.notes[species]?.[id];
    return '<strong>' + esc(b.name) + '</strong> ' + (GL.terms[b.term] ? termButton(b.term, 'ⓘ') : '') + '<p><b>Lage:</b> ' + esc(b.pos) + '</p><p><b>Aufgabe:</b> ' + esc(b.func) + '</p>' + (note ? '<p class="note">' + esc(note) + '</p>' : '');
  }
  // Interactive atlas widget. opts: {species, highlight, compare, onTap(id), fixed}
  function atlasWidget(el, opts = {}) {
    let species = opts.species || 'hund', body = 0.16, zoom = 1, hl = opts.highlight || [], schema = false;
    const draw = () => {
      const photo = !schema && BioSkeletons.hasPhoto(species, [...(opts.need || []), ...hl]);
      S.atlasSeen[species] = 1; save();
      el.innerHTML = (opts.fixed ? '' : '<div class="tabs" role="tablist">' + Object.entries(SPECIES).map(([k, v]) => '<button role="tab" data-sp="' + k + '" aria-selected="' + (k === species) + '">' + v + '</button>').join('') + '</div>') +
        '<div class="atlas-tools">' + (BioSkeletons.hasPhoto(species, [...(opts.need || []), ...hl]) ? '<button data-view aria-pressed="' + schema + '">' + (photo ? 'Schema zeigen' : 'Echtes Bild zeigen') + '</button>' : '') +
        (photo ? '' : '<label>Außenansicht <input type="range" min="0" max="100" value="' + Math.round(body * 100) + '" data-body aria-label="Körperumriss einblenden"></label>') +
        '<button data-zoom="1" aria-label="Vergrößern">＋</button><button data-zoom="-1" aria-label="Verkleinern">－</button></div>' +
        '<div class="atlas-frame"><div class="atlas-inner" style="width:' + (zoom * 100) + '%">' + BioSkeletons.render(species, { highlight: hl, outline: body, interactive: true, need: opts.need, schema, label: 'Skelett: ' + SPECIES[species] }) + '</div></div>' +
        '<div class="bone-info" aria-live="polite">' + (opts.onTap ? '' : 'Tippe auf einen Knochen, um mehr zu erfahren.') + '</div>';
      const svg = $('svg', el); svg.setAttribute('data-interactive', '');
      $$('[data-sp]', el).forEach(b => b.onclick = () => { species = b.dataset.sp; draw(); });
      const vb = $('[data-view]', el); if (vb) vb.onclick = () => { schema = !schema; draw(); };
      const bs = $('[data-body]', el); if (bs) bs.oninput = e => { body = e.target.value / 100; $$('.body', el).forEach(p => p.style.opacity = body); };
      $$('[data-zoom]', el).forEach(b => b.onclick = () => { zoom = Math.max(1, Math.min(3, zoom + Number(b.dataset.zoom) * 0.5)); $('.atlas-inner', el).style.width = (zoom * 100) + '%'; });
      const tap = g => { const id = g.dataset.bone; if (opts.onTap) opts.onTap(id, g, species); else { $$('.bone.hl', el).forEach(x => x.classList.remove('hl')); g.classList.add('hl'); $('.bone-info', el).innerHTML = boneInfo(species, id); } };
      svg.addEventListener('click', e => { const g = e.target.closest('.bone'); if (g) tap(g); });
      svg.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('.bone')) { e.preventDefault(); tap(e.target.closest('.bone')); } });
    };
    draw();
    return { setHighlight(ids) { hl = ids; draw(); }, el, get species() { return species; } };
  }

  // ---------------- Exercises (Ausprobieren) ----------------
  // Each exercise calls done({ok, hints}) once finished.
  const EX = {};
  EX.tapbone = (el, ex, done) => {
    let i = 0, errors = 0, hints = 0, errHere = 0;
    el.innerHTML = '<p class="task">' + esc(ex.prompt) + '</p><p class="ask" aria-live="polite"></p><div class="atlas-box"></div><p class="fb" aria-live="polite"></p>';
    const ask = () => { $('.ask', el).innerHTML = 'Tippe auf: <strong>' + esc(GL.bones[ex.bones[i]].name) + '</strong> <span class="muted">(' + (i + 1) + '/' + ex.bones.length + ')</span>'; };
    const w = atlasWidget($('.atlas-box', el), { species: ex.atlas, fixed: true, need: ex.bones, onTap: (id, g) => {
      if (i >= ex.bones.length) return;
      if (id === ex.bones[i]) { g.classList.add('ok'); tone(true); $('.fb', el).textContent = 'Richtig: ' + GL.bones[id].name + '. ' + GL.bones[id].func; i++; errHere = 0;
        if (i === ex.bones.length) { $('.ask', el).textContent = 'Geschafft!'; done({ ok: errors === 0, hints }); } else ask(); }
      else { errors++; errHere++; tone(false); g.classList.add('bad'); setTimeout(() => g.classList.remove('bad'), 700);
        $('.fb', el).textContent = 'Das ist: ' + (GL.bones[id]?.name || id) + '. Versuch es noch einmal.';
        if (errHere >= 2) { hints++; const t = $('[data-bone="' + ex.bones[i] + '"]', el); t?.classList.add('hl'); $('.fb', el).textContent += ' Tipp: Der gesuchte Knochen leuchtet jetzt gelb.'; } } } });
    ask();
  };
  EX.label = (el, ex, done) => {
    const numbers = {}; ex.bones.forEach((b, i) => numbers[b] = i + 1);
    const names = shuffle(ex.bones.map(b => GL.bones[b].name));
    el.innerHTML = '<p class="task">' + esc(ex.prompt) + '</p><div class="atlas-static">' + BioSkeletons.render(ex.atlas, { numbers, outline: 0.1 }) + '</div><div class="label-grid">' +
      ex.bones.map((b, i) => '<label>' + (i + 1) + ' <select data-b="' + b + '"><option value="">– wählen –</option>' + names.map(n => '<option>' + esc(n) + '</option>').join('') + '</select></label>').join('') +
      '</div><button class="primary" data-check>Prüfen</button><p class="fb" aria-live="polite"></p>';
    let tries = 0;
    $('[data-check]', el).onclick = () => { tries++; let all = true;
      $$('select', el).forEach(s => { const ok = s.value === GL.bones[s.dataset.b].name; s.classList.toggle('good', ok); s.classList.toggle('warn', !ok); if (!ok) all = false; });
      tone(all); if (all) { $('.fb', el).textContent = 'Alles richtig beschriftet!'; $('[data-check]', el).disabled = true; done({ ok: tries === 1, hints: tries > 1 ? 1 : 0 }); }
      else $('.fb', el).textContent = 'Rot markierte Felder stimmen noch nicht. Sieh dir die Lage im Bild noch einmal an.'; };
  };
  EX.assemble = (el, ex, done) => {
    let i = 0, errors = 0; const chips = shuffle(ex.bones);
    el.innerHTML = '<p class="task">' + esc(ex.prompt) + '</p><div class="atlas-static"></div><div class="chips">' + chips.map(b => '<button data-b="' + b + '">' + esc(GL.bones[b].name) + '</button>').join('') + '</div><p class="fb" aria-live="polite"></p>';
    const paint = () => { $('.atlas-static', el).innerHTML = BioSkeletons.render(ex.atlas, { highlight: ex.bones.slice(0, i), dim: true, outline: 0.08, schema: true }); };
    paint();
    $$('.chips button', el).forEach(b => b.onclick = () => { if (b.dataset.b === ex.bones[i]) { b.disabled = true; b.classList.add('good'); i++; tone(true); paint();
        $('.fb', el).textContent = i === ex.bones.length ? 'Das Skelett ist vollständig!' : 'Richtig! Was kommt als Nächstes?'; if (i === ex.bones.length) done({ ok: errors === 0, hints: 0 }); }
      else { errors++; tone(false); b.classList.add('shake'); setTimeout(() => b.classList.remove('shake'), 500); $('.fb', el).textContent = 'Noch nicht – ' + GL.bones[b.dataset.b].name + ' kommt an eine andere Stelle.'; } });
  };
  EX.order = (el, ex, done) => {
    let i = 0, errors = 0;
    el.innerHTML = '<p class="task">' + esc(ex.prompt) + '</p><ol class="built"></ol><div class="chips">' + shuffle(ex.items).map(t => '<button>' + esc(t) + '</button>').join('') + '</div><p class="fb" aria-live="polite"></p>';
    $$('.chips button', el).forEach(b => b.onclick = () => { if (b.textContent === ex.items[i]) { b.disabled = true; b.classList.add('good'); $('.built', el).insertAdjacentHTML('beforeend', '<li>' + esc(b.textContent) + '</li>'); i++; tone(true);
        if (i === ex.items.length) { $('.fb', el).textContent = 'Richtige Reihenfolge!'; done({ ok: errors === 0, hints: 0 }); } }
      else { errors++; tone(false); $('.fb', el).textContent = '„' + b.textContent + '“ kommt später oder früher. Was folgt jetzt?'; } });
  };
  EX.match = (el, ex, done) => {
    let sel = null, left = ex.pairs.length, errors = 0;
    el.innerHTML = '<p class="task">' + esc(ex.prompt) + ' <span class="muted">Tippe links und dann rechts.</span></p><div class="match"><div>' + shuffle(ex.pairs.map(p => p[0])).map(t => '<button data-l="' + esc(t) + '">' + esc(t) + '</button>').join('') +
      '</div><div>' + shuffle(ex.pairs.map(p => p[1])).map(t => '<button data-r="' + esc(t) + '">' + esc(t) + '</button>').join('') + '</div></div><p class="fb" aria-live="polite"></p>';
    $$('[data-l]', el).forEach(b => b.onclick = () => { $$('[data-l]', el).forEach(x => x.classList.remove('sel')); sel = b; b.classList.add('sel'); });
    $$('[data-r]', el).forEach(b => b.onclick = () => { if (!sel) { $('.fb', el).textContent = 'Wähle zuerst links einen Begriff.'; return; }
      const pair = ex.pairs.find(p => p[0] === sel.dataset.l);
      if (pair[1] === b.dataset.r) { sel.disabled = b.disabled = true; sel.classList.add('good'); b.classList.add('good'); sel.classList.remove('sel'); sel = null; left--; tone(true);
        $('.fb', el).textContent = left ? 'Passt!' : 'Alle Paare gefunden!'; if (!left) done({ ok: errors === 0, hints: 0 }); }
      else { errors++; tone(false); $('.fb', el).textContent = 'Das passt nicht zusammen. Lies beide Karten noch einmal.'; } });
  };
  EX.sort = (el, ex, done) => {
    let sel = null, left = ex.items.length, errors = 0;
    el.innerHTML = '<p class="task">' + esc(ex.prompt) + ' <span class="muted">Tippe eine Karte und dann die passende Gruppe.</span></p><div class="chips">' + shuffle(ex.items).map(([t]) => '<button data-i="' + esc(t) + '">' + esc(t) + '</button>').join('') +
      '</div><div class="bins">' + ex.categories.map(c => '<div class="bin"><button class="primary" data-c="' + esc(c) + '">' + esc(c) + '</button><ul></ul></div>').join('') + '</div><p class="fb" aria-live="polite"></p>';
    $$('[data-i]', el).forEach(b => b.onclick = () => { $$('[data-i]', el).forEach(x => x.classList.remove('sel')); sel = b; b.classList.add('sel'); });
    $$('[data-c]', el).forEach(c => c.onclick = () => { if (!sel) { $('.fb', el).textContent = 'Wähle zuerst eine Karte.'; return; }
      const right = ex.items.find(([t]) => t === sel.dataset.i)[1];
      if (right === c.dataset.c) { c.nextElementSibling.insertAdjacentHTML('beforeend', '<li>' + esc(sel.dataset.i) + '</li>'); sel.remove(); sel = null; left--; tone(true);
        $('.fb', el).textContent = left ? 'Richtig sortiert!' : 'Alles sortiert!'; if (!left) done({ ok: errors === 0, hints: 0 }); }
      else { errors++; tone(false); $('.fb', el).textContent = '„' + sel.dataset.i + '“ gehört nicht zu ' + c.dataset.c + '.'; } });
  };
  EX.experiment = (el, ex, done) => {
    let bent = false, straight = false;
    el.innerHTML = '<p class="task">' + esc(ex.prompt) + '</p><div class="dia"></div><label class="slider">gestreckt <input type="range" min="0" max="100" value="0" aria-label="Arm beugen"> gebeugt</label><div class="after"></div>';
    const d = $('.dia', el), paint = v => { d.innerHTML = BioDiagrams.render('arm', { angle: v }); };
    paint(0);
    $('input', el).oninput = e => { const v = e.target.value / 100; paint(v); if (v > 0.9) bent = true; if (bent && v < 0.1) straight = true;
      if (bent && straight && !$('.after', el).innerHTML) { $('.after', el).innerHTML = '<p><strong>' + esc(ex.q) + '</strong></p><div class="answers">' + shuffle(ex.a.map((t, i) => [t, i])).map(([t, i]) => '<button data-i="' + i + '">' + esc(t) + '</button>').join('') + '</div><p class="fb"></p>';
        $$('.after [data-i]', el).forEach(b => b.onclick = () => { const ok = b.dataset.i === '0'; tone(ok); $$('.after [data-i]', el).forEach(x => { x.disabled = true; if (x.dataset.i === '0') x.classList.add('good'); }); if (!ok) b.classList.add('warn');
          $('.after .fb', el).textContent = ok ? 'Richtig: Der Bizeps verkürzt sich beim Beugen.' : 'Beobachte den Bizeps noch einmal: Beim Beugen wird er kürzer und dicker.'; done({ ok, hints: 0 }); }); } };
  };
  EX.diagramtap = (el, ex, done) => {
    let i = 0, errors = 0; const names = BioDiagrams.parts[ex.diagram];
    el.innerHTML = '<p class="task">' + esc(ex.prompt) + '</p><p class="ask"></p><div class="dia"></div><p class="fb" aria-live="polite"></p>';
    const paint = () => { $('.dia', el).innerHTML = BioDiagrams.render(ex.diagram, { highlight: ex.parts.slice(0, i) }); $('.ask', el).innerHTML = i < ex.parts.length ? 'Tippe auf: <strong>' + esc(names[ex.parts[i]]) + '</strong>' : 'Geschafft!'; };
    paint();
    $('.dia', el).addEventListener('click', e => { const p = e.target.closest('[data-part]'); if (!p || i >= ex.parts.length) return;
      if (p.dataset.part === ex.parts[i]) { i++; tone(true); $('.fb', el).textContent = 'Richtig!'; paint(); if (i === ex.parts.length) done({ ok: errors === 0, hints: 0 }); }
      else { errors++; tone(false); $('.fb', el).textContent = 'Das ist: ' + names[p.dataset.part] + '.'; } });
  };
  EX.free = (el, ex, done) => {
    el.innerHTML = '<p class="task">' + esc(ex.prompt) + '</p><textarea rows="3" aria-label="Deine Antwort"></textarea><button class="primary" data-check>Antwort prüfen</button><div class="fb" aria-live="polite"></div>';
    $('[data-check]', el).onclick = () => { const r = checkFree($('textarea', el).value, ex); $('[data-check]', el).disabled = true; tone(r.ok);
      $('.fb', el).innerHTML = (r.ok ? '<p class="good">Sehr gut – die wichtigen Fachbegriffe sind enthalten.</p>' : '<p class="warn">Es fehlen noch wichtige Punkte.</p>') + '<p><b>Musterantwort:</b> ' + esc(ex.model) + '</p>'; done({ ok: r.ok, hints: 0 }); };
  };
  function checkFree(text, ex) {
    const t = text.toLowerCase(), sentence = text.trim().split(/\s+/).length >= 5;
    const hits = ex.keywords.filter(group => group.some(k => t.includes(k.toLowerCase()))).length;
    return { ok: sentence && hits === ex.keywords.length, hits };
  }

  // ---------------- Questions (Wissen prüfen, Tests) ----------------
  // Renders one question; cb({ok, hints, variant}). opts: {noHints, exam}
  function askQuestion(el, q, cb, opts = {}) {
    let hints = 0;
    const variants = q.v || [{ q: q.q }];
    let vi = 0; if (variants.length > 1) { const last = S.lastVariant[q.id]; vi = opts.variantIndex ?? (last === 'v1' ? 1 : last === 'v2' ? 0 : Math.floor(Math.random() * variants.length)); }
    const v = variants[vi], variant = q.type === 'free' ? 'v1' : 'v' + (vi + 1);
    const opBadge = q.op ? '<span class="op">' + esc(q.op) + '</span> ' : '';
    if (q.type === 'tap') {
      el.innerHTML = '<p class="qtext">' + opBadge + esc(v.q) + '</p><div class="atlas-box"></div><div class="fb" aria-live="polite"></div>';
      let answered = false;
      atlasWidget($('.atlas-box', el), { species: q.atlas, fixed: true, need: [v.bone], onTap: (id, g) => { if (answered) return; answered = true; const ok = id === v.bone; tone(ok);
        if (!opts.exam) { g.classList.add(ok ? 'ok' : 'bad'); $('[data-bone="' + v.bone + '"]', el)?.classList.add('ok'); $('.fb', el).innerHTML = feedback(ok, q, ok ? '' : 'Du hast getippt: ' + (GL.bones[id]?.name || id) + '.'); }
        else { g.classList.add('hl'); $('.fb', el).textContent = 'Antwort gespeichert.'; }
        cb({ ok, hints, variant, given: GL.bones[id]?.name, correct: GL.bones[v.bone].name }); } });
      return;
    }
    if (q.type === 'free') {
      el.innerHTML = '<p class="qtext">' + opBadge + esc(q.q) + '</p><p class="muted">Antworte in ganzen Sätzen.</p><textarea rows="4" aria-label="Deine Antwort"></textarea><button class="primary" data-check>Antwort abgeben</button><div class="fb" aria-live="polite"></div>';
      $('[data-check]', el).onclick = () => { const text = $('textarea', el).value; if (text.trim().length < 3) { $('.fb', el).textContent = 'Schreib zuerst eine Antwort.'; return; }
        const r = checkFree(text, q); $('[data-check]', el).disabled = true; $('textarea', el).readOnly = true;
        if (!opts.exam) $('.fb', el).innerHTML = feedback(r.ok, q, '<b>Musterantwort:</b> ' + esc(q.model));
        else $('.fb', el).textContent = 'Antwort gespeichert.';
        cb({ ok: r.ok, hints, variant, given: text, correct: q.model }); };
      return;
    }
    const opts3 = shuffle(v.a.map((t, i) => ({ t, i })));
    el.innerHTML = '<p class="qtext">' + opBadge + esc(v.q) + '</p><div class="answers">' + opts3.map(o => '<button data-i="' + o.i + '">' + esc(o.t) + '</button>').join('') + '</div>' +
      (opts.noHints || opts.exam ? '' : '<button class="link" data-hint>Tipp: eine falsche Antwort ausblenden</button>') + '<div class="fb" aria-live="polite"></div>';
    $('[data-hint]', el)?.addEventListener('click', e => { const wrong = $$('.answers [data-i]', el).filter(b => b.dataset.i !== '0' && !b.hidden); if (wrong.length > 1) { wrong[0].hidden = true; hints++; } e.target.remove(); });
    $$('.answers button', el).forEach(b => b.onclick = () => { const ok = b.dataset.i === '0'; tone(ok); $$('.answers button', el).forEach(x => x.disabled = true); $('[data-hint]', el)?.remove();
      if (!opts.exam) { $$('.answers button', el).forEach(x => { if (x.dataset.i === '0') x.classList.add('good'); }); if (!ok) b.classList.add('warn'); $('.fb', el).innerHTML = feedback(ok, q); }
      else { b.classList.add('chosen'); $('.fb', el).textContent = 'Antwort gespeichert.'; }
      cb({ ok, hints, variant, given: b.textContent, correct: v.a[0] }); });
  }
  const feedback = (ok, q, extra = '') => '<p class="feedback ' + (ok ? 'good' : 'warn') + '"><strong>' + (ok ? 'Richtig!' : 'Noch nicht ganz.') + '</strong> ' + esc(q.ex || '') + ' ' + extra + '</p>';

  // ---------------- Lesson player ----------------
  const STEPS = [['entdecken', 'Entdecken'], ['lernen', 'Lernen'], ['anschauen', 'Anschauen'], ['ausprobieren', 'Ausprobieren'], ['pruefen', 'Wissen prüfen'], ['merken', 'Merken']];
  function lessonView({ id, step = 0 }) {
    const l = lessonById(id); if (!l) return go('home');
    const rec = S.lessons[id] || (S.lessons[id] = { started: Date.now(), ex: {}, answers: {} }); save();
    const bar = '<ol class="steps">' + STEPS.map(([k, n], i) => '<li class="' + (i === step ? 'now' : i < step ? 'past' : '') + '"><button data-step="' + i + '"' + (i > step && !rec.done && !canJump(rec, i) ? ' disabled' : '') + '>' + (i + 1) + '. ' + n + '</button></li>').join('') + '<li class="later">7. Wiederholen</li></ol>';
    const terms = l.merken.terms;
    let body = '';
    const [key] = STEPS[step];
    if (key === 'entdecken') body = '<div class="discover"><p class="lead">' + esc(l.entdecken.text) + '</p><p class="big-q">❓ ' + esc(l.entdecken.question) + '</p><p class="muted">Überlege kurz selbst. Die Antwort findest du in dieser Lektion.</p></div>' +
      '<p class="muted small">Lernziele: ' + l.goals.map(g => esc(l.module.goals[g])).join(' · ') + '</p>';
    if (key === 'lernen') body = l.lernen.map(s => '<section class="learn"><h3>' + esc(s.h) + '</h3><p>' + linkTerms(s.p, terms) + '</p></section>').join('') + '<p class="muted small">Tipp: Unterstrichene Fachbegriffe kannst du antippen.</p>';
    if (key === 'anschauen') {
      const a = l.anschauen;
      body = '<p>' + esc(a.caption) + '</p>' + (a.atlas ? '<div id="atlas-main"></div>' + (a.compare ? '<details class="compare"><summary>Vergleichen: ' + a.compare.map(s => SPECIES[s]).join(', ') + '</summary><div class="cmp-grid">' + a.compare.map(s => '<figure>' + BioSkeletons.render(s, { highlight: a.highlight, outline: 0.12 }) + '<figcaption>' + SPECIES[s] + '</figcaption></figure>').join('') + '</div></details>' : '') :
        '<div class="dia" id="dia-main"></div>');
    }
    if (key === 'ausprobieren') body = l.ausprobieren.map((x, i) => '<section class="exercise" data-ex="' + i + '"></section>').join('');
    if (key === 'pruefen') body = '<p class="muted">' + l.pruefen.length + ' Fragen. Lies genau – die Fragen prüfen, ob du es verstanden hast.</p><div id="quiz"></div>';
    if (key === 'merken') body = '<div class="merken"><h3>Das musst du dir merken</h3><ul>' + l.merken.summary.map(s => '<li>' + esc(s) + '</li>').join('') + '</ul><h3>Fachbegriffe</h3><dl class="terms">' +
      terms.map(t => { const g = GL.terms[t]; return '<div><dt>' + esc(g?.de || t) + '</dt><dd>' + esc(g?.def || '') + (S.settings.hint === 'uk' ? ' <span class="tr">🇺🇦 ' + esc(g?.uk) + '</span>' : S.settings.hint === 'ru' ? ' <span class="tr">RU: ' + esc(g?.ru) + '</span>' : '') + '</dd></div>'; }).join('') + '</dl></div>' +
      (rec.done ? '<p class="feedback good">Lektion abgeschlossen am ' + fmtDate(rec.done) + '. Die nächste Wiederholung kommt automatisch: ' + nextDueText(l) + '.</p>' : '<p class="feedback warn">Die Lektion ist noch nicht abgeschlossen: Bitte erledige alle Aufgaben bei „Ausprobieren“ und „Wissen prüfen“.</p>');
    view().innerHTML = header(l.title, 'module') + '<p class="muted">≈ ' + l.minutes + ' Minuten · ' + chip(lessonStatus(l)) + '</p>' + bar + '<article class="card lesson-step">' + body + '</article>' +
      '<div class="actions">' + (step > 0 ? '<button data-step="' + (step - 1) + '">← ' + STEPS[step - 1][1] + '</button>' : '') +
      (step < STEPS.length - 1 ? '<button class="primary" data-step="' + (step + 1) + '" ' + (blocked(l, rec, step) ? 'disabled title="Erst die Aufgaben erledigen"' : '') + '>' + STEPS[step + 1][1] + ' →</button>' : '<button class="primary" data-go="module">Zur Übersicht</button>') + '</div>';
    $$('[data-step]').forEach(b => b.onclick = () => go('lesson', { id, step: Number(b.dataset.step) }));
    if (key === 'anschauen') { if (l.anschauen.atlas) atlasWidget($('#atlas-main'), { species: l.anschauen.atlas, highlight: l.anschauen.highlight });
      else { const d = $('#dia-main'); if (l.anschauen.diagram === 'arm') { d.innerHTML = '<div></div><label class="slider">gestreckt <input type="range" min="0" max="100" value="0"> gebeugt</label>'; const p = v => d.firstChild.innerHTML = BioDiagrams.render('arm', { angle: v }); p(0); $('input', d).oninput = e => p(e.target.value / 100); }
        else { d.innerHTML = BioDiagrams.render(l.anschauen.diagram); if (l.anschauen.diagram === 'gelenk') d.addEventListener('click', e => { const p = e.target.closest('[data-part]'); if (p) popover('<strong>' + esc(BioDiagrams.parts.gelenk[p.dataset.part]) + '</strong>' + (GL.terms[BioDiagrams.parts.gelenk[p.dataset.part]] ? '<p>' + esc(GL.terms[BioDiagrams.parts.gelenk[p.dataset.part]].def) + '</p>' : ''), p); }); } } }
    if (key === 'ausprobieren') l.ausprobieren.forEach((x, i) => { const el = $('[data-ex="' + i + '"]');
      if (rec.ex[i]) { el.innerHTML = '<p class="task">' + esc(x.prompt) + '</p><p class="feedback good">Erledigt' + (rec.ex[i].ok ? ' – ohne Fehler!' : '.') + '</p><button class="link" data-redo="' + i + '">Noch einmal üben</button>'; $('[data-redo]', el).onclick = () => runEx(el, x, i); }
      else runEx(el, x, i); });
    function runEx(el, x, i) { EX[x.type](el, x, r => { rec.ex[i] = { ok: r.ok, at: Date.now() }; save(); const next = $('.actions .primary'); if (next && !blocked(l, rec, step)) { next.disabled = false; next.removeAttribute('title'); } }); }
    if (key === 'pruefen') runLessonQuiz(l, rec);
  }
  const canJump = (rec, i) => i <= 3 || (i === 4 && Object.keys(rec.ex).length > 0) || (i === 5 && rec.done);
  function blocked(l, rec, step) { return (step === 3 && Object.keys(rec.ex).length < l.ausprobieren.length) || (step === 4 && !rec.done); }
  function nextDueText(l) { const d = l.goals.map(g => S.goals[g]?.due).filter(Boolean).sort()[0]; return d ? (d <= Date.now() ? 'jetzt' : fmtDate(d)) : 'nach der ersten Übung'; }
  function runLessonQuiz(l, rec) {
    let i = 0; const answers = [];
    const box = $('#quiz');
    const next = () => {
      if (i === l.pruefen.length) return finishLesson(l, rec, answers);
      box.innerHTML = '<p class="muted">Frage ' + (i + 1) + ' von ' + l.pruefen.length + '</p><div class="q"></div><div class="next"></div>';
      const q = l.pruefen[i];
      askQuestion($('.q', box), q, r => { record(q, r.ok, { hints: r.hints, variant: r.variant }); answers.push({ qid: q.id, variant: r.variant, ok: r.ok, hints: r.hints });
        $('.next', box).innerHTML = '<button class="primary">' + (i === l.pruefen.length - 1 ? 'Lektion abschließen' : 'Weiter') + '</button>'; $('.next button', box).focus();
        $('.next button', box).onclick = () => { i++; next(); }; });
    };
    next();
  }
  async function finishLesson(l, rec, answers) {
    const first = !rec.done;
    rec.done = rec.done || Date.now(); rec.count = (rec.count || 0) + 1; rec.lastScore = answers.filter(a => a.ok).length + '/' + answers.length;
    for (const t of l.merken.terms) S.lexikon[t] = S.lexikon[t] || Date.now();
    awardBadges(); save();
    const res = await sendEvent({ lessonId: l.lessonId, items: answers, holdTopic: l.module.topic, kind: 'lesson' });
    const right = answers.filter(a => a.ok).length;
    $('#quiz').innerHTML = '<div class="feedback good"><strong>Lektion geschafft!</strong> ' + right + ' von ' + answers.length + ' richtig. Fehler kosten keine Punkte.</div>' +
      (first ? '<p>📖 Neue Seiten in deinem Lexikon: ' + l.merken.terms.map(esc).join(', ') + '</p>' : '') +
      (res.error ? '<p class="feedback warn">Das Ergebnis konnte noch nicht sicher gespeichert werden (' + esc(res.error) + '). Bitte später erneut versuchen.</p>' : '') + (res.queued ? QUEUED_NOTE : '') +
      (right < answers.length ? '<p>Die schwierigen Fragen kommen morgen mit anderen Worten zurück.</p>' : '') +
      '<div class="actions"><button class="primary" data-step2="5">Merken →</button></div>';
    $('[data-step2]').onclick = () => go('lesson', { id: l.id, step: 5 });
  }

  // ---------------- Badges & Lexikon ----------------
  const BADGES = [
    ['erste', 'Erste Entdeckung', 'Die erste Lektion abgeschlossen', () => Object.values(S.lessons).some(x => x.done)],
    ['knochen5', 'Knochen-Kenner', '5 Lektionen im Skelett-Labor abgeschlossen', () => Object.values(S.lessons).filter(x => x.done).length >= 5],
    ['labor', 'Skelett-Profi', 'Alle Lektionen und den Themencheck geschafft', () => (MODS.skelett?.lessons || []).every(l => S.lessons[l.id]?.done) && (S.checks.skelett || []).some(c => c.passed)],
    ['atlas', 'Atlas-Forscherin', 'Alle vier Skelette im Atlas angesehen', () => Object.keys(S.atlasSeen).length >= 4],
    ['wdh', 'Gedächtnis-Heldin', '10 Wiederholungen erfolgreich', () => S.reviews >= 10],
    ['test', 'Prüfungs-Profi', 'Eine Klassenarbeit ohne Hilfen geschrieben', () => S.tests.some(t => t.mode === 'klassenarbeit' && t.noHints)]];
  function awardBadges() { for (const [id, , , test] of BADGES) if (!S.badges[id] && test()) S.badges[id] = Date.now(); }

  // ---------------- Views ----------------
  const ROUTES = {};
  ROUTES.home = () => {
    awardBadges();
    const due = dueGoals().length, current = S.school.current.map(lessonById).filter(Boolean);
    const terr = CUR.territories.map(t => { const mods = CUR.modules.filter(m => m.territory === t.id);
      const live = mods.some(m => CUR.available[m.id]), legacy = mods.some(m => CUR.legacy[m.id]);
      const action = live ? '<button class="primary" data-go="module" data-mod="' + mods.find(m => CUR.available[m.id]).id + '">Betreten</button>' : legacy ? '<a class="btn primary" href="' + CUR.legacy[mods.find(m => CUR.legacy[m.id]).id].href + '">Katze &amp; Hund öffnen</a>' : '<p class="muted small">Kommt bald: ' + mods.flatMap(m => m.topics).slice(0, 4).map(esc).join(', ') + ' …</p>';
      return '<article class="terr terr-' + t.id + (live || legacy ? '' : ' locked') + '"><h3>' + esc(t.title) + '</h3><p class="muted">' + esc(t.desc) + '</p>' + action + '</article>'; }).join('');
    view().innerHTML = '<section class="hero card"><p class="eyebrow">Forschungstagebuch</p><h2>Hallo, Forscherin!</h2>' +
      '<p>' + (due ? '🔁 Heute warten <strong>' + due + '</strong> Lernziele auf eine kurze Wiederholung.' : 'Heute ist keine Wiederholung fällig.') + '</p>' +
      '<div class="actions">' + (due ? '<button class="primary" data-go="review">Wiederholen</button>' : '') + '<button data-go="module" data-mod="skelett">Skelett-Labor</button><button data-go="tests">Testvorbereitung</button><button data-go="gaps">Wissenslücken</button></div></section>' +
      (current.length ? '<section class="card"><h3>Aktuell in der Schule</h3><ul class="plain">' + current.map(l => '<li><button class="link" data-lesson="' + l.id + '">' + esc(l.title) + '</button> ' + chip(lessonStatus(l)) + '</li>').join('') + '</ul></section>' : '') +
      (S.parentTests.length ? '<section class="card"><h3>Test von deinen Eltern</h3>' + S.parentTests.map((t, i) => '<button class="primary" data-ptest="' + i + '">' + esc(t.name) + ' (' + t.qids.length + ' Fragen)</button>').join(' ') + '</section>' : '') +
      '<h2>Deine Forschungswelt</h2><div class="terr-grid">' + terr + '</div>';
    bindCommon();
  };
  ROUTES.module = ({ mod = 'skelett' }) => {
    const m = MODS[mod]; if (!m) return go('home');
    const order = m.lessons;
    view().innerHTML = header(m.title) + '<p class="muted">' + (m.school === 'confirmed' ? 'Schulthema bestätigt' : 'Thema laut Lehrplan NRW') + ' · ' + m.lessons.length + ' Lektionen · ' + esc(m.klp.join(' · ')) + '</p>' +
      '<div class="actions"><button data-go="atlas">🦴 Skelett-Atlas</button><button data-go="check" data-mod="' + mod + '">Themencheck (Thema prüfen)</button><button data-go="tests">Testvorbereitung</button><button data-go="missed">Unterricht verpasst?</button></div>' +
      '<div class="lesson-list">' + order.map((l, i) => '<article class="card lesson-card"><p class="eyebrow">Lektion ' + (i + 1) + ' · ≈ ' + l.minutes + ' min</p><h3>' + esc(l.title) + '</h3><p>' + chip(lessonStatus(l)) + (S.school.current.includes(l.id) ? ' <span class="status st-school">Aktuell in der Schule</span>' : '') + '</p><button class="primary" data-lesson="' + l.id + '">' + (S.lessons[l.id]?.done ? 'Wiederholen' : S.lessons[l.id] ? 'Weiter' : 'Starten') + '</button></article>').join('') + '</div>';
    bindCommon();
  };
  ROUTES.lesson = r => lessonView(r);
  ROUTES.atlas = () => {
    view().innerHTML = header('Skelett-Atlas', 'module') + '<p>Wähle ein Lebewesen. Tippe auf einen Knochen: Name, Lage und Aufgabe erscheinen. Die Bilder zeigen echte Skelette aus Museen und eine wissenschaftliche Tafel. Mit „Schema zeigen“ siehst du eine vereinfachte Zeichnung mit Körperumriss.</p><div id="atlas-full" class="card"></div>' +
      '<details class="card"><summary>Vergleichen: einen Knochen bei allen vier Lebewesen</summary><label>Knochen <select id="cmp">' + Object.entries(GL.bones).map(([k, b]) => '<option value="' + k + '">' + esc(b.name) + '</option>').join('') + '</select></label><div class="cmp-grid" id="cmp-grid"></div></details>';
    atlasWidget($('#atlas-full'), { species: 'hund' });
    const cmp = () => { const b = $('#cmp').value; $('#cmp-grid').innerHTML = Object.keys(SPECIES).map(s => '<figure>' + (BioSkeletons.SKELETONS[s].bones[b] ? BioSkeletons.render(s, { highlight: [b], dim: true, outline: 0.1 }) : '<p class="muted">Bei diesem Lebewesen nicht vorhanden bzw. nicht als eigener Knochen dargestellt.</p>') + '<figcaption>' + SPECIES[s] + (GL.notes[s]?.[b] ? ': ' + esc(GL.notes[s][b]) : '') + '</figcaption></figure>').join(''); };
    $('#cmp').onchange = cmp; $('#cmp').value = 'mittelhand'; cmp();
    bindCommon();
  };

  // ---------- Themencheck (mastery) ----------
  // Every attempt gets a question set (by question ID) that this device has not sent before: the family
  // server keeps one result per identical set, so an identical retake would not count again.
  const setKey = ids => [...ids].sort().join('|');
  function freshCheck(m) {
    const used = new Set((S.checkSets || {})[m.id] || []);
    let pick = shuffle(m.check).slice(0, CHECK_COUNT);
    for (let k = 0; k < 200 && used.has(setKey(pick.map(q => q.id))); k++) pick = shuffle(m.check).slice(0, CHECK_COUNT);
    return pick;
  }
  const allLessonsDone = m => m.lessons.every(l => S.lessons[l.id]?.done);
  ROUTES.check = ({ mod = 'skelett' }) => {
    const m = MODS[mod], undone = m.lessons.filter(l => !S.lessons[l.id]?.done);
    view().innerHTML = header('Themencheck: ' + m.title, 'module') + '<p>10 neue Fragen ohne Hilfen. Ab 8 richtigen Antworten gilt das Thema als geprüft. ' + (undone.length ? '<br><strong>Hinweis:</strong> Noch ' + undone.length + ' Lektionen offen. Du kannst trotzdem üben; für die Familien-XP müssen zuerst alle Lektionen abgeschlossen sein.' : '') + '</p><button class="primary" id="go">Check starten</button>';
    $('#go').onclick = () => runTest({ title: 'Themencheck', items: freshCheck(m), mode: 'check', noHints: true, module: m });
    bindCommon();
  };

  // ---------- Testvorbereitung ----------
  ROUTES.tests = () => {
    const m = MODS.skelett;
    view().innerHTML = header('Testvorbereitung') + '<form id="tf" class="card"><h3>1. Themen wählen</h3><div class="checks">' + m.lessons.map(l => '<label><input type="checkbox" name="l" value="' + l.id + '" ' + (S.school.current.length ? (S.school.current.includes(l.id) ? 'checked' : '') : 'checked') + '> ' + esc(l.title) + ' ' + chip(lessonStatus(l)) + '</label>').join('') +
      '</div><p class="muted small">Auch noch nicht gelernte Themen werden geprüft – so findest du Lücken vor der Klassenarbeit. Katze und Hund übst du in der <a href="tierwelt.html">Tierwelt</a>.</p>' +
      '<h3>2. Art des Tests</h3><div class="checks"><label><input type="radio" name="mode" value="schnell" checked> Schnelltest · 5 Fragen</label><label><input type="radio" name="mode" value="normal"> Übungstest · 12 Fragen</label><label><input type="radio" name="mode" value="klassenarbeit"> Klassenarbeit · 24 Aufgaben, ca. 25 Minuten (mit Bild- und Schreibaufgaben)</label></div>' +
      '<label><input type="checkbox" name="nohints"> Ohne Hilfen (wie in der echten Klassenarbeit: Auswertung erst am Ende)</label>' +
      '<div class="actions"><button class="primary">Test starten</button><button type="button" id="printbtn">Arbeitsblatt drucken (A4 + Lösungsblatt)</button></div></form>' +
      (S.tests.length ? '<section class="card"><h3>Letzte Ergebnisse</h3><ul class="plain">' + S.tests.slice(-6).reverse().map(t => '<li>' + fmtDate(t.at) + ' · ' + esc(t.title) + ': <strong>' + t.correct + '/' + t.n + '</strong>' + (t.noHints ? ' · ohne Hilfen' : '') + '</li>').join('') + '</ul></section>' : '');
    const read = () => { const f = $('#tf'); const lessons = $$('input[name=l]:checked', f).map(x => x.value); return { lessons, mode: $('input[name=mode]:checked', f).value, noHints: $('input[name=nohints]', f).checked }; };
    $('#tf').onsubmit = e => { e.preventDefault(); const c = read(); if (!c.lessons.length) return alert('Bitte mindestens ein Thema wählen.'); runTest(buildTest(m, c)); };
    $('#printbtn').onclick = () => { const c = read(); if (!c.lessons.length) return alert('Bitte mindestens ein Thema wählen.'); printSheet(buildTest(m, { ...c, mode: c.mode === 'schnell' ? 'normal' : c.mode })); };
    bindCommon();
  };
  function buildTest(m, { lessons, mode, noHints }) {
    const pool = questionPool(m, { lessons, includeFree: mode === 'klassenarbeit' });
    const n = mode === 'schnell' ? 5 : mode === 'normal' ? 12 : 24;
    // Spread over learning goals first, prefer weak goals.
    const byGoal = {}; for (const q of shuffle(pool)) (byGoal[q.goal] = byGoal[q.goal] || []).push(q);
    const goals = Object.keys(byGoal).sort((a, b) => (goalRank(a) - goalRank(b)) || Math.random() - 0.5);
    const picked = []; let round = 0;
    while (picked.length < Math.min(n, pool.length)) { let added = false; for (const g of goals) { const q = byGoal[g][round]; if (q && picked.length < n) { picked.push(q); added = true; } } if (!added) break; round++; }
    const free = picked.filter(q => q.type === 'free'), rest = shuffle(picked.filter(q => q.type !== 'free'));
    return { title: mode === 'schnell' ? 'Schnelltest' : mode === 'normal' ? 'Übungstest' : 'Klassenarbeit', items: [...rest, ...free], mode, noHints: noHints || mode === 'klassenarbeit' && noHints, module: m, lessons };
  }
  const goalRank = g => ({ wiederholen: 0, neu: 1, arbeit: 2, sicher: 3 }[goalStatus(g)]);
  function runTest(t) {
    let i = 0; const res = [], start = Date.now(), exam = t.noHints;
    const box = () => $('#test');
    view().innerHTML = header(t.title, 'tests') + '<p class="muted">' + (exam ? 'Ohne Hilfen: Die Auswertung mit Erklärungen kommt am Ende.' : 'Nach jeder Antwort siehst du sofort die Erklärung.') + '</p><div id="test" class="card"></div>';
    bindCommon();
    const next = () => {
      if (i === t.items.length) return finishTest(t, res, start);
      const q = t.items[i];
      box().innerHTML = '<p class="muted">Aufgabe ' + (i + 1) + ' von ' + t.items.length + '</p><div class="q"></div><div class="next"></div>';
      askQuestion($('.q', box()), q, r => { res.push({ q, ...r }); record(q, r.ok, { hints: r.hints, kind: t.mode === 'check' ? 'check' : 'test', variant: r.variant });
        $('.next', box()).innerHTML = '<button class="primary">' + (i === t.items.length - 1 ? 'Auswerten' : 'Weiter') + '</button>'; $('.next button', box()).onclick = () => { i++; next(); }; }, { noHints: t.noHints, exam });
    };
    next();
  }
  async function finishTest(t, res, start) {
    const right = res.filter(r => r.ok).length, n = res.length, secs = Math.round((Date.now() - start) / 1000), noHints = t.noHints || t.mode === 'check';
    const entry = { at: Date.now(), title: t.title, mode: t.mode, n, correct: right, noHints, secs, lessons: t.lessons, items: res.map(r => ({ qid: r.q.id, ok: r.ok })) };
    S.tests.push(entry); if (S.tests.length > 200) S.tests.splice(0, S.tests.length - 200);
    let note = '';
    const items = res.map(r => ({ qid: r.q.id, variant: r.variant, ok: r.ok, hints: r.hints }));
    if (t.mode === 'check') {
      const passed = noHints && right * 5 >= n * 4 && res.every(r => !r.hints);
      (S.checks[t.module.id] = S.checks[t.module.id] || []).push({ at: Date.now(), pct: Math.round(right * 100 / n), passed });
      // Only a check after all lessons is a family topic check; earlier checks are practice on this device.
      const s = allLessonsDone(t.module) && n === CHECK_COUNT ? await sendEvent({ lessonId: 'mastery:' + t.module.id, items, holdTopic: t.module.topic, kind: 'check' }) : { local: true };
      if (!s.local) { const sets = (S.checkSets = S.checkSets || {}); (sets[t.module.id] = sets[t.module.id] || []).push(setKey(items.map(i => i.qid))); }
      note = (s.local ? '<p class="muted">Übungscheck: Für das Familienprofil zählt der Check erst, wenn alle Lektionen abgeschlossen sind.</p>' : '') + (passed ? '<p class="feedback good">Thema geprüft: mindestens 80 % ohne Hilfen.</p>' : '<p class="feedback warn">Noch nicht 80 %. Wiederhole die markierten Lernziele und versuche es später erneut – mit neuen Fragen.</p>');
      if (s.error) note += '<p class="warn">Speichern fehlgeschlagen: ' + esc(s.error) + '</p>'; if (s.queued) note += QUEUED_NOTE;
    } else if (t.mode === 'klassenarbeit' && t.module && n === EXAM_COUNT && t.module.lessons.every(l => (t.lessons || []).includes(l.id))) {
      // Only a complete Klassenarbeit over the whole module is a family exam (fixed full set, stable ID per module).
      // Schnell-/Übungstests and parent tests on a subset of lessons stay local.
      const s = await sendEvent({ lessonId: 'exam:' + t.module.id, items, holdTopic: t.module.topic, kind: 'exam' });
      if (s.error) note = '<p class="warn">Speichern fehlgeschlagen: ' + esc(s.error) + '</p>'; if (s.queued) note = QUEUED_NOTE;
    }
    awardBadges(); save();
    const weak = [...new Set(res.filter(r => !r.ok).map(r => r.q.goal))];
    view().innerHTML = header(t.title + ' – Auswertung', 'tests') + '<div class="card"><p class="score-big">' + right + ' / ' + n + '</p><p>Zeit: ' + Math.max(1, Math.round(secs / 60)) + ' min' + (noHints ? ' · ohne Hilfen' : '') + '</p>' + note +
      (weak.length ? '<h3>Das solltest du noch üben</h3><ul>' + weak.map(g => { const l = allLessons().find(x => x.goals.includes(g)); return '<li>' + esc(l.module.goals[g]) + ' – <button class="link" data-lesson="' + l.id + '" data-step="1">Kurze Lektion</button></li>'; }).join('') + '</ul>' : '<p class="feedback good">Keine Lücken in diesem Test!</p>') +
      '<h3>Alle Aufgaben mit Lösung</h3><ol class="review-list">' + res.map(r => '<li class="' + (r.ok ? 'ok' : 'bad') + '"><span class="op">' + esc(r.q.op || '') + '</span> ' + esc(r.q.v ? (r.q.v[Number(r.variant.slice(1)) - 1] || r.q.v[0]).q : r.q.q) + '<br>' + (r.ok ? '✓ ' : '✗ Deine Antwort: ' + esc(r.given || '–') + '<br>✓ ') + '<b>' + esc(r.correct) + '</b><br><span class="muted">' + esc(r.q.ex || '') + '</span></li>').join('') + '</ol>' +
      '<div class="actions"><button class="primary" id="again">Neuer Versuch mit anderen Formulierungen</button><button data-go="tests">Andere Themen</button></div></div>';
    $('#again').onclick = () => runTest(t.mode === 'check' ? { ...t, items: freshCheck(t.module) } : buildTest(t.module, { lessons: t.lessons || t.module.lessons.map(l => l.id), mode: t.mode, noHints: t.noHints }));
    $$('[data-lesson]').forEach(b => b.onclick = () => go('lesson', { id: b.dataset.lesson, step: Number(b.dataset.step || 0) }));
    bindCommon();
  }

  // ---------- Printable worksheet ----------
  function printSheet(t) {
    const items = t.items;
    const qHtml = (q, i, sol) => {
      const v = q.v ? q.v[0] : null;
      if (q.type === 'tap') return '<li><span class="op">Beschrifte</span> ' + 'Markiere im Bild' + (q.atlas !== 'mensch' ? ' (' + SPECIES[q.atlas] + ')' : '') + ': ' + esc(GL.bones[v.bone].name) + '<div class="print-atlas">' + BioSkeletons.render(q.atlas, { outline: 0, highlight: sol ? [v.bone] : [] }) + '</div>' + (sol ? '<p class="sol">Lösung: ' + esc(GL.bones[v.bone].name) + ' (gelb)</p>' : '') + '</li>';
      if (q.type === 'free') return '<li><span class="op">' + esc(q.op) + '</span> ' + esc(q.q) + (sol ? '<p class="sol">' + esc(q.model) + '</p>' : '<div class="lines"></div>') + '</li>';
      const opts = sol ? v.a : [...v.a].sort();
      return '<li><span class="op">' + esc(q.op) + '</span> ' + esc(v.q) + '<ul class="boxes">' + opts.map(a => '<li>' + (sol && a === v.a[0] ? '☒ <b>' + esc(a) + '</b>' : '☐ ' + esc(a)) + '</li>').join('') + '</ul>' + (sol ? '<p class="sol">' + esc(q.ex) + '</p>' : '') + '</li>';
    };
    const w = document.createElement('div'); w.id = 'print';
    w.innerHTML = '<section class="sheet"><header><strong>Arbeitsblatt Biologie · ' + esc(t.module.title) + '</strong><span>Name: ____________________ Datum: __________</span></header><ol>' + items.map((q, i) => qHtml(q, i, false)).join('') + '</ol></section>' +
      '<section class="sheet"><header><strong>Lösungsblatt · ' + esc(t.module.title) + '</strong></header><ol>' + items.map((q, i) => qHtml(q, i, true)).join('') + '</ol></section>';
    document.body.append(w); document.body.classList.add('printing');
    const clean = () => { w.remove(); document.body.classList.remove('printing'); removeEventListener('afterprint', clean); };
    addEventListener('afterprint', clean); setTimeout(() => { window.print(); setTimeout(clean, 1500); }, 100);
  }

  // ---------- Wissenslücken ----------
  ROUTES.gaps = () => {
    const m = MODS.skelett;
    view().innerHTML = header('Wissenslücken') + '<p>Hier siehst du für jedes Thema und jedes Lernziel, wie sicher du bist. Ein Thema gilt erst als „Sicher verstanden“, wenn du es nach einigen Tagen wieder richtig gewusst hast – Öffnen allein reicht nicht.</p>' +
      '<div class="legend">' + Object.keys(STATUS).map(chip).join(' ') + '</div>' +
      '<div class="actions"><button class="primary" id="gapcheck">Lücken-Check vor der Klassenarbeit</button><button data-go="missed">Unterricht verpasst?</button></div>' +
      m.lessons.map(l => '<details class="card"><summary><strong>' + esc(l.title) + '</strong> ' + chip(lessonStatus(l)) + '</summary><ul class="plain">' + l.goals.map(g => { const r = S.goals[g]; return '<li>' + chip(goalStatus(g)) + ' ' + esc(m.goals[g]) + (r ? ' <span class="muted small">(' + r.right + ' sicher richtig, ' + r.hinted + ' mit Tipp, ' + r.wrong + ' falsch)</span>' : '') + '</li>'; }).join('') + '</ul><button class="link" data-lesson="' + l.id + '">Zur Lektion</button></details>').join('');
    $('#gapcheck').onclick = () => { const items = m.lessons.flatMap(l => l.goals.map(g => shuffle(questionPool(m, { includeFree: false }).filter(q => q.goal === g))[0])).filter(Boolean);
      runTest({ title: 'Lücken-Check', items, mode: 'gaps', noHints: true, module: m, lessons: m.lessons.map(l => l.id) }); };
    bindCommon();
  };
  // ---------- Unterricht verpasst ----------
  ROUTES.missed = () => {
    const m = MODS.skelett;
    const plans = S.missed.map(id => lessonById(id)).filter(Boolean);
    view().innerHTML = header('Unterricht verpasst?') + '<p>Wähle das Thema, das in der Schule dran war. Du bekommst einen Plan, mit dem du es allein nachholen kannst.</p>' +
      '<form id="mf" class="card"><div class="checks">' + m.lessons.map(l => '<label><input type="checkbox" value="' + l.id + '"' + (S.missed.includes(l.id) ? ' checked' : '') + '> ' + esc(l.title) + '</label>').join('') + '</div><button class="primary">Plan erstellen</button></form>' +
      (plans.length ? '<section class="card"><h3>Dein Nachhol-Plan</h3><ol class="plan">' + plans.flatMap(l => {
        const rec = S.lessons[l.id] || {}, st = lessonStatus(l);
        return ['<li class="' + (rec.done ? 'done' : '') + '"><b>' + esc(l.title) + '</b>: Lektion durcharbeiten (≈ ' + l.minutes + ' min) – <button class="link" data-lesson="' + l.id + '">öffnen</button></li>',
          '<li class="' + (st === 'sicher' || (rec.done && l.goals.every(g => (S.goals[g]?.stage ?? -1) >= 1)) ? 'done' : '') + '">Wiederholung nach 1 Tag' + (rec.done ? ' (ab ' + fmtDate(rec.done + DAY) + ')' : '') + ' – unter „Wiederholen“</li>'];
      }).join('') + '<li>Zum Schluss: <button class="link" data-go="gaps">Lücken-Check</button> und eine <button class="link" data-go="tests">Übungsarbeit</button>.</li></ol></section>' : '');
    $('#mf').onsubmit = e => { e.preventDefault(); S.missed = $$('#mf input:checked').map(x => x.value); save(); go('missed'); };
    bindCommon();
  };
  // ---------- Wiederholen ----------
  ROUTES.review = () => {
    const goals = dueGoals(); const m = MODS.skelett;
    if (!goals.length) { view().innerHTML = header('Wiederholen') + '<p>Gerade ist nichts fällig. 🎉</p>' + nextReviewInfo(); bindCommon(); return; }
    const pool = questionPool(m, { includeFree: false });
    const items = goals.slice(0, 12).map(g => { const qs = pool.filter(q => q.goal === g); const unseen = qs.filter(q => !S.q[q.id]); return shuffle(unseen.length ? unseen : qs)[0]; }).filter(Boolean);
    runTest({ title: 'Wiederholung', items, mode: 'review', noHints: false, module: m });
  };
  function nextReviewInfo() { const d = Object.values(S.goals).map(g => g.due).filter(x => x > Date.now()).sort()[0]; return d ? '<p class="muted">Nächste Wiederholung: ' + fmtDate(d) + '</p>' : ''; }
  // ---------- Lexikon ----------
  ROUTES.lexikon = () => {
    const open = Object.keys(S.lexikon).sort((a, b) => a.localeCompare(b, 'de')), total = Object.keys(GL.terms).length;
    view().innerHTML = header('Mein Lexikon') + '<p>' + open.length + ' von ' + total + ' Seiten entdeckt. Neue Seiten öffnen sich, wenn du Lektionen abschließt.</p>' +
      '<div class="badges">' + BADGES.map(([id, n, d]) => '<div class="badge ' + (S.badges[id] ? 'got' : '') + '" title="' + esc(d) + '"><strong>' + esc(n) + '</strong><span>' + esc(d) + '</span></div>').join('') + '</div>' +
      '<dl class="terms lex">' + open.map(t => { const g = GL.terms[t]; return g ? '<div><dt>' + esc(g.de) + '</dt><dd>' + esc(g.def) + '</dd></div>' : ''; }).join('') + '</dl>';
    bindCommon();
  };
  // ---------- Settings ----------
  ROUTES.settings = () => {
    view().innerHTML = header('Einstellungen') + '<form class="card" id="sf"><label><input type="checkbox" name="sound"' + (S.settings.sound ? ' checked' : '') + '> Töne an</label>' +
      '<p><b>Übersetzungshilfe für Fachbegriffe</b></p><label><input type="radio" name="hint" value="off"' + (S.settings.hint === 'off' ? ' checked' : '') + '> aus (nur Deutsch)</label> <label><input type="radio" name="hint" value="uk"' + (S.settings.hint === 'uk' ? ' checked' : '') + '> Українська</label> <label><input type="radio" name="hint" value="ru"' + (S.settings.hint === 'ru' ? ' checked' : '') + '> Русский</label></form>' +
      '<section class="card"><h3>Quellen und Bilder</h3><ul class="small">' + SRC.illustrations.map(s => '<li><b>' + esc(s.title) + '</b>: ' + esc(s.author) + ' – ' + esc(s.license) + (s.url ? ' · <a href="' + esc(s.url) + '" target="_blank" rel="noopener">Quelle</a>' : '') + (s.check ? '<br><span class="muted">' + esc(s.check) + '</span>' : '') + '</li>').join('') + '</ul><p class="small">Lehrplan: ' + esc(CUR.sources.klp) + '</p></section>';
    $('#sf').onchange = () => { const f = $('#sf'); S.settings.sound = f.sound.checked; S.settings.hint = f.hint.value; save(); updateSoundButton(); };
    bindCommon();
  };
  function updateSoundButton() { const b = $('#sound'); if (b) { b.textContent = S.settings.sound ? '🔊' : '🔇'; b.setAttribute('aria-label', S.settings.sound ? 'Ton ausschalten' : 'Ton einschalten'); } }

  // ---------- Elternbereich ----------
  let parentOk = false;
  ROUTES.parent = () => {
    if (!parentOk) { const a = 6 + Math.floor(Math.random() * 4), b = 7 + Math.floor(Math.random() * 3);
      view().innerHTML = header('Für Eltern') + '<form class="card" id="pg"><p>Dieser Bereich ist für Eltern. Bitte rechnen: ' + a + ' × ' + b + ' = ?</p><input inputmode="numeric" name="x" aria-label="Ergebnis"> <button class="primary">Öffnen</button></form>';
      $('#pg').onsubmit = e => { e.preventDefault(); if (Number(e.target.x.value) === a * b) { parentOk = true; go('parent'); } else e.target.x.value = ''; }; bindCommon(); return; }
    const m = MODS.skelett, ls = m.lessons;
    const done = ls.filter(l => S.lessons[l.id]?.done), sicher = ls.filter(l => lessonStatus(l) === 'sicher'), neu = ls.filter(l => lessonStatus(l) === 'neu');
    const errs = Object.entries(S.q).filter(([, x]) => x.wrong).sort((a, b) => b[1].wrong - a[1].wrong).slice(0, 8);
    const qText = id => { const q = questionPool(m).find(x => x.id === id); return q ? (q.v ? q.v[0].q : q.q) : id; };
    const days = Object.entries(S.time).sort().slice(-14);
    const maxT = Math.max(60, ...days.map(d => d[1]));
    let legacy = null; try { legacy = JSON.parse(localStorage.getItem('biologie-klasse5-v2')); } catch { }
    const rec = recommendations();
    view().innerHTML = header('Elternbereich') + '<p class="muted">Alle Daten bleiben auf diesem Gerät. Synchronisiert werden nur abgeschlossene Lektionen, Tests und Themenchecks (Fragen-IDs und richtig/falsch) mit dem privaten Familienserver.</p>' +
      '<section class="card"><h3>Überblick Skelett-Modul</h3><div class="stats"><div class="stat"><strong>' + done.length + '/' + ls.length + '</strong><span>Lektionen abgeschlossen</span></div><div class="stat"><strong>' + sicher.length + '</strong><span>Themen sicher</span></div><div class="stat"><strong>' + neu.length + '</strong><span>noch nicht gelernt</span></div><div class="stat"><strong>' + Math.round(Object.values(S.time).reduce((a, b) => a + b, 0) / 60) + ' min</strong><span>aktive Lernzeit</span></div></div>' +
      '<h4>Empfehlungen</h4><ul>' + rec.map(r => '<li>' + r + '</li>').join('') + '</ul></section>' +
      '<section class="card"><h3>Lernzeit der letzten Tage</h3><div class="bars">' + (days.length ? days.map(([d, s]) => '<div class="bar"><span style="height:' + Math.round(s / maxT * 100) + '%"></span><small>' + d.slice(8) + '.' + d.slice(5, 7) + '<br>' + Math.round(s / 60) + 'm</small></div>').join('') : '<p class="muted">Noch keine Lernzeit.</p>') + '</div></section>' +
      '<section class="card"><h3>Themen und konkrete Lücken</h3><table class="tbl"><thead><tr><th>Lektion</th><th>Status</th><th>Abgeschlossen</th><th>Lücken (Lernziele)</th></tr></thead><tbody>' + ls.map(l => '<tr><td>' + esc(l.title) + '</td><td>' + chip(lessonStatus(l)) + '</td><td>' + (S.lessons[l.id]?.done ? fmtDate(S.lessons[l.id].done) + ' (' + esc(S.lessons[l.id].lastScore || '') + ')' : '–') + '</td><td>' + (l.goals.filter(g => ['wiederholen', 'neu'].includes(goalStatus(g))).map(g => esc(m.goals[g])).join('<br>') || '–') + '</td></tr>').join('') + '</tbody></table></section>' +
      '<section class="card"><h3>Häufige Fehler</h3>' + (errs.length ? '<ol>' + errs.map(([id, x]) => '<li>' + esc(qText(id)) + ' <span class="muted">(' + x.wrong + '× falsch, ' + x.ok + '× richtig)</span></li>').join('') + '</ol>' : '<p class="muted">Noch keine Fehler erfasst.</p>') + '</section>' +
      '<section class="card"><h3>Tests und Klassenarbeiten</h3>' + (S.tests.length ? '<ul class="plain">' + S.tests.slice(-15).reverse().map(t => '<li>' + fmtDate(t.at) + ' · ' + esc(t.title) + ': ' + t.correct + '/' + t.n + ' (' + Math.round(t.correct * 100 / t.n) + ' %)' + (t.noHints ? ' · ohne Hilfen' : '') + '</li>').join('') + '</ul>' : '<p class="muted">Noch keine Tests.</p>') + '</section>' +
      '<section class="card"><h3>Familien-XP</h3><p id="xp" class="muted">Wird vom Familienserver geladen …</p><p class="small muted">Regeln: Lektion 3 XP, Klassenarbeit 5 XP, sicher gelerntes Thema 20 XP – jeweils nur einmal. Fehler kosten nichts.</p></section>' +
      (legacy ? '<section class="card"><h3>Katze und Hund (bisherige Lektionen)</h3><p>' + (legacy.points || 0) + ' Runden-Punkte · ' + Math.round((legacy.seconds || 0) / 60) + ' min Lernzeit · ' + (legacy.total ? Math.round(legacy.right * 100 / legacy.total) : 0) + ' % richtig</p></section>' : '') +
      '<section class="card"><h3>Aktuelle Schulthemen markieren</h3><form id="cur" class="checks">' + ls.map(l => '<label><input type="checkbox" value="' + l.id + '"' + (S.school.current.includes(l.id) ? ' checked' : '') + '> ' + esc(l.title) + '</label>').join('') + '</form><p class="small muted">Markierte Themen erscheinen auf der Startseite und sind in der Testvorbereitung vorausgewählt.</p></section>' +
      '<section class="card"><h3>Individuellen Test erstellen</h3><form id="pt"><label>Name <input name="name" value="Test zu ' + new Date().toLocaleDateString('de-DE') + '"></label><div class="checks">' + ls.map(l => '<label><input type="checkbox" value="' + l.id + '"> ' + esc(l.title) + '</label>').join('') + '</div><label>Anzahl Fragen <input type="number" name="n" min="5" max="30" value="10"></label> <button class="primary">Test speichern</button></form>' +
      (S.parentTests.length ? '<ul class="plain">' + S.parentTests.map((t, i) => '<li>' + esc(t.name) + ' (' + t.qids.length + ') <button class="link" data-del="' + i + '">löschen</button></li>').join('') + '</ul>' : '') + '</section>' +
      '<section class="card"><h3>Datensicherung</h3><p>Lokaler Lernstand als Datei – z. B. vor einem Gerätewechsel.</p><button id="exp">Sicherung speichern</button> <label>Sicherung laden <input type="file" id="imp" accept=".json,application/json"></label><p id="bk" role="status"></p></section>';
    $('#cur').onchange = () => { S.school.current = $$('#cur input:checked').map(x => x.value); save(); };
    $('#pt').onsubmit = e => { e.preventDefault(); const sel = $$('#pt .checks input:checked').map(x => x.value); if (!sel.length) return alert('Bitte Themen wählen.');
      const n = Math.max(5, Math.min(30, Number(e.target.n.value) || 10)); const qs = shuffle(questionPool(m, { lessons: sel })).slice(0, n).map(q => q.id);
      S.parentTests.push({ name: e.target.name.value || 'Elterntest', qids: qs, lessons: sel }); save(); go('parent'); };
    $$('[data-del]').forEach(b => b.onclick = () => { S.parentTests.splice(Number(b.dataset.del), 1); save(); go('parent'); });
    $('#exp').onclick = () => { const blob = new Blob([JSON.stringify({ kind: 'bioquest-backup', v: 1, at: new Date().toISOString(), state: S })], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'bioquest-sicherung-' + today() + '.json'; document.body.append(a); a.click(); a.remove(); $('#bk').textContent = 'Gespeichert.'; };
    $('#imp').onchange = async e => { try { const d = JSON.parse(await e.target.files[0].text()); if (d.kind !== 'bioquest-backup' || !d.state) throw new Error('Unbekanntes Format');
      localStorage.setItem(KEY + '.before-import-' + Date.now(), JSON.stringify(S)); S = mergeState(S, d.state); save(); $('#bk').textContent = 'Übernommen und zusammengeführt. Vorheriger Stand wurde gesichert.'; } catch (err) { $('#bk').textContent = 'Nicht übernommen: ' + err.message; } };
    if (FL()?.myXp) FL().myXp().then(x => { $('#xp').textContent = x ? 'Insgesamt ' + x.total + ' Familien-XP für alle Biologie-Lektionen (laut Familienserver).' : 'Noch nicht mit dem Familienserver verbunden (Familienprofil oben öffnen).'; }).catch(() => { $('#xp').textContent = 'Familienserver gerade nicht erreichbar. Ergebnisse bleiben gespeichert und werden später gesendet.'; });
    else $('#xp').textContent = 'Familien-Synchronisierung nicht geladen.';
    bindCommon();
  };
  function mergeState(a, b) {
    const out = { ...blank(), ...a };
    for (const k of ['lessons', 'lexikon', 'badges', 'atlasSeen']) out[k] = { ...(b[k] || {}), ...(a[k] || {}) };
    for (const [id, g] of Object.entries(b.goals || {})) if (!out.goals[id] || (g.last || 0) > (out.goals[id].last || 0)) out.goals[id] = g;
    for (const [id, q] of Object.entries(b.q || {})) if (!out.q[id] || q.n > out.q[id].n) out.q[id] = q;
    for (const [d, s] of Object.entries(b.time || {})) out.time[d] = Math.max(out.time[d] || 0, s);
    const seen = new Set(out.tests.map(t => t.at)); out.tests = [...out.tests, ...(b.tests || []).filter(t => !seen.has(t.at))].sort((x, y) => x.at - y.at);
    for (const [m, list] of Object.entries(b.checks || {})) { const s = new Set((out.checks[m] || []).map(c => c.at)); out.checks[m] = [...(out.checks[m] || []), ...list.filter(c => !s.has(c.at))]; }
    return out;
  }
  function recommendations() {
    const m = MODS.skelett, out = [], due = dueGoals();
    if (due.length) out.push(due.length + ' Lernziele sind zur Wiederholung fällig (Abschnitt „Wiederholen“).');
    const cur = S.school.current.map(lessonById).filter(l => l && lessonStatus(l) !== 'sicher');
    if (cur.length) out.push('Aktuelle Schulthemen noch nicht sicher: ' + cur.map(l => esc(l.title)).join(', ') + '.');
    const next = m.lessons.find(l => !S.lessons[l.id]?.done); if (next) out.push('Nächste neue Lektion: „' + esc(next.title) + '“.');
    const weak = Object.entries(S.goals).filter(([, g]) => g.wrong >= 2 && g.stage === -1).map(([id]) => m.goals[id]).filter(Boolean);
    if (weak.length) out.push('Wiederholte Fehler bei: ' + weak.map(esc).join('; ') + '. Gemeinsam die Lektion öffnen und im Atlas zeigen lassen.');
    if (m.lessons.every(l => S.lessons[l.id]?.done) && !(S.checks.skelett || []).some(c => c.passed)) out.push('Alle Lektionen fertig: Jetzt den Themencheck machen.');
    if (!out.length) out.push('Alles im grünen Bereich. Eine kurze Übungsarbeit pro Woche hält das Wissen frisch.');
    return out;
  }

  function bindCommon() {
    $$('[data-go]', view()).forEach(b => b.onclick = () => go(b.dataset.go, b.dataset.mod ? { mod: b.dataset.mod } : {}));
    $$('[data-lesson]', view()).forEach(b => { if (!b.onclick) b.onclick = () => go('lesson', { id: b.dataset.lesson, step: Number(b.dataset.step || 0) }); });
    $$('[data-ptest]', view()).forEach(b => b.onclick = () => { const t = S.parentTests[Number(b.dataset.ptest)], pool = questionPool(MODS.skelett);
      runTest({ title: t.name, items: t.qids.map(id => pool.find(q => q.id === id)).filter(Boolean), mode: 'parent', noHints: true, module: MODS.skelett, lessons: t.lessons }); });
  }

  // ---------------- Boot ----------------
  async function boot() {
    $$('nav.main [data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
    $('#sound').onclick = () => { S.settings.sound = !S.settings.sound; save(); updateSoundButton(); };
    updateSoundButton(); showStorageWarning();
    try { await loadContent(); } catch (e) { view().innerHTML = '<div class="card"><h2>Inhalte konnten nicht geladen werden</h2><p>Bitte einmal mit Internet öffnen. (' + esc(e.message) + ')</p></div>'; return; }
    const h = location.hash.match(/^#lesson=([\w.]+)/); if (h && lessonById(h[1])) go('lesson', { id: h[1] }); else render();
    drainOutbox();
    addEventListener('online', () => drainOutbox()); document.addEventListener('visibilitychange', () => { if (!document.hidden) drainOutbox(); });
  }
  window.BioQuest = { get state() { return S; }, go, record, goalStatus, lessonStatus: id => lessonStatus(lessonById(id)), checkFree, questionPool: () => questionPool(MODS.skelett) };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
})();
