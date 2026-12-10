window.__OMNIA_VER='35';
/* أمنية — no study content ships with the app.
   كل صفحة، كل سؤال، كل كارت بيتحسب من النص اللي محمد بيرفعه بنفسه. */
window.OM = {
  book: [],
  quiz: [],
  map: { center: '', branches: [] }
};
/* أمنية — state, storage and the plan engine */
window.OMS = (function () {
  'use strict';

  var KEY = 'omnia.v3';
  /* المفتاح بيتحفظ في مكان لوحده كمان: لو بيانات الكتاب كبرت والبلوب الكبير مش اتحفظ،
     المفتاح يفضل موجود بعد ما يقفل التطبيق ويفتحه */
  var KEYONLY = 'omnia.key';
  var DATA = window.OM;

  /* ---------- catalogue ---------- */
  var BOOKS = [];

  /* ---------- defaults ---------- */
  function defaults() {
    return {
      wizard: {
        step: 1,
        title: '',
        book: 'bt',
        bookSrc: 'builtin',
        pdfName: '',
        pdfPages: 0,
        from: 1,
        to: 24,
        unlearned: false,
        pace: 5,
        hours: 3,
        start: '18:00',
        end: '21:00',
        len: 25,
        style: 'breaks',
        brk: 10,
        format: 'week',
        finalReview: false
      },
      plan: null,
      doc: null,
      marks: {},
      answers: {},
      learned: {},
      scores: [],
      ai: { key: '', log: [], model: '', models: [], voice: '', status: null },
      ui: { wall: 'default', wallSrc: '', page: null, paste: '', busy: '', pdfErr: '', sources: 1, notify: 0, seenIntro: 0 },
      days: {},
      timer: null,
      srs: { key: '', cards: {} },
      saved: [],
      maps: {},
      exam: null,
      examMinutes: 15,
      examDate: '',
      runs: [],
      tasks: [],
      goalMin: 120,
      act: {}
    };
  }

  var state = defaults();

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) {
        /* المفتاح في مكان لوحده، فبيوصل حتى لو باقي البيانات مش موجودة */
        var onlyK = '';
        try { onlyK = localStorage.getItem(KEYONLY) || ''; } catch (e2) {}
        if (onlyK) { state.ai = state.ai || {}; state.ai.key = cleanKey(onlyK); }
        return state;
      }
      var saved = JSON.parse(raw);
      var base = defaults();
      state = Object.assign(base, saved);
      state.wizard = Object.assign(base.wizard, saved.wizard || {});
      state.ai = Object.assign(base.ai, saved.ai || {});
      var onlyKey = '';
      try { onlyKey = localStorage.getItem(KEYONLY) || ''; } catch (e) {}
      state.ai.key = cleanKey(onlyKey || state.ai.key);
      state.ui = Object.assign(base.ui, saved.ui || {});
      /* builds before the empty-start change carried the old chapter; drop anything
         that points at a book which is no longer there */
      if (!state.doc) {
        state.plan = null;
        state.marks = {};
        state.answers = {};
        state.scores = [];
        state.lesson = null;
        state.summary = null;
        state.solve = null;
        state.flash = null;
        state.hist = [];
        state.runs = [];
        state.tasks = [];
        state.wizard.bookSrc = 'builtin';
        state.wizard.pdfName = '';
        state.wizard.pdfPages = 0;
        state.wizard.from = 1;
        state.wizard.to = 1;
      }
      return state;
    } catch (e) { return state; }
  }

  var storeOk = true;
  function save() {
    saveKeyOnly();
    try { localStorage.setItem(KEY, JSON.stringify(state)); storeOk = true; }
    catch (e) { storeOk = false; }
  }
  function storageOk() { return storeOk; }

  /* ---------- المفتاح ---------- */
  /* مفيش أي حكم على شكل المفتاح: أي نص مش فاضي بنجيبه، والـ API هو اللي يحكم */
  function cleanKey(v) { return String(v == null ? '' : v).replace(/\s+/g, ''); }
  function hasKey() { return !!(state.ai && cleanKey(state.ai.key)); }
  function keyState() {
    if (!hasKey()) return 'none';
    var st = state.ai.status;
    if (!st || !st.at) return 'unknown';
    if (st.ok) return 'ok';
    if (st.why === 'busy') return 'busy';
    return 'bad';
  }
  function saveKeyOnly() {
    try {
      if (state.ai && state.ai.key) localStorage.setItem(KEYONLY, state.ai.key);
      else localStorage.removeItem(KEYONLY);
    } catch (e) {}
  }
  function setKey(v) {
    if (!state.ai) state.ai = {};
    state.ai.key = cleanKey(v);
    state.ai.status = null;
    save();
    return state.ai.key;
  }

  function reset() {
    state = defaults();
    try { localStorage.removeItem(KEY); } catch (e) {}
    try { localStorage.removeItem(KEYONLY); } catch (e) {}
    save();
  }

  /* ---------- arabic formatting ---------- */
  /* numerals stay Latin, like the reference app */
  function ar(n) {
    return String(n);
  }
  var DAYS = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
  var DAY_ORD = ['الأول', 'التاني', 'التالت', 'الرابع', 'الخامس', 'السادس', 'السابع', 'التامن', 'التاسع', 'العاشر'];

  /* a url the CSS or an <img> can use from anywhere the page is served */
  function absUrl(u) {
    var t = String(u == null ? '' : u);
    if (!t) return t;
    if (/^(data:|blob:|https?:)/i.test(t)) return t;
    try { return new URL(t, document.baseURI || location.href).href; } catch (e) { return t; }
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function fmtClock(min) {
    min = ((min % 1440) + 1440) % 1440;
    var h = Math.floor(min / 60), m = min % 60;
    var suffix = h < 12 ? 'ص' : 'م';
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    return ar(h12) + ':' + ar(pad(m)) + ' ' + suffix;
  }

  function fmtClockLatn(min) {
    min = ((min % 1440) + 1440) % 1440;
    var h = Math.floor(min / 60), m = min % 60;
    var suffix = h < 12 ? 'AM' : 'PM';
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    return h12 + ':' + pad(m) + ' ' + suffix;
  }

  /* المدة بالساعات والدقايق. الفصل بنقطة مش بحرف الواو: الواو بين رقمين
     بتتشابه مع حرف لاتيني (g) في الخط الصغير، والفاصل بيقرا أوضح.
     وكل رقم معزول بـ bidi isolates عشان ترتيبه ما يتلخبطش في RTL */
  function isoNumRaw(v) { return '\u2066' + String(v) + '\u2069'; }
  function fmtDur(min) {
    min = Math.max(0, Math.round(+min || 0));
    if (min < 60) return isoNumRaw(ar(min)) + ' دقيقة';
    var h = Math.floor(min / 60), m = min % 60;
    var out;
    if (h === 2) out = 'ساعتين';
    else out = isoNumRaw(ar(h)) + (h === 1 ? ' ساعة' : ' ساعات');
    if (m) out += ' · ' + isoNumRaw(ar(m)) + ' دقيقة';
    return out;
  }

  function parseHM(v) {
    var p = String(v || '18:00').split(':');
    return (parseInt(p[0], 10) || 0) * 60 + (parseInt(p[1], 10) || 0);
  }

  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function addDaysISO(iso, n) {
    var p = iso.split('-');
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    d.setDate(d.getDate() + n);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function dateFromISO(iso) {
    var p = iso.split('-');
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }

  function fmtDateShort(iso) {
    var d = dateFromISO(iso);
    return DAYS[d.getDay()] + ' ' + ar(d.getDate()) + '/' + ar(d.getMonth() + 1);
  }

  function relDay(iso) {
    if (iso === todayISO()) return 'النهاردة';
    if (iso === addDaysISO(todayISO(), 1)) return 'بكرة';
    if (iso === addDaysISO(todayISO(), 2)) return 'بعد بكرة';
    return fmtDateShort(iso);
  }

  /* ---------- pages ---------- */
  function book(id) {
    for (var i = 0; i < BOOKS.length; i++) if (BOOKS[i].id === id) return BOOKS[i];
    return BOOKS[0];
  }

  /* the book in play: the bundled chapter, or the PDF he uploaded */
  function bookInfo(w) {
    var d = state.doc;
    if (d) {
      return {
        kind: d.src === 'pdf' ? 'pdf' : 'text',
        subject: 'كتابك',
        title: d.name || 'كتابك',
        sub: d.src === 'pdf' ? 'ملف مرفوع' : 'نص مرفوع',
        pages: d.pages.length
      };
    }
    return { kind: 'none', subject: '', title: 'مفيش كتاب لسه', sub: '', pages: 1 };
  }

  function pagesMax(w) {
    return Math.max(1, state.doc ? state.doc.pages.length : 1);
  }

  function pageData(n) {
    var d = state.doc;
    if (!d) return null;
    for (var i = 0; i < d.pages.length; i++) {
      if (d.pages[i].n === n) {
        var ls = d.pages[i].lines || [];
        return { n: n, t: (ls[0] || 'صفحة ' + n).slice(0, 90), lines: ls };
      }
    }
    return null;
  }

  function range(a, b) {
    var out = [];
    for (var i = a; i <= b; i++) out.push(i);
    return out;
  }

  function isLearned(n) { return !!state.learned[n]; }

  /* ---------- أيام المذاكرة والسلسلة ---------- */
  function dayKey(d) {
    var x = d || new Date();
    var m = x.getMonth() + 1, dd = x.getDate();
    return x.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (dd < 10 ? '0' : '') + dd;
  }
  function touchDay() {
    if (!state.days) state.days = {};
    var k = dayKey();
    state.days[k] = (state.days[k] || 0) + 1;
    save();
  }
  function streak() {
    var days = state.days || {};
    var n = 0, d = new Date();
    if (!days[dayKey(d)]) d.setDate(d.getDate() - 1);   /* النهاردة لسه ما بدأش: بنحسب من إمبارح */
    while (days[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  /* ---------- نشاط يومي: كل رقم في شاشة التقدم بيطلع من هنا ---------- */
  var ACT_F = ['min', 'pages', 'reqs', 'quiz', 'right', 'wrong', 'focus'];
  function actBucket(iso) {
    if (!state.act) state.act = {};
    var k = iso || dayKey();
    var b = state.act[k];
    if (!b) b = state.act[k] = {};
    ACT_F.forEach(function (f) { if (typeof b[f] !== 'number') b[f] = 0; });
    return b;
  }
  function act(field, n) {
    if (ACT_F.indexOf(field) < 0) return 0;
    var b = actBucket();
    b[field] = (b[field] || 0) + (n == null ? 1 : n);
    save();
    return b[field];
  }
  function actDay(iso) { return actBucket(iso); }
  function actTotal() {
    var t = {};
    ACT_F.forEach(function (f) { t[f] = 0; });
    var a = state.act || {};
    Object.keys(a).forEach(function (k) {
      ACT_F.forEach(function (f) { t[f] += (a[k] && a[k][f]) || 0; });
    });
    return t;
  }
  function actRange(n) {
    var out = [], now = new Date();
    for (var i = n - 1; i >= 0; i--) {
      var x = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      var k = dayKey(x);
      out.push({ iso: k, date: x, b: actBucket(k) });
    }
    return out;
  }
  function activeDays() {
    var a = state.act || {}, n = 0;
    Object.keys(a).forEach(function (k) {
      var b = a[k] || {};
      if ((b.pages || 0) > 0 || (b.min || 0) > 0 || (b.quiz || 0) > 0) n++;
    });
    return n;
  }
  function goalMin() { return Math.max(15, Math.min(720, state.goalMin || 120)); }

  /* أصوات الجهاز المتاحة */
  function listVoices() {
    var out = [];
    try {
      var v = (window.speechSynthesis && window.speechSynthesis.getVoices()) || [];
      v.forEach(function (x) {
        if (!x || !x.lang) return;
        out.push({ name: x.name, lang: x.lang });
      });
    } catch (e) {}
    return out;
  }

  function selectedPages(w) {
    var max = pagesMax(w);
    var from = Math.max(1, Math.min(w.from, w.to, max));
    var to = Math.min(max, Math.max(w.from, w.to));
    var list = range(from, to);
    if (w.unlearned) list = list.filter(function (p) { return !isLearned(p); });
    return list;
  }

  /* ---------- plan engine ---------- */
  function buildPlan(w) {
    var pages = selectedPages(w);
    if (!pages.length) return null;
    var perSession = Math.max(1, Math.round((w.pace * w.len) / 60));
    var gap = w.style === 'breaks' ? w.brk : 0;
    var block = w.len + gap;
    var startMin = parseHM(w.start);
    var endMin = parseHM(w.end || w.start);
    var winMin = endMin > startMin ? endMin - startMin : (1440 - startMin + endMin);
    if (winMin <= 0) winMin = w.len;
    var byWindow = Math.max(1, Math.floor((winMin + gap) / block));
    var byHours = Math.max(1, Math.floor((w.hours * 60 + gap) / block));
    var perDay = w.format === 'day' ? 999 : Math.min(byWindow, byHours);
    var sessions = [];
    var idx = 0;
    var day = 0;
    var k = 0;

    for (var i = 0; i < pages.length; i += perSession) {
      var slice = pages.slice(i, i + perSession);
      if (k >= perDay) { day++; k = 0; }
      var s = startMin + k * block;
      sessions.push({
        i: sessions.length + 1,
        day: day,
        from: slice[0],
        to: slice[slice.length - 1],
        pages: slice.length,
        start: s,
        end: s + w.len,
        brkFrom: s + w.len,
        brkTo: s + w.len + gap,
        gap: gap,
        len: w.len,
        review: false,
        done: false
      });
      k++;
    }

    if (w.finalReview) {
      var last = sessions[sessions.length - 1];
      var s2 = last.start + block;
      if (k >= perDay) { day++; k = 0; s2 = startMin; }
      sessions.push({
        i: sessions.length + 1,
        day: day,
        from: pages[0],
        to: pages[pages.length - 1],
        pages: pages.length,
        start: s2,
        end: s2 + w.len,
        brkFrom: s2 + w.len,
        brkTo: s2 + w.len + gap,
        gap: gap,
        len: w.len,
        review: true,
        done: false
      });
    }

    var base = todayISO();
    var days = [];
    sessions.forEach(function (x) {
      x.date = addDaysISO(base, x.day);
      if (days.indexOf(x.date) < 0) days.push(x.date);
    });

    return {
      id: 'p' + Date.now(),
      title: (w.title || 'خطة ' + book(w.book).title).trim(),
      book: w.book,
      from: pages[0],
      to: pages[pages.length - 1],
      covered: pages.length,
      pace: w.pace,
      len: w.len,
      gap: gap,
      style: w.style,
      format: w.format,
      start: w.start,
      end: w.end || w.start,
      bookSrc: w.bookSrc || 'builtin',
      bookName: bookInfo(w).title,
      finalReview: w.finalReview,
      createdAt: todayISO(),
      days: days,
      sessions: sessions,
      finish: days[days.length - 1]
    };
  }

  function planStats(plan) {
    if (!plan) return null;
    var done = 0, minutes = 0;
    plan.sessions.forEach(function (s) {
      if (s.done) done++;
      minutes += s.len + (s.gap || 0);
    });
    return {
      total: plan.sessions.length,
      done: done,
      pct: plan.sessions.length ? Math.round((done / plan.sessions.length) * 100) : 0,
      minutes: minutes
    };
  }

  function nextSession(plan) {
    if (!plan) return null;
    for (var i = 0; i < plan.sessions.length; i++) if (!plan.sessions[i].done) return plan.sessions[i];
    return null;
  }

  function dayGroups(plan) {
    var out = [];
    plan.days.forEach(function (d, i) {
      out.push({
        date: d,
        index: i,
        sessions: plan.sessions.filter(function (s) { return s.date === d; })
      });
    });
    return out;
  }

  /* ---------- quiz stats ---------- */
  function markPage(page, ok) {
    var m = state.marks[page] || { right: 0, wrong: 0 };
    if (ok) m.right++; else m.wrong++;
    state.marks[page] = m;
    touchDay();
  }

  function stats() {
    var right = 0, wrong = 0, pages = [];
    Object.keys(state.marks).forEach(function (p) {
      var m = state.marks[p];
      right += m.right; wrong += m.wrong;
      if (m.wrong > 0 && !isLearned(+p)) pages.push(+p);
    });
    var answered = right + wrong;
    var pct = answered ? Math.round((right / answered) * 100) : 0;
    var trend = 'لسه مبدأتش';
    if (answered) {
      if (state.scores.length >= 2) {
        var a = state.scores[state.scores.length - 1], b = state.scores[state.scores.length - 2];
        trend = a > b ? 'بيتحسن' : (a < b ? 'محتاج تركيز' : 'ثابت');
      } else {
        trend = pct >= 70 ? 'ثابت' : (pct >= 40 ? 'بيتحسن' : 'محتاج مراجعة');
      }
    }
    pages.sort(function (a, b) {
      var ma = state.marks[a], mb = state.marks[b];
      return (mb.wrong - ma.wrong) || (a - b);
    });
    return {
      right: right,
      wrong: wrong,
      answered: answered,
      pct: pct,
      trend: trend,
      weakPages: pages,
      pagesSeen: Object.keys(state.marks).length
    };
  }

  function pageStat(n) {
    var m = state.marks[n] || { right: 0, wrong: 0 };
    var total = m.right + m.wrong;
    return {
      right: m.right,
      wrong: m.wrong,
      total: total,
      pct: total ? Math.round((m.right / total) * 100) : 0
    };
  }

  function resetQuiz() {
    state.marks = {};
    state.answers = {};
    state.scores = [];
    save();
  }

  function markLearned(n) {
    var fresh = !state.learned[n];
    state.learned[n] = true;
    if (fresh) act('pages', 1);
    save();
  }

  function unlearn(n) {
    delete state.learned[n];
    save();
  }

  /* ---------- module runs: جلسات بتتحفظ لكل كتاب ---------- */
  function bookTag() {
    var b = bookInfo();
    return b.kind === 'none' ? 'nobook' : String(b.title || 'book');
  }
  function addRun(o) {
    o = o || {};
    if (!state.runs) state.runs = [];
    var rec = {
      id: 'run' + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36),
      book: bookTag(),
      type: o.type || 'explain',
      title: String(o.title || '').slice(0, 120),
      page: o.page || 0,
      from: o.from || 0,
      to: o.to || 0,
      at: Date.now(),
      text: String(o.text || '').slice(0, 6000),
      meta: o.meta || null
    };
    state.runs.unshift(rec);
    if (state.runs.length > 60) state.runs.length = 60;
    save();
    return rec;
  }
  function listRuns() {
    var tag = bookTag();
    return (state.runs || []).filter(function (r) { return r.book === tag; });
  }
  function getRun(id) {
    var all = state.runs || [];
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return null;
  }
  function delRun(id) {
    state.runs = (state.runs || []).filter(function (r) { return r.id !== id; });
    save();
  }

  /* ---------- tasks: حاجة من الشرح تتحول لمهمة ---------- */
  function addTask(o) {
    o = o || {};
    if (!state.tasks) state.tasks = [];
    var rec = { id: 'tk' + Date.now().toString(36), page: o.page || 0, title: String(o.title || '').slice(0, 120), at: Date.now(), done: 0 };
    state.tasks.unshift(rec);
    if (state.tasks.length > 40) state.tasks.length = 40;
    save();
    return rec;
  }
  function listTasks() { return state.tasks || []; }
  function delTask(id) { state.tasks = (state.tasks || []).filter(function (t) { return t.id !== id; }); save(); }
  function doneTask(id) {
    (state.tasks || []).forEach(function (t) { if (t.id === id) t.done = t.done ? 0 : 1; });
    save();
  }

  /* ---------- ai ---------- */
  function words(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9\u0600-\u06FF ]+/g, ' ').split(/\s+/).filter(function (w) { return w.length > 2; });
  }

  function relevantPages(q, limit) {
    var w = words(q);
    var scored = DATA.book.map(function (p) {
      var hay = (p.t + ' ' + p.lines.join(' ')).toLowerCase();
      var score = 0;
      w.forEach(function (x) { if (hay.indexOf(x) >= 0) score += 1; });
      return { p: p, score: score };
    });
    scored.sort(function (a, b) { return b.score - a.score; });
    var top = scored.filter(function (s) { return s.score > 0; }).slice(0, limit || 4).map(function (s) { return s.p; });
    if (!top.length) top = DATA.book.slice(0, 3);
    return top;
  }

  function pageContext(pages) {
    return pages.map(function (p) {
      return 'PAGE ' + p.n + ' — ' + p.t + '\n' + p.lines.map(function (l) { return '- ' + l; }).join('\n');
    }).join('\n\n');
  }

  var SYS = [
    'انت مساعد مذاكرة لمحمد، طالب تمريض في مصر.',
    'اتكلم بالمصري وبساطة، من غير مبالغة.',
    'استخدم بس المعلومات اللي في صفحات الكتاب المرفقة. لو الحاجة مش موجودة فيها، قول إنها مش في الكتاب اللي معاك.',
    'ماتألفش أرقام ولا أسماء أمراض مش في النص.',
    'في آخر الإجابة ضيف سطر لوحده بالشكل ده بالظبط: الصفحة: 7'
  ].join(' ');

  var API = 'https://generativelanguage.googleapis.com/v1beta';

  /* أسماء الموديلات بتتغير: دي الموديلات اللي الخطة المجانية بتخدمها فعلاً
     (من صفحة أسعار Gemini API في 10 ديسمبر 2026). أي اسم مش هنا مش بنستخدمه. */
  var MODELS = [
    'gemini-3.5-flash-lite',
    'gemini-3.8-flash',
    'gemini-3.6-flash'
  ];

  /* google being busy is not the model being gone: it is worth one retry */
  function busyProblem(status, msg) {
    var m = String(msg || '');
    if (status === 429 || status === 503 || status === 500 || status === 502 || status === 504) return true;
    return /high demand|overloaded|try again later|temporarily|resource.?exhausted|unavailable|spike/i.test(m);
  }

  function wait(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }

  function modelProblem(status, msg) {
    var m = String(msg || '');
    if (status === 404) return true;
    return /no longer available|not found|not supported|unsupported|does not exist|is not available|decommissioned|retired|unknown model/i.test(m);
  }

  /* what this key can actually call, newest flash first */
  function rankModel(name) {
    var i = MODELS.indexOf(name);
    if (i >= 0) return i;
    return 100;
  }

  function listModels(key) {
    return fetch(API + '/models?pageSize=200&key=' + encodeURIComponent(key))
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        if (!res.ok) return [];
        var out = [];
        ((res.j && res.j.models) || []).forEach(function (m) {
          var name = String(m.name || '').replace(/^models\//, '');
          if (!name) return;
          var methods = m.supportedGenerationMethods || [];
          if (methods.indexOf('generateContent') < 0) return;
          if (!/flash/i.test(name)) return;
          if (/thinking|image|tts|live|audio|embedding|aqa|pro/i.test(name)) return;
          out.push(name);
        });
        return out;
      })['catch'](function () { return []; });
  }

  function modelQueue() {
    var q = [];
    function add(n) { if (n && q.indexOf(n) < 0) q.push(n); }
    add(state.ai.model);
    (state.ai.models || []).forEach(add);
    MODELS.forEach(add);
    return q;
  }

  function callModel(name, key, body) {
    return fetch(API + '/models/' + encodeURIComponent(name) + ':generateContent?key=' + encodeURIComponent(key), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.json().then(function (j) { return { ok: r.ok, status: r.status, j: j }; });
    }).then(function (res) {
      if (!res.ok) {
        var msg = (res.j && res.j.error && res.j.error.message) || ('HTTP ' + res.status);
        var e = new Error(msg);
        e.modelGone = modelProblem(res.status, msg) && !busyProblem(res.status, msg);
        e.busy = !e.modelGone && busyProblem(res.status, msg);
        throw e;
      }
      var cand = (res.j && res.j.candidates && res.j.candidates[0]) || null;
      var parts = (cand && cand.content && cand.content.parts) || [];
      var text = parts.map(function (p) { return p.text || ''; }).join('').trim();
      if (!text) throw new Error('empty');
      return text;
    });
  }

  function tryQueue(queue, key, body, seen) {
    seen = seen || { retried: {}, busy: false };
    if (!queue.length) {
      var err = new Error(seen.busy ? 'busy' : 'nomodel');
      if (seen.busy) err.friendly = 'جوجل مشغول دلوقتي (ضغط مؤقت على السيرفر). استنى دقيقة وجرّب تاني.';
      else err.friendly = 'موديل Gemini اللي التطبيق بيستخدمه مش متاح لحسابك دلوقتي. حدّث الصفحة وجرّب تاني، ولو لسه بيحصل اعمل مفتاح جديد من aistudio.google.com/apikey.';
      return Promise.reject(err);
    }
    var name = queue[0], rest = queue.slice(1);
    return callModel(name, key, body).then(function (text) {
      state.ai.model = name;
      try { save(); } catch (e) {}
      return text;
    })['catch'](function (e) {
      if (e && e.busy && !seen.retried[name]) {
        seen.retried[name] = 1;
        seen.busy = true;
        return wait(1200).then(function () { return tryQueue(queue, key, body, seen); });
      }
      if (e && (e.modelGone || e.busy)) {
        if (e.busy) seen.busy = true;
        return tryQueue(rest, key, body, seen);
      }
      throw e;
    });
  }

  function askGemini(prompt, pages, maxTokens, sys) {
    var key = cleanKey(state.ai.key);
    if (!key) return Promise.reject(new Error('nokey'));
    var body = {
      systemInstruction: { parts: [{ text: sys || SYS }] },
      contents: [{
        role: 'user',
        parts: [{ text: 'صفحات الكتاب:\n\n' + pageContext(pages) + '\n\nسؤال محمد: ' + prompt }]
      }],
      generationConfig: { temperature: 0.4, maxOutputTokens: maxTokens || 900 }
    };
    act('reqs', 1);
    /* first use, or every known name failed: ask the key what it can call, then walk the list */
    return listModels(key).then(function (names) {
      if (names.length) {
        state.ai.models = names;
        if (names.indexOf(state.ai.model) < 0) state.ai.model = names[0];
      }
      return tryQueue(modelQueue(), key, body);
    });
  }

  /* read a page image: for scanned books with no text layer */
  function askGeminiVision(dataUrl, prompt) {
    var key = cleanKey(state.ai.key);
    if (!key) return Promise.reject(new Error('nokey'));
    var m = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
    if (!m) return Promise.reject(new Error('badimage'));
    var body = {
      contents: [{
        role: 'user',
        parts: [
          { text: prompt || 'استخرج كل النص اللي في الصورة زي ما هو، سطر لكل سطر، من غير أي تعليق أو إضافة.' },
          { inline_data: { mime_type: m[1], data: m[2] } }
        ]
      }],
      generationConfig: { temperature: 0.1, maxOutputTokens: 2000 }
    };
    return listModels(key).then(function (names) {
      if (names.length) {
        state.ai.models = names;
        if (names.indexOf(state.ai.model) < 0) state.ai.model = names[0];
      }
      return tryQueue(modelQueue(), key, body);
    });
  }

  /* تجربة واحدة رخيصة على أول موديل مجاني: الرد هو الحكم على المفتاح، مش شكل المفتاح.
     وبنحفظ نص رد جوجل نفسه (كود الحالة + اسم الخطأ + الرسالة) عشان نقدر نقوله بالظبط إيه اللي حصل */
  var KEYWHY = ['key', 'restricted', 'notenabled', 'quota', 'tier', 'net', 'other'];
  function classifyKeyAnswer(http, code, msg) {
    var m = String(msg || '');
    var c = String(code || '');
    if (!http) return 'net';
    if (/SERVICE_DISABLED|has not been used in project|is not enabled|enable it by visiting|API has not been/i.test(c + ' ' + m)) return 'notenabled';
    if (/API_KEY_INVALID|API key not valid|API key expired|invalid api key/i.test(c + ' ' + m)) return 'key';
    if (http === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(c + ' ' + m)) return 'quota';
    if (/PERMISSION_DENIED|referer|referrer|restricted|not authorized|blocked|denied/i.test(c + ' ' + m)) return 'restricted';
    if (http === 401 || http === 403) return 'restricted';
    if (http === 400) return 'key';
    if (http === 404) return 'tier';
    return 'other';
  }
  function checkKey(key) {
    var k = cleanKey(key || (state.ai && state.ai.key));
    if (!k) { state.ai.status = null; save(); return Promise.resolve({ ok: false, why: 'empty' }); }
    var body = {
      contents: [{ role: 'user', parts: [{ text: 'اكتب كلمة: تمام' }] }],
      generationConfig: { temperature: 0, maxOutputTokens: 8 }
    };
    var kinds = {}, last = null, tries = 0;
    function note(kind, http, code, msg, model) {
      tries++;
      if (kind) kinds[kind] = (kinds[kind] || 0) + 1;
      var clean = String(msg || '').split(k).join('[المفتاح]').slice(0, 300);
      last = { http: http || 0, code: String(code || '').slice(0, 60), msg: clean, model: model || '' };
    }
    function finish(ok) {
      var why = 'ok';
      if (!ok) {
        why = 'other';
        for (var i = 0; i < KEYWHY.length; i++) { if (kinds[KEYWHY[i]]) { why = KEYWHY[i]; break; } }
      }
      state.ai.status = {
        ok: !!ok, why: why, at: Date.now(), tries: tries,
        http: last ? last.http : 0, code: last ? last.code : '',
        msg: last ? last.msg : '', model: last ? last.model : ''
      };
      save();
      return { ok: !!ok, why: why };
    }
    function one(i) {
      if (i >= MODELS.length) return finish(false);
      var model = MODELS[i];
      var url = API + '/models/' + model + ':generateContent?key=' + encodeURIComponent(k);
      return Promise.resolve()
        .then(function () {
          return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
            ['catch'](function (e) { return { netErr: e || {} }; });
        })
        .then(function (r) {
          if (!r) return one(i + 1);
          if (r.netErr) {
            note('net', 0, r.netErr.name || 'TypeError', r.netErr.message || 'fetch failed', model);
            return one(i + 1);
          }
          return r.json()['catch'](function () { return {}; }).then(function (j) {
            var err = (j || {}).error || {};
            if (r.status >= 200 && r.status < 300) {
              state.ai.model = model;
              state.ai.models = MODELS.slice();
              note('ok', r.status, '', '', model);
              return finish(true);
            }
            note(classifyKeyAnswer(r.status, err.status, err.message), r.status, err.status || '', err.message || '', model);
            return one(i + 1);
          });
        });
    }
    return Promise.resolve().then(function () { return one(0); });
  }

  function splitPage(text) {
    var m = text.match(/الصفحة\s*[:：]?\s*([0-9\u0660-\u0669]+)/);
    var page = null;
    if (m) {
      page = parseInt(m[1].replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); }), 10);
      text = text.replace(m[0], '').trim();
    }
    return { text: text.replace(/\n{3,}/g, '\n\n').trim(), page: page };
  }

  return {
    DATA: DATA,
    BOOKS: BOOKS,
    get state() { return state; },
    defaults: defaults,
    load: load,
    save: save,
    hasKey: hasKey,
    touchDay: touchDay,
    act: act,
    actDay: actDay,
    actTotal: actTotal,
    actRange: actRange,
    activeDays: activeDays,
    goalMin: goalMin,
    streak: streak,
    dayKey: dayKey,
    listVoices: listVoices,
    keyState: keyState,
    setKey: setKey,
    cleanKey: cleanKey,
    checkKey: checkKey,
    storageOk: storageOk,
    reset: reset,
    clone: clone,
    book: book,
    bookInfo: bookInfo,
    pagesMax: pagesMax,
    pageData: pageData,
    range: range,
    isLearned: isLearned,
    selectedPages: selectedPages,
    buildPlan: buildPlan,
    planStats: planStats,
    nextSession: nextSession,
    dayGroups: dayGroups,
    stats: stats,
    pageStat: pageStat,
    markPage: markPage,
    markLearned: markLearned,
    unlearn: unlearn,
    resetQuiz: resetQuiz,
    addRun: addRun,
    listRuns: listRuns,
    getRun: getRun,
    delRun: delRun,
    bookTag: bookTag,
    addTask: addTask,
    listTasks: listTasks,
    delTask: delTask,
    doneTask: doneTask,
    relevantPages: relevantPages,
    askGemini: askGemini,
    askGeminiVision: askGeminiVision,
    splitPage: splitPage,
    ar: ar,
    fmtClock: fmtClock,
    fmtClockLatn: fmtClockLatn,
    fmtDur: fmtDur,
    parseHM: parseHM,
    todayISO: todayISO,
    addDaysISO: addDaysISO,
    relDay: relDay,
    fmtDateShort: fmtDateShort,
    DAYS: DAYS,
    DAY_ORD: DAY_ORD,
    pad: pad,
    absUrl: absUrl
  };
})();
/* أمنية — نص عربي جاي من PDF: الحروف بتيجي في صور العرض (presentation forms)
   وبترتيب بصري مقلوب. الموديول ده بيرجّع السطر لشكله المنطقي قبل أي حاجة تانية. */
window.OMAR = (function () {
  'use strict';
  var MARKS = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u00AD]/g;
  var AR = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
  var ARG = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g;
  var PRES = /[\uFB50-\uFDFF\uFE70-\uFEFF]/;
  var RUNSRC = '[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF\u0640]';
  var RUN = new RegExp(RUNSRC + '+');
  var NOTRUN = new RegExp('[^' + RUNSRC.slice(1) + ']+');
  var MIRROR = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<', '«': '»', '»': '«' };
  var STOP = ('من في على إلى الى عن مع هذا هذه ذلك تلك التي الذي هو هي هما كان كانت يكون تكون أن ان لا ما ثم أو او كل بين بعد قبل عند حتى قد لم لن هناك كما لكن حيث وهو وهي ال').split(' ');

  function strip(s) { return String(s == null ? '' : s).replace(MARKS, ''); }
  function norm(s) {
    var t = strip(s);
    try { return t.normalize('NFKC'); } catch (e) { return t; }
  }
  function hasArabic(s) { return AR.test(String(s || '')); }
  function toLatinDigits(s) {
    return String(s).replace(/[\u0660-\u0669]/g, function (c) { return String(c.charCodeAt(0) - 0x0660); })
      .replace(/[\u06F0-\u06F9]/g, function (c) { return String(c.charCodeAt(0) - 0x06F0); });
  }
  function unvisual(s) {
    var str = String(s), parts = [], m;
    var re = new RegExp(RUNSRC + '+|[^' + RUNSRC.slice(1) + ']+', 'g');
    while ((m = re.exec(str))) parts.push(m[0]);
    var out = [];
    parts.slice().reverse().forEach(function (p) {
      if (RUN.test(p)) out.push(p.split('').reverse().join(''));
      else out.push(p.replace(/[()\[\]{}<>«»]/g, function (c) { return MIRROR[c] || c; }));
    });
    return out.join('');
  }
  /* كلمات شايعة بالعربي: لو السطر في ترتيب القراءة بتظهر، ولو مقلوب بتبقى مقلوبة */
  var COMMON = ['هو ', 'هي ', 'التي', 'الذي', 'في ', 'من ', 'على ', 'يجب', 'هذه', 'كل ', 'بين ', 'وهو', 'أن ', 'إلى ', 'عن ', 'مع ', 'قد ', 'لا ', 'ما ', 'كان'];
  function score2(s) {
    var t = ' ' + String(s).replace(/\s+/g, ' ') + ' ';
    var n = 0;
    COMMON.forEach(function (w) { if (t.indexOf(w) >= 0) n++; });
    return n;
  }
  function score(s) {
    var n = 0;
    String(s).split(/\s+/).forEach(function (x) {
      var t = x.replace(/[^\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/g, '');
      if (!t) return;
      if (STOP.indexOf(t) >= 0) n += 3;
      if (t.length > 3 && t.slice(0, 2) === 'ال') n += 3;
      if (/(ات|ون|ين|ة|ه)$/.test(t)) n += 1;
    });
    return n;
  }
  /* نص ملزوق أو جاي جاهز: بنظبط الحروف بس، من غير قلب ترتيب */
  function fixLine(line) {
    var raw = strip(line);
    if (!hasArabic(raw)) return toLatinDigits(String(raw).replace(/\s+/g, ' ').trim());
    return toLatinDigits(norm(raw)).replace(/\s+/g, ' ').trim();
  }
  /* سطر من PDF: القطع بتيجي بترتيب الشاشة من الشمال لليمين، وكل قطعة نصها منطقي.
     فبنقلب ترتيب القطع (مش حروفها). ولو ده طلع أضعف من قلب السطر كله، بنمشي على
     اللي نصه أشبه بعربي سليم. */
  function fixRow(parts) {
    var joined = parts.map(function (p) { return strip(p.s); }).join('');
    if (!hasArabic(joined)) return toLatinDigits(joined.replace(/\s+/g, ' ').trim());
    var n = norm(joined);
    var ar = (n.match(ARG) || []).length;
    var lat = (n.match(/[A-Za-z]/g) || []).length;
    if (ar < lat) return toLatinDigits(n.replace(/\s+/g, ' ').trim());
    /* القطع نصها منطقي وترتيبها بس هو اللي بصري: نقلب ترتيب القطع */
    var keep = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i], t = strip(p.s);
      if (!t) continue;
      if (/^\s+$/.test(t)) {
        /* مسافة جوّه الكلمة: القطعة اللي بعدها لازقة فيها فعلاً */
        var nxt = parts[i + 1];
        var prv = keep[keep.length - 1];
        if (nxt && prv && p.w !== undefined && p.w < 0.6) continue;
        if (nxt && prv && /[\u0621-\u064A]\s*$/.test(prv.s) && /^\s*[\u0621-\u064A]/.test(strip(nxt.s)) && p.w !== undefined && p.w < 1.2) continue;
      }
      keep.push(p);
    }
    /* القطع نصها منطقي وترتيبها بس هو اللي بصري: نقلب ترتيب القطع وبس */
    var back = keep.slice().reverse().map(function (q) { return norm(q.s); }).join('');
    return toLatinDigits(back).replace(/\s+/g, ' ').trim();
  }
  return { fixLine: fixLine, fixRow: fixRow, score2: score2, hasArabic: hasArabic, strip: strip, norm: norm, unvisual: unvisual, debugRaw: false };
})();

/* أمنية — text engine.
   كل حاجة الموديولات بتوريها بتتحسب من النص اللي هو بيرفعه.
   مفيش أي محتوى دراسة جوه التطبيق. */
window.OMT = (function () {
  'use strict';
  var S = window.OMS;

  var STOP = ('the a an and or of to in on for with from by as at is are was were be been being it its this that these those ' +
    'which who whom whose what when where how why not no than then there their they them he she his her you your we our ' +
    'can could may might must should would will shall do does did done have has had also such very more most less least ' +
    'other another each both few many much some any all into over under about between during after before while because ' +
    'if so but one two three first second same both only just like').split(' ')
    .concat(('من في على إلى الى عن مع هذا هذه ذلك تلك التي الذي هو هي هما كان كانت يكون تكون أن ان لا ما ثم أو او كل بين بعد قبل عند حتى قد لم لن هناك كما لكن حيث ولا وهو وهي أيضا كذلك عندما بينما خلال حول دون سوى غير').split(' '));

  function isStop(w) { return STOP.indexOf(String(w || '').toLowerCase()) >= 0; }

  /* ---------------- the uploaded document ---------------- */
  function doc() { return S.state.doc || null; }
  function pageCount() { return doc() ? doc().pages.length : 0; }
  function pageObj(n) {
    var d = doc();
    if (!d) return null;
    for (var i = 0; i < d.pages.length; i++) if (d.pages[i].n === n) return d.pages[i];
    return null;
  }
  function lines(n) { var p = pageObj(n); return p ? p.lines : []; }
  function displayLines(n) {
    var ls = lines(n), out = [];
    ls.forEach(function (l, i) {
      var t = String(l || '').trim();
      if (!t) return;
      var next = String(ls[i + 1] || '').trim().toLowerCase();
      if (next && words(t).length <= 6 && next.indexOf(t.toLowerCase()) === 0) return;
      out.push(t);
    });
    return out;
  }
  function pages() { var d = doc(); return d ? d.pages : []; }
  function fromPdf() { var d = doc(); return !!(d && d.src === 'pdf'); }

  /* ---------------- text ---------------- */
  function sentences(text) {
    var t = String(text || '').replace(/\s+/g, ' ').trim();
    if (!t) return [];
    /* العربي مفيش فيه حروف كابيتال، فالفصل بيحصل على علامة الوقف نفسها */
    t = t.replace(/([.!?؟])\s+(?=[A-Z0-9"'(\[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF])/g, '$1\n');
    return t.split('\n').map(function (s) { return s.trim(); }).filter(function (s) { return s.length > 2; });
  }
  /* a heading that the next line repeats is not a sentence of its own */
  function joinLines(ls) {
    var out = [];
    ls.forEach(function (l, i) {
      var t = String(l || '').trim();
      if (!t) return;
      var next = String(ls[i + 1] || '').trim().toLowerCase();
      if (next && words(t).length <= 6 && next.indexOf(t.toLowerCase()) === 0) return;
      /* a short line with no full stop is a heading: it does not run into the text under it */
      if (words(t).length <= 6 && !/[.!?:;]$/.test(t)) out.push(t + '.');
      else out.push(t);
    });
    return out.join(' ');
  }
  function allSentences() {
    var out = [];
    pages().forEach(function (p) {
      sentences(joinLines(p.lines)).forEach(function (s) { out.push({ s: s, page: p.n }); });
    });
    return out;
  }
  function words(s) { return String(s || '').split(/\s+/).filter(Boolean); }
  var ARL = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
  function isArabic(t) { return ARL.test(String(t || '')); }
  function arOnly(t) { return String(t || '').replace(/[^\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF\s]/g, '').trim(); }
  var ARDEF = /(?:^|\s)(هو|هي|هما|يعرف بأنه|تعرف بأنها|يسمى|تسمى|يُسمى|تُسمى|يطلق عليه|تطلق عليها|عبارة عن|يعني|تنقسم إلى|تتكون من|يتكون من|تحدث عندما|يحدث عندما|تحدث نتيجة|يحدث نتيجة)(?:\s|$)/;
  var ARCALLED = /(?:يسمى|تسمى|يُسمى|تُسمى|يطلق عليه|تطلق عليها)\s+([\u0600-\u06FF][\u0600-\u06FF\s]{2,40}?)(?:\s|$|[،.:])/;
  var ARCOLON = /^\s*([\u0600-\u06FF][\u0600-\u06FF\s]{2,40}?)\s*[:：]\s*(\S[\s\S]{3,})$/;
  function extractArabic(sent) {
    var out = [], seen = {};
    function push(t, def) {
      t = String(t || '').replace(/\s+/g, ' ').replace(/^[\s،.:؛"'«»]+|[\s،.:؛"'«»]+$/g, '').trim();
      if (t.length < 3 || t.length > 44) return;
      if (isStop(t)) return;
      if (seen[t]) return;
      seen[t] = 1;
      out.push({ t: t, def: def || null });
    }
    var m = sent.match(ARDEF);
    if (m) {
      var before = sent.slice(0, m.index).trim();
      var w = before.split(/\s+/);
      for (var k = Math.min(3, w.length); k >= 1; k--) {
        var cand = w.slice(w.length - k).join(' ');
        var head2 = w[w.length - k] || '';
        if (arOnly(head2).length < 2) continue;
        if (isStop(head2)) continue;
        push(cand, sent);
        break;
      }
    }
    var cm = sent.match(ARCALLED);
    if (cm) push(cm[1], sent);
    var col = sent.match(ARCOLON);
    if (col) push(col[1], sent);
    var q, re = /[«"“]([^«»"”]{3,44})[»"”]/g;
    while ((q = re.exec(sent))) push(q[1], sent);
    if (!out.length) {
      var ws = sent.split(/\s+/).filter(function (x) { return !isStop(x) && arOnly(x).length > 2; });
      if (ws.length >= 2) push(ws.slice(0, 2).join(' '), null);
      else if (ws.length === 1) push(ws[0], null);
    }
    return out;
  }

  /* ---- is this actually words, or a token / a scan with no text layer? ---- */
  /* arabic arrives in presentation forms from some PDFs, plus bidi control marks */
  var LETTER = /[A-Za-z\u0621-\u064A\u066E-\u06D3\u06FA-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
  function stripMarks(t) {
    return String(t || '').replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '');
  }
  function isReadableLine(l) {
    var t = stripMarks(String(l == null ? '' : l)).trim();
    if (t.length < 8) return false;
    var letters = (t.match(new RegExp(LETTER.source, 'g')) || []).length;
    if (letters < 8) return false;
    if (letters / t.length < 0.45) return false;
    var real = t.split(/\s+/).filter(function (w) {
      var hits = w.match(new RegExp(LETTER.source, 'g')) || [];
      return hits.length >= 2;
    });
    if (!real.length) return false;
    if (real.length === 1 && t.length > 24) return false;      /* one long token: a key, a hash, base64 */
    return true;
  }
  function readableLines(lines) { return (lines || []).filter(isReadableLine); }
  function looksLikeSecret(t) {
    var x = String(t || '').trim();
    if (!x) return false;
    if (/^(AIza[0-9A-Za-z_\-]{16,}|AQ\.[A-Za-z0-9_\-\.]{16,}|sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,})$/.test(x)) return true;
    /* a single blob with no spaces and no sentence in it */
    return !/\s/.test(x) && x.length >= 28 && /^[A-Za-z0-9_\-\.]+$/.test(x);
  }
  /* how much of a page list is real text */
  function textQuality(pages) {
    var read = 0, lines = 0;
    (pages || []).forEach(function (p) {
      var ok = readableLines(p && p.lines);
      if (ok.length) { read++; lines += ok.length; }
    });
    return { pages: (pages || []).length, read: read, lines: lines };
  }

  function clean(t) {
    t = String(t || '').replace(/\s+/g, ' ').trim();
    t = t.replace(/^[\s"'“”(\[]+/, '').replace(/[\s"'“”)\].,;:]+$/, '');
    t = t.replace(/^(?:the|a|an)\s+/i, '');
    return t.trim();
  }
  function termLike(t) {
    if (!t) return false;
    var w = words(t);
    if (!w.length || w.length > 3) return false;
    if (t.length < 3 || t.length > 40) return false;
    if (/^\d/.test(t)) return false;
    if (isStop(w[0]) || isStop(w[w.length - 1])) return false;
    for (var i = 1; i < w.length - 1; i++) if (isStop(w[i])) return false;
    if (!/[a-z]/i.test(t)) return false;
    return true;
  }

  /* ---- what the book itself marks as a term ---- */
  var DEF = /\b(is|are|was|were|means|refers to|is defined as|are defined as|is called|are called|is known as|are known as|is described as|includes|consists of|occurs when|happens when|happens because|is the process|are the process)\b/i;
  var CALLED = /\b(?:is|are)\s+(?:called|known as|termed|referred to as)\s+([A-Za-z][A-Za-z\-]*(?:\s+[A-Za-z][A-Za-z\-]*){0,2})/;
  var COLON = /^\s*([A-Z][A-Za-z\-]*(?:\s+[A-Za-z\-]+){0,3})\s*[:\uFF1A\u2014\u2013]\s*(\S[\s\S]{3,})$/;
  var QUOTED = /["\u201C'\u2018]([A-Za-z][A-Za-z\-]*(?:\s+[A-Za-z][A-Za-z\-]*){0,2})["\u201D'\u2019]/g;
  var BOLDED = /\*\*([^*]{2,40})\*\*/g;
  var CAPPH = /\b([A-Z][A-Za-z\-]+(?:\s+(?:of|the|and)?\s*[A-Z][A-Za-z\-]+){0,2})\b/g;

  /* a term can be up to four words and may carry a small word inside ("Law of Gravity") */
  function phraseOk(t) {
    var w = words(t);
    if (!w.length || w.length > 4) return false;
    if (t.length < 3 || t.length > 44) return false;
    if (/^\d/.test(t)) return false;
    if (/[,;:!?()\[\]\/]/.test(t)) return false;
    if (isStop(w[0]) || isStop(w[w.length - 1])) return false;
    if (!/[a-z]/i.test(t)) return false;
    return true;
  }

  /* words that carry no meaning as a term on their own */
  var GENERIC = ('process thing way part type kind example case number amount group set lot place people person work name fact ' +
    'reason method form state result time times point level side end start change use need help body thing things').split(' ');

  /* the words a textbook uses to end a subject */
  var VERBISH = /^(is|are|was|were|be|been|being|has|have|had|can|could|may|might|must|should|will|would|does|do|did|means|refer|refers|include|includes|consist|consists|occur|occurs|happen|happens|act|acts|control|controls|absorb|absorbs|convert|converts|build|builds|split|splits|reduce|reduces|increase|increases|cause|causes|help|helps|carry|carries|produce|produces|use|uses|make|makes|allow|allows|prevent|prevents|require|requires|contain|contains|show|shows|give|gives|take|takes|become|becomes|remain|remains|appear|appears|lead|leads|result|results|depend|depends)$/i;

  /* the subject of a sentence: what the book is talking about */
  function subjectOf(sent) {
    var w = words(sent), out = [];
    for (var i = 0; i < w.length && out.length < 3; i++) {
      var raw = w[i].replace(/[^A-Za-z\-']/g, '');
      if (!raw) break;
      if (!out.length && /^(the|a|an)$/i.test(raw)) continue;
      if (out.length && (VERBISH.test(raw) || isStop(raw))) break;
      out.push(raw);
    }
    var t = clean(out.join(' '));
    return phraseOk(t) ? t : '';
  }
  function atSentenceStart(sent, idx) {
    var before = String(sent).slice(0, idx).replace(/[\s"'\u201C\u201D(\[]+$/, '');
    return !before || /[.!?;:]$/.test(before);
  }

  /* every term candidate in one sentence, with the sentence that carries it */
  function extractTerms(sent, caps) {
    var ar = isArabic(sent) ? extractArabic(sent) : [];
    if (ar.length && !/[A-Za-z]{3,}/.test(sent)) return ar;
    var out = [], seen = {};
    function push(t, def) {
      var c = clean(t);
      if (!c || !phraseOk(c)) return;
      if (GENERIC.indexOf(c.toLowerCase()) >= 0) return;
      var k = c.toLowerCase();
      if (seen[k]) { if (def && !seen[k].def) seen[k].def = def; return; }
      var o = { t: c, def: def || null };
      seen[k] = o; out.push(o);
    }
    /* "X is ...", "X refers to ...", "the process ... is called X" */
    var m = DEF.exec(sent);
    if (m) {
      var subj = subjectOf(sent);
      if (subj) push(subj, sent);
      /* the phrase right before the verb, when the sentence has no clean subject */
      var clause = subj ? '' : sent.slice(0, m.index).split(/[,;:]/).pop();
      if (subj) clause = ''; else clause = sent.slice(0, m.index).split(/[,;:]/).pop();
      clause = clause.split(/\b(where|which|who|that|when|because|while|if|so)\b/i).pop();
      var w = words(clause);
      for (var k = Math.min(3, w.length); k >= 1; k--) {
        var cand = clean(w.slice(w.length - k).join(' '));
        if (phraseOk(cand) && !VERBISH.test(words(cand)[0])) { push(cand, sent); break; }
      }
    }
    var cm = CALLED.exec(sent);
    if (cm) push(cm[1], sent);
    /* "Term: the definition" */
    var col = COLON.exec(sent);
    if (col) push(col[1], sent);
    /* quoted or bold words are the book pointing at a term */
    var q;
    QUOTED.lastIndex = 0; while ((q = QUOTED.exec(sent))) push(q[1], sent);
    BOLDED.lastIndex = 0; while ((q = BOLDED.exec(sent))) push(q[1], sent);
    /* capitalised phrases: Light Reactions, Calvin Cycle, Krebs cycle */
    var re = new RegExp(CAPPH.source, 'g');
    while ((q = re.exec(sent))) {
      var ph = clean(q[1]), ww = words(ph);
      if (!phraseOk(ph)) continue;
      if (ww.length === 1 && atSentenceStart(sent, q.index) && !(caps && caps[ph.toLowerCase()])) continue;
      if (ww.length === 1 && ph.length < 4) continue;
      push(ph, null);
    }
    /* the sentence's own subject: the book's topic even without a definition verb */
    if (!m) {
      var sj = subjectOf(sent);
      if (sj) push(sj, null);
    }
    return ar.concat(out);
  }
  function termsIn(sent) { return extractTerms(sent).map(function (x) { return x.t; }); }

  /* words the document itself capitalises mid-sentence: its own vocabulary */
  function capVocab() {
    var caps = {};
    allSentences().forEach(function (o) {
      var re = new RegExp(CAPPH.source, 'g'), q;
      while ((q = re.exec(o.s))) {
        var ph = clean(q[1]), ww = words(ph);
        if (!phraseOk(ph)) continue;
        if (ww.length === 1 && atSentenceStart(o.s, q.index)) continue;
        caps[ph.toLowerCase()] = 1;
        if (ww.length === 1) caps[ww[0].toLowerCase()] = 1;
      }
    });
    return caps;
  }

  /* the longest run of two content words in a sentence: the fallback unit */
  function keyPhrase(s) {
    if (isArabic(s) && !/[A-Za-z]{4,}/.test(s)) {
      var aw = String(s).split(/\s+/).map(function (x) { return arOnly(x); }).filter(Boolean);
      var best = '', bestLen = 0;
      for (var q = 0; q < aw.length - 1; q++) {
        var a1 = aw[q], b1 = aw[q + 1];
        if (a1.length < 3 || b1.length < 3) continue;
        if (isStop(a1) || isStop(b1)) continue;
        var pr2 = a1 + ' ' + b1;
        if (pr2.length > bestLen) { best = pr2; bestLen = pr2.length; }
      }
      return best;
    }
    var w = words(String(s || '').replace(/[^A-Za-z0-9\s\-]/g, ' '));
    var best = '', bestLen = 0;
    for (var i = 0; i < w.length - 1; i++) {
      var a = w[i], b = w[i + 1];
      if (isStop(a) || isStop(b) || a.length < 3 || b.length < 3) continue;
      var pr = a + ' ' + b;
      if (pr.length > bestLen) { best = pr; bestLen = pr.length; }
    }
    return best;
  }

  var cache = null, cacheKey = '';
  function key() {
    var d = doc();
    return d ? (d.name + '|' + d.pages.length + '|' + (d.pages[0] ? d.pages[0].lines.length : 0)) : '';
  }

  /* the document's own vocabulary, ranked: defined terms first, then frequent phrases */
  function terms() {
    var k = key();
    if (cache && cacheKey === k) return cache;
    var map = {}, order = [];
    function add(t, page, def, w, sent) {
      var kk = t.toLowerCase();
      if (!map[kk]) { map[kk] = { t: t, page: page, def: def, sent: sent || null, n: 0, score: 0 }; order.push(kk); }
      var x = map[kk];
      x.n++;
      x.score += w;
      if (def && !x.def) { x.def = def; x.page = page; }
      if (sent && !x.sent) { x.sent = sent; if (!x.def) x.page = page; }
    }
    var caps = capVocab();
    allSentences().forEach(function (o) {
      extractTerms(o.s, caps).forEach(function (x) { add(x.t, o.page, x.def, x.def ? 5 : (caps[x.t.toLowerCase()] ? 3 : 1), o.s); });
      /* arabic phrases that repeat across the book */
      if (isArabic(o.s)) {
        var aw2 = o.s.split(/\s+/);
        for (var q3 = 0; q3 < aw2.length - 1; q3++) {
          var x1 = arOnly(aw2[q3]), x2 = arOnly(aw2[q3 + 1]);
          if (x1.length < 3 || x2.length < 3) continue;
          if (isStop(x1) || isStop(x2)) continue;
          add(x1 + ' ' + x2, o.page, null, 1, o.s);
        }
      }
      /* noun phrases that repeat across the book */
      var ph = o.s.match(/\b[A-Za-z][A-Za-z\-]+(?:\s+[a-z][A-Za-z\-]+)?\b/g) || [];
      ph.forEach(function (p) {
        var c = clean(p);
        if (!termLike(c)) return;
        if (words(c).length < 2 && c.length < 8) return;
        if (isStop(words(c)[0])) return;
        add(c, o.page, null, 1, o.s);
      });
    });
    var list = order.map(function (k2) { return map[k2]; });
    list = list.filter(function (x) { return x.score >= 2; });
    list.sort(function (a, b) { return (b.score - a.score) || (b.n - a.n) || (b.t.length - a.t.length); });
    /* drop phrases contained in a stronger one with the same page */
    var keep = [];
    list.forEach(function (x) {
      var dup = keep.some(function (y) {
        if (y.t.toLowerCase() === x.t.toLowerCase()) return true;
        if (x.def || y.def) return false;
        return x.t.length < 14 && y.t.toLowerCase().indexOf(x.t.toLowerCase()) >= 0;
      });
      if (!dup) keep.push(x);
    });
    cache = keep.slice(0, 80); cacheKey = k;
    return cache;
  }

  function termsInLine(line) {
    var low = ' ' + String(line).toLowerCase() + ' ';
    var out = [];
    terms().forEach(function (x) {
      if (low.indexOf(' ' + x.t.toLowerCase()) >= 0) out.push(x.t);
    });
    return out.slice(0, 3);
  }

  /* numbers with a unit: the other half of a textbook */
  function numbers() {
    var out = [];
    allSentences().forEach(function (o) {
      var re = /\b(\d+(?:\.\d+)?)\s*(°?\s?C\b|°?\s?F\b|%|mg|ml|mmHg|hours?|minutes?|seconds?|days?|weeks?|months?|years?|times?|beats?)/g, m;
      while ((m = re.exec(o.s))) {
        out.push({ v: (m[1] + ' ' + m[2]).replace(/\s+/g, ' ').trim(), sent: o.s, page: o.page });
      }
    });
    return out;
  }

  /* ---------------- quiz built from the text ---------------- */
  function cap(t) { t = String(t || ''); return t.charAt(0).toUpperCase() + t.slice(1); }
  function escRe(t) { return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function distinct(list) {
    var seen2 = {}, out = [];
    list.forEach(function (x) {
      var k = String(x).toLowerCase();
      if (seen2[k]) return;
      seen2[k] = 1; out.push(x);
    });
    return shuffle(out);
  }
  function indexOfLabel(list, label) {
    var k = String(label).toLowerCase();
    for (var i = 0; i < list.length; i++) if (String(list[i]).toLowerCase() === k) return i;
    return 0;
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function pick(pool, not, n) {
    var out = [], used = {};
    used[String(not).toLowerCase()] = 1;
    shuffle(pool.slice()).forEach(function (x) {
      if (out.length >= n) return;
      var k = String(x).toLowerCase();
      if (used[k]) return;
      used[k] = 1; out.push(x);
    });
    return out;
  }

  function quizFor(pageN) {
    var all = terms(), nums = numbers();
    var out = [], seen = {};
    var pool = all.map(function (x) { return x.t; });

    all.forEach(function (x, i) {
      if (pageN && x.page !== pageN) return;
      var sent = x.def || x.sent;
      if (!sent) return;
      var w = words(sent);
      if (w.length < 6) return;
      var re = new RegExp(escRe(x.t), 'i');
      if (!re.test(sent)) return;
      if (seen[sent]) return;
      var opts = pick(pool, x.t, 3);
      if (opts.length < 1) return;
      seen[sent] = 1;
      var options = distinct([cap(x.t)].concat(opts.map(cap)));
      out.push({
        id: 'q-t' + i + '-' + x.page,
        page: x.page,
        kind: 'term',
        prompt: cap(sent.replace(re, '______')),
        options: options,
        correct: indexOfLabel(options, cap(x.t)),
        why: 'من صفحة ' + x.page + ': ' + sent
      });
    });

    nums.forEach(function (x, i) {
      if (pageN && x.page !== pageN) return;
      var re = new RegExp('\\b' + escRe(x.v.split(' ')[0]) + '\\b');
      if (!re.test(x.sent)) return;
      if (seen[x.sent]) return;
      var others = nums.filter(function (y) { return y.v !== x.v; }).map(function (y) { return y.v; });
      var opts = pick(others, x.v, 3);
      if (opts.length < 2) return;
      seen[x.sent] = 1;
      var options = distinct([x.v].concat(opts));
      out.push({
        id: 'q-n' + i + '-' + x.page,
        page: x.page,
        kind: 'num',
        prompt: x.sent.replace(re, '______'),
        options: options,
        correct: indexOfLabel(options, x.v),
        why: 'من صفحة ' + x.page + ': ' + x.sent
      });
    });

    /* ordinary prose with no defined terms: cloze the sentence's key phrase */
    if (out.length < 6) {
      var phrases = [];
      allSentences().forEach(function (o) {
        var ph = keyPhrase(o.s);
        if (ph) phrases.push(ph);
      });
      allSentences().forEach(function (o, i) {
        if (out.length >= 10) return;
        if (pageN && o.page !== pageN) return;
        if (words(o.s).length < 8) return;
        var ph = keyPhrase(o.s);
        if (!ph) return;
        var re2 = new RegExp(escRe(ph), 'i');
        if (!re2.test(o.s) || seen[o.s]) return;
        var opts2 = pick(distinct(phrases), ph, 3);
        if (opts2.length < 1) return;
        seen[o.s] = 1;
        var options2 = distinct([ph].concat(opts2));
        out.push({
          id: 'q-p' + i + '-' + o.page,
          page: o.page,
          kind: 'phrase',
          prompt: cap(o.s.replace(re2, '______')),
          options: options2.map(cap),
          correct: indexOfLabel(options2.map(cap), cap(ph)),
          why: 'من صفحة ' + o.page + ': ' + o.s
        });
      });
    }

    return out;
  }

  function buildQuiz(pageN, max) {
    var list = quizFor(pageN);
    if (!list.length) list = quizFor(null);
    /* spread over pages: take one question per page first */
    var byPage = {}, order = [];
    list.forEach(function (q) {
      if (!byPage[q.page]) { byPage[q.page] = []; order.push(q.page); }
      byPage[q.page].push(q);
    });
    var out = [], round = 0, more = true;
    while (more && (!max || out.length < max)) {
      more = false;
      order.forEach(function (p) {
        if (byPage[p][round]) { out.push(byPage[p][round]); more = true; }
      });
      round++;
      if (round > 12) break;
    }
    return max ? out.slice(0, max) : out;
  }

  /* ---------------- flashcards ---------------- */
  function buildDeck() {
    var out = [], seen = {};
    terms().forEach(function (x) {
      var s = x.def || x.sent;
      if (!s || words(s).length < 6) return;
      var k = x.t.toLowerCase();
      if (seen[k]) return;
      seen[k] = 1;
      if (s.length > 190) s = s.slice(0, 187) + '…';
      out.push({ front: cap(x.t), back: s, page: x.page, kind: x.def ? 'def' : 'sent' });
    });
    /* a page of plain prose still gets cards: finish the sentence */
    if (out.length < 4) {
      allSentences().forEach(function (o) {
        if (out.length >= 8) return;
        if (words(o.s).length < 7) return;
        var ph = keyPhrase(o.s);
        if (!ph) return;
        var re = new RegExp(escRe(ph), 'i');
        if (!re.test(o.s)) return;
        out.push({ front: cap(o.s.replace(re, '______')), back: cap(ph), page: o.page, kind: 'cloze' });
      });
    }
    return out;
  }

  /* ---------------- mind map ---------------- */
  function buildMap() {
    var d = doc();
    var t = terms();
    var center = 'كتابك';
    var first = pages()[0];
    if (first && first.lines && first.lines[0]) center = String(first.lines[0]).trim().slice(0, 30);
    else if (d && d.name) center = d.name.replace(/\.pdf$/i, '').replace(/[_\-]+/g, ' ').slice(0, 26);
    var branches = t.filter(function (x) {
      return String(x.t).toLowerCase() !== String(center).toLowerCase();
    }).slice(0, 6).map(function (x, i) {
      var kids = [];
      allSentences().forEach(function (o) {
        if (kids.length >= 3) return;
        if (o.s.toLowerCase().indexOf(x.t.toLowerCase()) < 0) return;
        if (o.s === (x.def || x.sent)) return;
        var w = words(o.s);
        kids.push(w.slice(0, 6).join(' ') + (w.length > 6 ? '…' : ''));
      });
      return { id: 'b' + i, t: cap(x.t), page: x.page, def: x.def || '', kids: kids };
    });
    return { center: center, branches: branches };
  }

  /* ---------------- essay / solve ---------------- */
  function solveSet() {
    var out = [];
    terms().forEach(function (x) {
      var base = x.def || x.sent;
      if (!base || out.length >= 6) return;
      var related = [];
      allSentences().forEach(function (o) {
        if (related.length >= 3) return;
        if (o.s === base) return;
        if (o.s.toLowerCase().indexOf(x.t.toLowerCase()) < 0) return;
        related.push(o.s);
      });
      out.push({
        term: cap(x.t),
        page: x.page,
        q: 'اشرح ' + x.t + ' زي ما الكتاب قاله.',
        answer: [base].concat(related)
      });
    });
    return out;
  }

  /* ---------------- summary ---------------- */
  function summaryFor(from, to) {
    var out = [];
    pages().forEach(function (p) {
      if (p.n < from || p.n > to) return;
      var ss = sentences(joinLines(p.lines));
      if (!ss.length) return;
      var title = p.lines[0] ? p.lines[0].slice(0, 90) : 'Page ' + p.n;
      var picked = [];
      ss.forEach(function (s) {
        if (picked.length >= 3) return;
        if (s.slice(0, 60) === title) return;
        var w = words(s);
        if (w.length < 5) return;
        var score = 0;
        if (DEF.test(s)) score += 2;
        if (/\d/.test(s)) score += 2;
        if (w.length > 9) score += 1;
        if (score > 0) picked.push({ s: s, score: score });
      });
      picked.sort(function (a, b) { return b.score - a.score; });
      var lines = picked.length ? picked.slice(0, 3).map(function (x) { return x.s; })
        : ss.slice(0, 2);
      out.push({ n: p.n, t: title, lines: lines });
    });
    return out;
  }

  return {
    doc: doc, pageCount: pageCount, pages: pages, pageObj: pageObj, lines: lines, fromPdf: fromPdf,
    sentences: sentences, allSentences: allSentences,
    isReadableLine: isReadableLine, readableLines: readableLines, looksLikeSecret: looksLikeSecret, textQuality: textQuality, terms: terms, termsInLine: termsInLine, displayLines: displayLines,
    numbers: numbers, buildQuiz: buildQuiz, buildDeck: buildDeck, buildMap: buildMap,
    solveSet: solveSet, summaryFor: summaryFor, cap: cap
  };
})();
/* أمنية — التكرار المتباعد، الامتحان التجريبي، الصوت، البحث والحفظ.
   كل حاجة هنا بتتحسب من كتابه هو. مفيش أي محتوى دراسة جوه الملف ده. */
window.OMSRS = (function () {
  'use strict';
  var S = window.OMS;
  var T = window.OMT;

  var DAY = 86400000;
  /* صندوق لكل كارت: كل مرة تعرفه بينزل صندوق لفوق، والغلط بيرجّعه لأول صندوق */
  var BOX = [0, 1, 3, 7, 16, 35, 60];
  var WRONG_GAP = 12 * 60 * 1000; /* الكارت اللي تغلط فيه يرجع بعد ١٢ دقيقة */

  function box() {
    var s = S.state;
    if (!s.srs || typeof s.srs !== 'object') s.srs = { key: '', cards: {} };
    if (!s.srs.cards) s.srs.cards = {};
    if (!Array.isArray(s.saved)) s.saved = [];
    if (!s.examDate) s.examDate = '';
    return s.srs;
  }
  function docKey() { var d = T.doc(); return d ? (d.name + '|' + T.pageCount()) : ''; }
  function keyOf(t) { return String(t || '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 70); }

  /* الكروت بتتصنع من كروت الفلاش اللي بتتطلع من كتابه، وبتتبني مرة لكل كتاب */
  function ensure() {
    var s = box(), k = docKey();
    if (!k) return s;
    if (s.key === k) return s;
    s.key = k;
    s.cards = {};
    (T.buildDeck() || []).forEach(function (c) {
      var kk = keyOf(c.front);
      if (!kk) return;
      s.cards[kk] = { t: c.front, back: c.back, page: c.page, box: 0, due: 0, seen: 0, right: 0, wrong: 0 };
    });
    S.save();
    return s;
  }
  function cards() {
    var s = ensure();
    return Object.keys(s.cards).map(function (k) { return s.cards[k]; });
  }
  function weakPages() {
    var st = S.stats();
    return (st && st.weakPages) || [];
  }
  function dueList(mode) {
    var now = Date.now(), wp = weakPages();
    var all = cards();
    var list = mode === 'weak'
      ? all.filter(function (c) { return wp.indexOf(c.page) >= 0; })
      : all.filter(function (c) { return !c.due || c.due <= now; });
    list.sort(function (a, b) {
      return ((b.wrong || 0) - (a.wrong || 0)) || ((a.due || 0) - (b.due || 0));
    });
    return list.slice(0, 20);
  }
  function dueCount() { return dueList('due').length; }
  function laterCount() {
    var now = Date.now();
    return cards().filter(function (c) { return c.due > now && c.due <= now + DAY; }).length;
  }
  function grade(card, ok) {
    if (!card) return;
    var now = Date.now();
    card.seen = (card.seen || 0) + 1;
    card.last = now;
    if (ok) {
      card.right = (card.right || 0) + 1;
      card.box = Math.min(BOX.length - 1, (card.box || 0) + 1);
      card.due = now + BOX[card.box] * DAY;
    } else {
      card.wrong = (card.wrong || 0) + 1;
      card.box = 0;
      card.due = now + WRONG_GAP;
    }
    S.save();
  }

  /* ---------------- الامتحان التجريبي ---------------- */
  /* أسئلة من كروت كتابه كمان، عشان الامتحان ميبقاش ٥ أسئلة على كتاب ١٤ صفحة */
  function deckQuiz() {
    var deck = T.buildDeck() || [];
    var out = [];
    if (deck.length < 4) return out;
    deck.forEach(function (c, i) {
      if (out.length >= 12) return;
      var back = String(c.back || '');
      if (back.length < 24) return;
      var opts = [back];
      var j = 1;
      while (opts.length < 4 && j <= deck.length) {
        var o = deck[(i + j * 3) % deck.length];
        if (o && o.back && opts.indexOf(o.back) < 0) opts.push(String(o.back));
        j++;
      }
      if (opts.length < 3) return;
      var order = opts.slice();
      for (var k = order.length - 1; k > 0; k--) {
        var m = Math.floor(Math.random() * (k + 1));
        var tmp = order[k]; order[k] = order[m]; order[m] = tmp;
      }
      out.push({
        page: c.page,
        prompt: c.kind === 'cloze' ? 'كمّل: ' + c.front : 'إيه اللي بيوصف "' + c.front + '"؟',
        options: order.map(function (x) { return x.length > 130 ? x.slice(0, 127) + '…' : x; }),
        correct: order.indexOf(back),
        why: 'من صفحة ' + c.page
      });
    });
    return out;
  }
  function pool() {
    var a = [];
    try { a = T.buildQuiz(null, 500) || []; } catch (e) { a = []; }
    var seen = {}, out = [];
    a.concat(deckQuiz()).forEach(function (q) {
      var k = String(q.prompt || '').slice(0, 50);
      if (!k || seen[k]) return;
      seen[k] = 1;
      out.push(q);
    });
    return out;
  }
  function examPoolCount() { return pool().length; }
  function examBuild(minutes) {
    var list = pool();
    if (list.length < 4) return { err: 'كتابك لسه مطلعش أسئلة كفاية للامتحان. الأسئلة بتتصنع من جمل الشرح في كتابك، فمحتاج صفحات فيها كلام كامل.' };
    var take = Math.min(list.length, 20);
    var e = {
      on: true,
      list: list.slice(0, take),
      answers: {},
      minutes: minutes || 15,
      deadline: Date.now() + (minutes || 15) * 60000,
      done: false,
      at: Date.now()
    };
    S.state.exam = e;
    S.save();
    return { ok: true, exam: e };
  }
  function examScore(e) {
    var right = 0;
    (e.list || []).forEach(function (q, i) {
      if (e.answers && e.answers[i] === q.correct) right++;
    });
    return { right: right, total: (e.list || []).length };
  }

  /* ---------------- البحث والحفظ ---------------- */
  function search(q) {
    var ql = String(q || '').toLowerCase().trim();
    var out = [];
    if (ql.length < 2) return out;
    T.pages().forEach(function (p) {
      (p.lines || []).forEach(function (l, i) {
        var s = String(l || '');
        if (s.toLowerCase().indexOf(ql) >= 0) out.push({ p: p.n, i: i, line: s });
      });
    });
    return out.slice(0, 40);
  }
  function saved() { box(); return S.state.saved || []; }
  function isSaved(p, line) {
    var s = box();
    var t = String(line || '').trim();
    return (s.saved || []).some(function (x) { return x.p === p && x.line === t; });
  }
  function saveLine(p, line) {
    var s = box();
    var t = String(line || '').trim();
    if (!t) return false;
    if (isSaved(p, t)) return false;
    S.state.saved.unshift({ p: p, line: t, at: Date.now() });
    S.state.saved = S.state.saved.slice(0, 200);
    S.save();
    return true;
  }
  function unsave(p, line) {
    var s = box();
    var t = String(line || '').trim();
    S.state.saved = (S.state.saved || []).filter(function (x) { return !(x.p === p && x.line === t); });
    S.save();
  }

  /* ---------------- الصوت ---------------- */
  var synth = (typeof window !== 'undefined' && window.speechSynthesis) || null;
  var cacheVoices = null;
  var spoken = 0, endCb = null, failCb = null;
  var ctx = null, audioSrc = null, ttsOn = false;
  function voices() {
    if (!synth) return [];
    var v = [];
    try { v = synth.getVoices() || []; } catch (e) { v = []; }
    if (v.length) cacheVoices = v;
    return cacheVoices || v;
  }
  /* صوت الجهاز نفسه: عربي للنص العربي وإنجليزي للنص الإنجليزي */
  function pickVoice(ar) {
    var v = voices(), i;
    var chosen = (S.state.ai && S.state.ai.voice) ? String(S.state.ai.voice) : '';
    if (chosen && chosen !== 'gemini') {
      for (i = 0; i < v.length; i++) if (v[i].name === chosen) return v[i];
    }
    var want = ar ? /^ar(\b|-|_)/i : /^en(\b|-|_)/i;
    for (i = 0; i < v.length; i++) {
      var lang = String(v[i].lang || '');
      if (!want.test(lang)) continue;
      if (ar && /^ar-eg/i.test(lang)) return v[i];
      return v[i];
    }
    return null;
  }
  function hasArabic(s) { return /[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(String(s || '')); }
  /* النصوص الطويلة بتتقطع، وإلا المتصفح بيقطع الصوت في النص */
  function pack(text, max) {
    var t = String(text || '').replace(/\s+/g, ' ').trim();
    var parts = t.replace(/([.!?؟])\s+/g, '$1\n').split('\n');
    var out = [], cur = '';
    parts.forEach(function (p) {
      p = String(p || '').trim();
      if (!p) return;
      if (!cur) { cur = p; return; }
      if ((cur + ' ' + p).length <= max) { cur += ' ' + p; return; }
      out.push(cur);
      cur = p;
    });
    if (cur) out.push(cur);
    var final = [];
    out.forEach(function (c) {
      if (c.length <= max * 1.6) { final.push(c); return; }
      var w = c.split(' '), line = '';
      w.forEach(function (x) {
        if (!line) { line = x; return; }
        if ((line + ' ' + x).length <= max) { line += ' ' + x; return; }
        final.push(line); line = x;
      });
      if (line) final.push(line);
    });
    return final;
  }
  function speakText(text, opts) {
    opts = opts || {};
    if (S.state.ai && S.state.ai.voice === 'gemini') opts.model = true;
    stopSpeak();
    var body = String(text || '').trim();
    if (!body) return { ok: false, why: 'empty' };
    var ar = hasArabic(body);
    var v = pickVoice(ar);
    var key = S.cleanKey(S.state.ai && S.state.ai.key);
    function device() {
      if (!synth || !v) return false;
      var list = pack(body, 180);
      if (!list.length) return false;
      for (var i = 0; i < list.length; i++) {
        var u = new SpeechSynthesisUtterance(list[i]);
        u.voice = v;
        u.lang = v.lang || (ar ? 'ar-EG' : 'en-US');
        u.rate = ar ? 0.95 : 1;
        u.pitch = 1;
        if (i === list.length - 1) {
          u.onend = function () { spoken = 0; if (endCb) endCb(); };
          u.onerror = function () { spoken = 0; if (endCb) endCb(); };
        }
        try { synth.speak(u); } catch (e) { spoken = 0; return false; }
      }
      spoken = 1;
      return true;
    }
    /* الصوت الأوضح من Gemini لما يطلبه هو، أو لما الجهاز مفيهوش صوت ينفع */
    if (opts.model || !v) {
      if (key) {
        ttsOn = true;
        ttsGemini(body).then(function (out) {
          if (!playPcm(out.audio, out.rate)) {
            ttsOn = false;
            if (!device() && failCb) failCb('noplay');
          }
        })['catch'](function (e) {
          ttsOn = false;
          if (device()) return;
          if (failCb) failCb((e && e.message === 'nokey') ? 'nokey' : 'nomodel');
        });
        return { ok: true, path: 'model' };
      }
      if (!device()) return { ok: false, why: ar ? 'noar' : 'noen' };
      return { ok: true, path: 'device' };
    }
    if (!device()) return { ok: false, why: ar ? 'noar' : 'noen' };
    return { ok: true, path: 'device' };
  }
  function playPcm(b64, rate) {
    var bin = atob(String(b64 || ''));
    var n = bin.length >> 1;
    if (!n) return false;
    var C = window.AudioContext || window.webkitAudioContext;
    if (!C) return false;
    if (!ctx) ctx = new C();
    try { if (ctx.state === 'suspended') ctx.resume(); } catch (e) {}
    var ab = ctx.createBuffer(1, n, rate || 24000);
    var ch = ab.getChannelData(0);
    for (var i = 0; i < n; i++) {
      var lo = bin.charCodeAt(i * 2), hi = bin.charCodeAt(i * 2 + 1);
      var sm = ((hi << 8) | lo) << 16 >> 16;
      ch[i] = sm / 32768;
    }
    audioSrc = ctx.createBufferSource();
    audioSrc.buffer = ab;
    audioSrc.connect(ctx.destination);
    audioSrc.onended = function () { ttsOn = false; audioSrc = null; if (endCb) endCb(); };
    audioSrc.start(0);
    return true;
  }
  /* أصوات Gemini المجانية على الخطة المجانية: 3.8 flash tts و3.8 flash-lite tts.
     موديلات 2.5 tts بتتقفل يوم 18 ديسمبر 2026، فمش بنستخدمها خالص. */
  var TTS_MODELS = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'];
  function ttsGemini(text) {
    var key = S.cleanKey(S.state.ai && S.state.ai.key);
    if (!key) return Promise.reject(new Error('nokey'));
    var body = {
      contents: [{ role: 'user', parts: [{ text: 'اقرا النص ده بصوت هادي وواضح:\n\n' + String(text || '').slice(0, 3000) }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } }
      }
    };
    function call(i) {
      if (i >= TTS_MODELS.length) return Promise.reject(new Error('nomodel'));
      var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + TTS_MODELS[i] + ':generateContent?key=' + encodeURIComponent(key);
      return Promise.resolve()
        .then(function () {
          return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        }, function () { return null; })
        .then(function (r) {
          if (!r) return call(i + 1);
          return r.json()['catch'](function () { return {}; }).then(function (j) { return { ok: r.ok, status: r.status, j: j }; });
        })
        .then(function (res) {
          if (!res || !res.ok) return call(i + 1);
          var parts = (((res.j.candidates || [])[0] || {}).content || {}).parts || [];
          for (var k = 0; k < parts.length; k++) {
            var inl = parts[k].inlineData || parts[k].inline_data;
            if (inl && inl.data) {
              var m = String(inl.mimeType || inl.mime_type || '').match(/rate=(\d+)/);
              return { audio: inl.data, rate: m ? +m[1] : 24000 };
            }
          }
          return call(i + 1);
        });
    }
    return call(0);
  }
  function stopSpeak() {
    try { if (synth) synth.cancel(); } catch (e) {}
    try { if (audioSrc) { audioSrc.onended = null; audioSrc.stop(0); } } catch (e) {}
    audioSrc = null; ttsOn = false; spoken = 0;
  }
  function speaking() {
    if (spoken || ttsOn) return true;
    try { return !!(synth && synth.speaking); } catch (e) { return false; }
  }
  function onDone(fn) { endCb = fn; }
  function onFail(fn) { failCb = fn; }

  /* ---------------- الامتحان: أيام ونقاط ضعف ---------------- */
  function daysLeft() {
    var d = S.state.examDate;
    if (!d) return null;
    var t = new Date(d + 'T00:00:00').getTime();
    if (isNaN(t)) return null;
    var today = new Date(new Date().toDateString()).getTime();
    return Math.round((t - today) / DAY);
  }
  /* أول صفحات يراجعها النهاردة قبل الامتحان: الأكتر غلط الأول */
  function reviewPlan() {
    var wp = weakPages();
    if (!wp.length) return [];
    var dl = daysLeft();
    var per = (dl != null && dl > 0) ? Math.max(1, Math.ceil(wp.length / dl)) : Math.min(4, wp.length);
    return wp.slice(0, per);
  }

  /* كتابه عربي؟ النص بيطلع من الـ PDF بحروف العرض والمقلوب، فبنقولها له صريحة */
  function arabicOnly() {
    var d = T.doc();
    if (!d) return false;
    var ar = 0, lat = 0;
    d.pages.forEach(function (p) {
      (p.lines || []).forEach(function (l) {
        var s = String(l || '');
        ar += (s.match(/[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/g) || []).length;
        lat += (s.match(/[A-Za-z]/g) || []).length;
      });
    });
    return ar > 40 && ar > lat * 3;
  }

  return {
    ensure: ensure,
    cards: cards,
    dueList: dueList,
    dueCount: dueCount,
    laterCount: laterCount,
    grade: grade,
    weakPages: weakPages,
    reviewPlan: reviewPlan,
    daysLeft: daysLeft,
    examPoolCount: examPoolCount,
    examBuild: examBuild,
    examScore: examScore,
    search: search,
    saved: saved,
    isSaved: isSaved,
    saveLine: saveLine,
    unsave: unsave,
    pickVoice: pickVoice,
    hasArabic: hasArabic,
    speakText: speakText,
    stopSpeak: stopSpeak,
    speaking: speaking,
    onDone: onDone,
    onFail: onFail,
    playPcm: playPcm,
    ttsGemini: ttsGemini,
    arabicOnly: arabicOnly
  };
})();
/* أمنية — offline PDF reader (pdf.js bundled locally, nothing leaves the device) */
window.OMP = (function () {
  'use strict';

  var libP = null;
  var textCache = {};
  var imgCache = {};
  var imgOrder = [];
  var docKey = '';
  var docRef = null;

  function base() { return window.__OMNIA_ASSETS || './assets/'; }

  function urls() {
    var v = window.__OMNIA_VENDOR || {};
    return {
      lib: v.pdf || (base() + 'vendor/pdf.min.js'),
      worker: v.worker || (base() + 'vendor/pdf.worker.min.js')
    };
  }

  function setWorker(lib, workerUrl) {
    lib.GlobalWorkerOptions.workerSrc = workerUrl;
    try {
      fetch(workerUrl).then(function (r) { return r.ok ? r.blob() : null; }).then(function (b) {
        if (b) lib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([b], { type: 'text/javascript' }));
      })['catch'](function () {});
    } catch (e) {}
  }

  function ensureLib() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (libP) return libP;
    libP = new Promise(function (res, rej) {
      var u = urls();
      var s = document.createElement('script');
      s.src = u.lib;
      s.onload = function () {
        if (!window.pdfjsLib) { rej(new Error('lib')); return; }
        setWorker(window.pdfjsLib, u.worker);
        res(window.pdfjsLib);
      };
      s.onerror = function () {
        /* a strict CSP can block blob/script loading: fall back to fetching the source */
        fetch(u.lib).then(function (r) { return r.text(); }).then(function (src) {
          /* eslint-disable no-new-func */
          new Function(src)();
          if (!window.pdfjsLib) throw new Error('lib');
          setWorker(window.pdfjsLib, u.worker);
          res(window.pdfjsLib);
        })['catch'](function () { libP = null; rej(new Error('lib')); });
      };
      document.head.appendChild(s);
    });
    return libP;
  }

  /* ---------- tiny IndexedDB store for the file itself ---------- */
  function idb() {
    return new Promise(function (res, rej) {
      if (!window.indexedDB) { rej(new Error('noidb')); return; }
      var r = indexedDB.open('omnia-files', 1);
      r.onupgradeneeded = function () {
        if (!r.result.objectStoreNames.contains('files')) r.result.createObjectStore('files');
      };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }

  function put(key, val) {
    return idb().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction('files', 'readwrite');
        tx.objectStore('files').put(val, key);
        tx.oncomplete = function () { res(true); };
        tx.onerror = function () { rej(tx.error); };
      });
    });
  }

  function get(key) {
    return idb().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction('files', 'readonly');
        var rq = tx.objectStore('files').get(key);
        rq.onsuccess = function () { res(rq.result || null); };
        rq.onerror = function () { rej(rq.error); };
      });
    });
  }

  function del(key) {
    return idb().then(function (db) {
      return new Promise(function (res) {
        var tx = db.transaction('files', 'readwrite');
        tx.objectStore('files')['delete'](key);
        tx.oncomplete = function () { res(true); };
        tx.onerror = function () { res(false); };
      });
    })['catch'](function () { return false; });
  }

  /* ---------- parsing ---------- */
  function openBytes(bytes, key) {
    if (docRef && docKey === key) return Promise.resolve(docRef);
    return ensureLib().then(function (lib) {
      return lib.getDocument({ data: bytes, isEvalSupported: false }).promise;
    }).then(function (doc) {
      docRef = doc;
      docKey = key || '';
      textCache = {};
      imgCache = {};
      imgOrder = [];
      return doc;
    });
  }

  function linesOf(tc) {
    var items = (tc.items || []).filter(function (i) { return i && i.str !== undefined && i.str !== ''; });
    var rows = [];
    items.forEach(function (it) {
      var y = it.transform ? it.transform[5] : 0;
      var row = null;
      /* سطر واحد ممكن يبقى فيه حروف بفرق بسيط في الارتفاع (تشكيل)، فالتسامح هنا مهم */
      for (var i = 0; i < rows.length; i++) if (Math.abs(rows[i].y - y) <= 2.6) { row = rows[i]; break; }
      if (!row) { row = { y: y, parts: [] }; rows.push(row); }
      row.parts.push({ x: it.transform ? it.transform[4] : 0, s: it.str, w: it.width || 0 });
    });
    rows.sort(function (a, b) { return b.y - a.y; });
    var OM = window.OMAR;
    var useFix = !!(OM && !OM.debugRaw);
    return rows.map(function (r) {
      r.parts.sort(function (a, b) { return a.x - b.x; });
      if (useFix && OM.fixRow) return OM.fixRow(r.parts);
      return r.parts.map(function (p) { return p.s; }).join('').replace(/\s+/g, ' ').trim();
    }).filter(function (l) { return l.length > 0; });
  }

  function readFile(file) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { res(new Uint8Array(fr.result)); };
      fr.onerror = function () { rej(fr.error || new Error('read')); };
      fr.readAsArrayBuffer(file);
    });
  }

  /* ---------- public ---------- */
  function inspect(file) {
    return readFile(file).then(function (bytes) {
      var forPdf = bytes.slice(0); /* pdf.js takes ownership of the buffer it is given */
      return ensureLib().then(function () {
        return openBytes(forPdf, 'new');
      }).then(function (doc) {
        return put('book', bytes.buffer).then(function () {
          return { name: file.name || 'book.pdf', pages: doc.numPages, size: file.size || bytes.length };
        });
      });
    });
  }

  function bytesOf() {
    return get('book').then(function (b) { return b ? new Uint8Array(b) : null; });
  }

  function ensureOpen() {
    if (docRef) return Promise.resolve(docRef);
    return bytesOf().then(function (bytes) {
      if (!bytes) throw new Error('nofile');
      return openBytes(bytes, 'stored');
    });
  }

  function pageTexts(pages) {
    return ensureOpen().then(function (doc) {
      var todo = pages.filter(function (n) { return !textCache[n] && n >= 1 && n <= doc.numPages; });
      var chain = Promise.resolve();
      todo.forEach(function (n) {
        chain = chain.then(function () {
          return doc.getPage(n).then(function (p) { return p.getTextContent(); }).then(function (tc) {
            textCache[n] = linesOf(tc);
          })['catch'](function () { textCache[n] = []; });
        });
      });
      return chain.then(function () {
        return pages.map(function (n) { return { n: n, lines: textCache[n] || [] }; });
      });
    });
  }

  function rawItems(n) {
    return ensureOpen().then(function (doc) {
      return doc.getPage(n).then(function (p) { return p.getTextContent(); });
    }).then(function (tc) {
      return (tc.items || []).map(function (i) {
        return { s: i.str, x: Math.round((i.transform ? i.transform[4] : 0) * 10) / 10, y: Math.round((i.transform ? i.transform[5] : 0) * 10) / 10, w: Math.round((i.width || 0) * 10) / 10 };
      });
    });
  }

  function pageText(n) {
    return pageTexts([n]).then(function (r) { return r[0]; });
  }

  function pageImage(n, width) {
    if (imgCache[n]) return Promise.resolve(imgCache[n]);
    return ensureOpen().then(function (doc) {
      if (n < 1 || n > doc.numPages) throw new Error('nopage');
      return doc.getPage(n);
    }).then(function (page) {
      var w = width || 900;
      var b0 = page.getViewport({ scale: 1 });
      var scale = Math.min(2.2, Math.max(0.6, w / b0.width));
      var vp = page.getViewport({ scale: scale });
      var cv = document.createElement('canvas');
      cv.width = Math.round(vp.width);
      cv.height = Math.round(vp.height);
      var ctx = cv.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, cv.width, cv.height);
      return page.render({ canvasContext: ctx, viewport: vp }).promise.then(function () {
        var url = cv.toDataURL('image/jpeg', 0.82);
        imgCache[n] = url;
        imgOrder.push(n);
        while (imgOrder.length > 6) { delete imgCache[imgOrder.shift()]; }
        return url;
      });
    });
  }

  function forget() {
    docRef = null; docKey = ''; textCache = {}; imgCache = {}; imgOrder = [];
    return del('book');
  }

  return {
    rawItems: rawItems,
    inspect: inspect,
    pageTexts: pageTexts,
    pageText: pageText,
    pageImage: pageImage,
    bytesOf: bytesOf,
    forget: forget,
    ensureLib: ensureLib
  };
})();
/* أمنية — views part 1: shell, home, wizard, plan */
window.OMUI = (function () {
  'use strict';
  var S = window.OMS;
  var OM = S.DATA;
  var nav = { page: 'home', params: {}, sheet: null };

  /* ---------------- icons ---------------- */
  var P = {
    back: '<path d="M9 5l7 7-7 7"/>',
    gear: '<circle cx="12" cy="12" r="3.2"/><path d="M19.2 14.6a1.6 1.6 0 0 0 .32 1.77l.06.06a1.9 1.9 0 1 1-2.7 2.7l-.06-.06a1.6 1.6 0 0 0-1.77-.32 1.6 1.6 0 0 0-.97 1.47v.18a1.9 1.9 0 1 1-3.8 0v-.1a1.6 1.6 0 0 0-1.05-1.47 1.6 1.6 0 0 0-1.77.32l-.06.06a1.9 1.9 0 1 1-2.7-2.7l.06-.06a1.6 1.6 0 0 0 .32-1.77 1.6 1.6 0 0 0-1.47-.97H3.4a1.9 1.9 0 1 1 0-3.8h.1a1.6 1.6 0 0 0 1.47-1.05 1.6 1.6 0 0 0-.32-1.77l-.06-.06a1.9 1.9 0 1 1 2.7-2.7l.06.06a1.6 1.6 0 0 0 1.77.32h.08A1.6 1.6 0 0 0 10.16 3.4v-.1a1.9 1.9 0 1 1 3.8 0v.1a1.6 1.6 0 0 0 .97 1.47 1.6 1.6 0 0 0 1.77-.32l.06-.06a1.9 1.9 0 1 1 2.7 2.7l-.06.06a1.6 1.6 0 0 0-.32 1.77v.08a1.6 1.6 0 0 0 1.47.97h.18a1.9 1.9 0 1 1 0 3.8h-.1a1.6 1.6 0 0 0-1.47.97z"/>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H19v3H6.5A2.5 2.5 0 0 1 4 20.5z"/>',
    layers: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>',
    gauge: '<path d="M12 14l4-4"/><circle cx="12" cy="14" r="8"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="16" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/>',
    spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M18 15.5l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9z"/>',
    flag: '<path d="M6 21V4h12l-2.5 4.5L18 13H6"/>',
    play: '<path d="M8 5.5l10 6.5-10 6.5z"/>',
    pause: '<path d="M9 5v14M15 5v14"/>',
    check: '<path d="M4.5 12.5l5 5 10-11"/>',
    trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>',
    edit: '<path d="M4 20h4l10-10-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 10v3.5l2.5 1.5M9 3h6"/>',
    chart: '<path d="M4 20V9M10 20V4M16 20v-7M22 20H2"/>',
    map: '<circle cx="12" cy="12" r="2.6"/><circle cx="4.5" cy="5.5" r="2"/><circle cx="19.5" cy="5.5" r="2"/><circle cx="4.5" cy="18.5" r="2"/><circle cx="19.5" cy="18.5" r="2"/><path d="M10 10.3L6 7M14 10.3L18 7M10 13.7L6 17M14 13.7L18 17"/>',
    key: '<circle cx="8" cy="12" r="4"/><path d="M12 12h9M17 12v4M20 12v3"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4 4 3 3-2 4 3"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    send: '<path d="M12 20V5M6 11l6-6 6 6"/>',
    bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.5.4.8 1 .8 1.6V17h5.4v-1.5c0-.6.3-1.2.8-1.6A6 6 0 0 0 12 3z"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
    page: '<path d="M7 3.5h7l5 5V20a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1z"/><path d="M14 3.5V9h5"/>',
    alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.2v.1"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v5h-5"/>',
    chev: '<path d="M15 6l-6 6 6 6"/>',
    target2: '<path d="M4 12l6 6L20 6"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/>',
    cards: '<rect x="3.5" y="7.5" width="12" height="12" rx="2.6"/><path d="M8.5 4.5h9a2 2 0 0 1 2 2v9"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    star: '<path d="M12 4l2.4 5 5.6.8-4 3.9 1 5.5-5-2.6-5 2.6 1-5.5-4-3.9 5.6-.8z"/>',
    volume: '<path d="M4 9.5h3.5L12 5.5v13L7.5 14.5H4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2.4"/><path d="M15 9V6.4A2.4 2.4 0 0 0 12.6 4H6.4A2.4 2.4 0 0 0 4 6.4v6.2A2.4 2.4 0 0 0 6.4 15H9"/>',
    crop: '<path d="M6 3v13a2 2 0 0 0 2 2h13"/><path d="M3 6h13a2 2 0 0 1 2 2v13"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5"/><path d="M4.5 20h15"/>',
    collapse: '<path d="M7 14l5-5 5 5"/><path d="M7 19h10"/>',
    expand: '<path d="M7 10l5 5 5-5"/><path d="M7 5h10"/>'
  };
  function ic(name, cls) {
    var d = P[name] || P.spark;
    return '<svg class="' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  }
  function icf(name, cls) {
    var d = P[name] || P.spark;
    return '<svg class="' + (cls || '') + '" viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true">' + d + '</svg>';
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* numbers and ranges must read left to right inside arabic text */
  /* نص الدراسة الإنجليزي بيتعرض ltr، والعربي بيتعرض rtl في نفس المكان */
  function ltr(x) {
    var s = String(x == null ? '' : x);
    if (/[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(s)) {
      return '<span class="om-ltr om-ar" dir="rtl">' + s + '</span>';
    }
    return '<span class="om-ltr">' + s + '</span>';
  }
  function pgs(a, b) { return ltr(S.ar(a) + '–' + S.ar(b)); }
  /* رقمين حوالين كلمة عربي: بنعزلهم بـ bidi isolates عشان الترتيب يفضل صح
     في أي حاوية، بدل ما نعكس نص الجملة نفسها */
  function isoNum(v) { return '\u2066' + String(v) + '\u2069'; }
  function numPair(a, mid, b) {
    return '\u2067' + isoNum(a) + ' ' + mid + ' ' + isoNum(b) + '\u2069';
  }
  function clockA(m) { return ltr(esc(S.fmtClock(m))); }
  function daysWord(n) { return n === 1 ? 'يوم' : (n === 2 ? 'يومين' : S.ar(n) + ' أيام'); }
  function finishLabel(iso) {
    var rel = S.relDay(iso);
    return (rel === 'النهاردة' || rel === 'بكرة' || rel === 'بعد بكرة') ? rel : S.fmtDateShort(iso);
  }

  /* ---------------- shared pieces ---------------- */
  function topbar(title, sub, opts) {
    opts = opts || {};
    var right = opts.noBack ? '' :
      '<button class="om-back" data-a="back" aria-label="رجوع">' + ic('back') + '</button>';
    var left = opts.action || '';
    return '<div class="om-top">' + right +
      '<div class="om-titles"><h1 class="om-h1">' + esc(title) + '</h1>' +
      (sub ? '<p class="om-sub">' + (opts.htmlSub ? sub : esc(sub)) + '</p>' : '') + '</div>' + left + '</div>';
  }

  function progress(pct, label) {
    return '<div class="om-prog"><div class="om-prog-row"><span>' + esc(label) + '</span>' +
      '<span class="om-prog-pct">' + S.ar(Math.round(pct)) + '%</span></div>' +
      '<div class="om-track"><div class="om-fill' + (pct > 0 ? ' om-fill--knob' : '') + '" style="width:' + pct + '%"></div></div></div>';
  }

  function stepHead(n, title, sub, done) {
    var badge = done ? '<div class="om-badge om-badge--done">' + ic('check') + '</div>'
      : '<div class="om-badge">' + S.ar(n) + '</div>';
    return '<div class="om-step">' + badge +
      '<div class="om-step-t"><h2>' + esc(title) + '</h2><p>' + esc(sub) + '</p></div></div>';
  }

  function ring(pct, size, w, color, inner) {
    size = size || 104; w = w || 7;
    var r = (size - w) / 2;
    var c = 2 * Math.PI * r;
    var off = c * (1 - Math.max(0, Math.min(100, pct)) / 100);
    return '<div class="om-ringwrap" style="width:' + size + 'px;height:' + size + 'px">' +
      '<svg width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '">' +
      '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke="rgba(255,255,255,.09)" stroke-width="' + w + '"/>' +
      '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke="' + (color || 'var(--gold)') + '" stroke-width="' + w + '" stroke-linecap="round" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '"/>' +
      '</svg>' + (inner ? '<div class="om-ring-c">' + inner + '</div>' : '') + '</div>';
  }

  function toggleRow(on, act, title, sub) {
    return '<button class="om-row" data-a="' + act + '" style="width:100%;text-align:right">' +
      '<span class="om-row-t"><b>' + esc(title) + '</b><span>' + esc(sub) + '</span></span>' +
      '<span class="om-sw' + (on ? ' om-sw--on' : '') + '"></span></button>';
  }

  /* ---------------- home ---------------- */
  function vHome() {
    var plan = S.state.plan;
    var doc = window.OMT ? window.OMT.doc() : null;
    var st = S.stats();
    var hasKey = S.hasKey();
    var h = '';

    h += '<div class="om-hero">';
    h += '<div class="om-brand"><div class="om-brand-l"><span class="om-mark">' + ic('moon') + '</span><b>أمنية</b></div>' +
      '<button class="om-iconbtn" data-a="go" data-to="settings" aria-label="الإعدادات">' + ic('gear') + '</button></div>';
    h += '<div class="om-greet"><h1>إزيك يا محمد</h1><p>' +
      (plan ? 'خطتك جاهزة، باقي ' + S.ar(S.planStats(plan).total - S.planStats(plan).done) + ' جلسة.'
        : (doc ? 'كتابك مرفوع، نبدأ منين؟' : 'ارفع كتابك ونبدأ.')) +
      '</p></div></div>';

    h += '<div class="om-homebody">';

    /* أول مرة: بطاقة بتوريه إزاي يبدأ، زي ما التطبيق اللي شافه بيعمل */
    if (!S.state.ui.seenIntro) {
      h += '<div class="om-card om-first"><div class="om-first-h">' + ic('spark') + '<b>أول جلسة مذاكرة</b></div>' +
        '<p class="om-hint">حوّل كتابك لجلسة مذاكرة. إنت اللي بتختار كل حاجة، ومفيش حاجة بتتبعت لوحدها.</p>' +
        '<div class="om-pc-btns"><button class="om-btn om-btn--sm" data-a="go" data-to="import">وريني إزاي</button>' +
        '<button class="om-btn om-btn--sm om-btn--ghost" data-a="seen-intro">بعدين</button></div></div>';
    }
    if (S.streak() > 0) {
      h += '<div class="om-streak">' + ic('spark') + '<b>' + S.ar(S.streak()) + '</b><span>يوم ورا بعض</span></div>';
    }

    if (plan) {
      var ps = S.planStats(plan);
      var nx = S.nextSession(plan);
      h += '<div class="om-plan-card">';
      h += '<div class="om-pc-top"><div><div class="om-pc-k">خطتك الحالية</div>' +
        '<h2 class="om-pc-t">' + esc(plan.title) + '</h2>' +
        '<p class="om-pc-m">' + S.ar(plan.covered) + ' صفحة • ' + S.ar(plan.sessions.length) + ' جلسة • تخلص ' + esc(finishLabel(plan.finish)) + '</p></div>' +
        '<span class="om-chip">' + S.ar(ps.pct) + '%</span></div>';
      h += '<div class="om-pc-mid"><div class="om-track"><div class="om-fill" style="width:' + ps.pct + '%"></div></div>' +
        '<span class="om-pc-n">' + ltr(S.ar(ps.done) + ' / ' + S.ar(ps.total)) + '</span></div>';
      if (nx) {
        h += '<div class="om-pc-next"><span class="om-pc-next-i">' + ic('timer') + '</span>' +
          '<div class="om-pc-next-t"><b>' + (nx.review ? 'مراجعة نهائية' : 'جلسة ' + S.ar(nx.i)) + ' • صفحات ' + pgs(nx.from, nx.to) + '</b>' +
          '<span>' + esc(S.relDay(nx.date)) + ' • ' + clockA(nx.start) + ' • ' + S.fmtDur(nx.len) + '</span></div></div>';
        h += '<div class="om-pc-btns"><button class="om-btn om-btn--sm" data-a="start-session" data-v="' + nx.i + '">' + ic('play') + 'ابدأ الجلسة</button>' +
          '<button class="om-btn om-btn--sm om-btn--ghost" data-a="go" data-to="plan">الخطة</button></div>';
      } else {
        h += '<div class="om-pc-next"><span class="om-pc-next-i">' + ic('check') + '</span>' +
          '<div class="om-pc-next-t"><b>خلصت الخطة كلها</b><span>اعمل خطة جديدة أو راجع نقاط الضعف</span></div></div>';
      }
      h += '</div>';
    } else if (!doc) {
      h += '<button class="om-card om-card--btn" style="padding:18px;display:block;text-align:right;width:100%" data-a="go" data-to="import">' +
        '<div class="om-pick-i" style="width:42px;height:42px;margin-bottom:12px">' + ic('plus') + '</div>' +
        '<h2 class="om-pc-t" style="margin:0">ارفع كتابك</h2>' +
        '<p class="om-hint" style="margin-top:4px">PDF من جهازك أو نص جاهز. مفيش أي فصل محفوظ جوه التطبيق: اللي ترفعه إنت هو اللي بيتذاكر.</p>' +
        '<div class="om-pc-btns"><span class="om-btn om-btn--sm">' + ic('plus') + 'ابدأ من هنا</span></div></button>';
    } else {
      h += '<div class="om-card" style="padding:18px">' +
        '<div class="om-pick-i" style="width:42px;height:42px;margin-bottom:12px">' + ic('calendar') + '</div>' +
        '<h2 class="om-pc-t" style="margin:0">لسه مفيش خطة</h2>' +
        '<p class="om-hint" style="margin-top:4px">اختار صفحات كتابك، وحدد وقتك، وأمنية تقسمهم لك جلسات بميعاد.</p>' +
        '<div class="om-pc-btns"><button class="om-btn om-btn--sm" data-a="new-plan">' + ic('spark') + 'اعمل خطة</button></div></div>';
    }

    h += '<button class="om-hubcard" data-a="go" data-to="hub">';
    h += '<span class="om-hubcard-i">' + ic('spark') + '</span>';
    h += '<span class="om-hubcard-t"><b>مساحة العمل</b><span>شرح، ملخص، كويز، فلاش كاردز، خريطة، نقاط الضعف</span></span>';
    h += '<span class="om-pick-c">' + ic('chev') + '</span></button>';
    if (doc && hasKey) {
      h += '<button class="om-linkrow" data-a="go" data-to="explain">' + ic('bulb') + '<span>اسأل عن أي صفحة في كتابك</span>' + ic('chev') + '</button>';
    }

    if (!hasKey) {
      h += '<div class="om-note">' + ic('key') + '<span>المساعد الذكي محتاج مفتاح Gemini مجاني. حطه من الإعدادات وهو بيشتغل على جهازك بس.</span></div>';
    }
    h += '<div class="om-gap-l"></div></div>';
    return h;
  }

  /* ---------------- wizard: nine steps, like the reference ---------------- */
  var STEP_COUNT = 9;
  var STEPS = ['المادة والكتاب', 'الصفحات', 'سرعتك', 'ساعاتك', 'وقتك', 'طول الجلسة', 'الراحة', 'شكل الخطة', 'المراجعة'];

  var STEP_META = [
    { t: 'المادة والكتاب', s: 'اختار المادة والكتاب اللي هتذاكر منه' },
    { t: 'الصفحات', s: 'من صفحة كام لصفحة كام' },
    { t: 'سرعتك', s: 'كام صفحة تقدر تخلصها في الساعة' },
    { t: 'ساعاتك', s: 'كام ساعة مذاكرة في اليوم' },
    { t: 'وقتك', s: 'نافذة الوقت اللي بتذاكر فيها' },
    { t: 'طول الجلسة', s: 'كام دقيقة تركيز في الجلسة' },
    { t: 'الراحة', s: 'أسلوب المذاكرة وطول الراحة' },
    { t: 'شكل الخطة', s: 'خطة يوم ولا أسبوع، وفيها مراجعة نهائية؟' },
    { t: 'المراجعة', s: 'اتأكد من كل حاجة قبل ما نعمل الخطة' }
  ];

  function wizardPct(w) { return Math.round((w.step / STEP_COUNT) * 100); }

  function canNext(w) {
    if (w.step === 1) return !!S.state.doc;
    if (w.step === 2) return S.selectedPages(w).length > 0;
    return true;
  }

  /* one scrolling page: finished steps stay on screen with a gold check */
  function vWizard() {
    var w = S.state.wizard;
    var h = '';
    h += '<div class="om-scroll"><div class="om-inner">';
    h += topbar('خطة مخصصة', 'ظبط خطة مذاكرة على مقاسك', {
      htmlSub: true,
      action: '<span class="om-stepc">خطوة ' + numPair(S.ar(w.step), 'من', S.ar(STEP_COUNT)) + '</span>'
    });
    h += progress(wizardPct(w), 'تقدّم إعداد الخطة');
    h += '<div class="om-wrap" style="padding-top:2px">';

    var s = w.step;
    h += '<section class="om-stepblk" id="om-step-' + s + '">';
    h += '<div class="om-stephead">' + stepHead(s, STEP_META[s - 1].t, STEP_META[s - 1].s, false) + '</div>';
    h += '<div class="om-stepbody">' + stepBody(s, w) + '</div>';
    h += '</section>';

    h += '</div><div class="om-gap-l"></div></div></div>';

    h += '<div class="om-bar">';
    if (w.step > 1) h += '<button class="om-btn om-btn--ghost om-btn--flat" data-a="wiz-back">رجوع</button>';
    if (w.step < STEP_COUNT) {
      h += '<button class="om-btn" data-a="wiz-next"' + (canNext(w) ? '' : ' disabled') + '>التالي' + ic('chev') + '</button>';
    } else {
      h += '<button class="om-btn" data-a="gen-plan">' + ic('spark') + 'اعمل الخطة</button>';
    }
    h += '</div>';
    return h;
  }

  function stepBody(n, w) {
    if (n === 1) return step1(w);
    if (n === 2) return step2(w);
    if (n === 3) return step3(w);
    if (n === 4) return step4(w);
    if (n === 5) return step5(w);
    if (n === 6) return step6(w);
    if (n === 7) return step7(w);
    if (n === 8) return step8(w);
    return step9(w);
  }

  function step1(w) {
    var b = S.bookInfo(w);
    var busy = S.state.ui.busy === 'pdf';
    var h = '';
    h += '<div class="om-card"><div class="om-field"><label>اسم الخطة</label>' +
      '<input type="text" data-bind="title" value="' + esc(w.title) + '" placeholder="مثال: مراجعة الحرارة قبل الامتحان" maxlength="60"></div>' +
      '<div style="margin-top:10px"><button class="om-pick om-pick--on" data-a="pick-book">' +
      '<span class="om-pick-i">' + ic('book') + '</span>' +
      '<span class="om-pick-t">' +
      (b.kind === 'pdf' ? '<em class="om-pick-k">كتابك المرفوع</em>' : '') +
      '<b' + (b.kind === 'pdf' ? ' style="direction:ltr;text-align:right;font-size:12.5px"' : '') + '>' + esc(b.title) + '</b>' +
      '<span>' + (b.kind === 'pdf'
        ? S.ar(b.pages) + ' صفحة • بيتقرأ من جهازك'
        : esc(b.subject) + ' · ' + S.ar(b.pages) + ' صفحة') + '</span></span>' +
      '<span class="om-pick-c">' + ic('chev') + '</span></button></div>' +
      '<div class="om-pc-btns" style="margin-top:10px">' +
      '<label class="om-btn om-btn--sm om-btn--ghost om-filebtn" for="om-bookfile"' + (busy ? ' aria-disabled="true"' : '') + '>' + ic('plus') + (busy ? 'بقرأ الملف…' : 'ارفع كتابك PDF') + '</label>' +
      (b.kind === 'pdf' ? '<button class="om-btn om-btn--sm om-btn--ghost om-btn--flat" data-a="book-clear">شيل الملف</button>' : '') +
      '</div>' +
      (S.state.ui.pdfErr
        ? '<p class="om-hint om-hint--tight" style="color:var(--red)">' + esc(S.state.ui.pdfErr) + '</p>'
        : '<p class="om-hint om-hint--tight">الملف بيتقرأ على جهازك بس — مفيش حاجة بتترفع على أي سيرفر.</p>') +
      '</div>';
    return h;
  }

  function step2(w) {
    var pages = S.selectedPages(w);
    var max = S.pagesMax(w);
    var learnedCount = S.range(1, max).filter(function (p) { return S.isLearned(p); }).length;
    var h = '';
    h += '<div class="om-card">';
    h += '<div class="om-two">' +
      '<div class="om-field om-field--num"><label>من صفحة</label><input type="number" inputmode="numeric" min="1" max="' + max + '" data-bind="from" value="' + w.from + '"></div>' +
      '<div class="om-field om-field--num"><label>لصفحة</label><input type="number" inputmode="numeric" min="1" max="' + max + '" data-bind="to" value="' + w.to + '"></div></div>';
    h += '<p class="om-hint om-hint--tight">الكتاب فيه ' + S.ar(max) + ' صفحة.</p>';
    h += '<div style="margin-top:12px">' + toggleRow(w.unlearned, 'toggle:unlearned', 'الصفحات غير المشروحة بس', 'هيخلّي عندك ' + S.ar(pages.length) + ' صفحة') + '</div>';
    h += '<p class="om-hint om-hint--tight">' + (learnedCount ? 'علّمت ' + S.ar(learnedCount) + ' صفحة إنها مفهومة من قبل.' : 'لسه معلّمتش أي صفحة إنها مفهومة.') + '</p>';
    h += '</div>';
    h += '<div class="om-card"><div class="om-card-t">المختار</div>' +
      '<p class="om-hint">' + S.ar(pages.length) + ' صفحة' + (pages.length ? ' • من صفحة ' + S.ar(pages[0]) + ' لصفحة ' + S.ar(pages[pages.length - 1]) : '') + '</p>' +
      '<p class="om-hint" style="margin-top:6px">' + esc(pages.slice(0, 14).map(function (p) { return S.ar(p); }).join('، ')) + (pages.length > 14 ? ' …' : '') + '</p></div>';
    return h;
  }

  function step3(w) {
    var h = '';
    var paces = [
      { v: 3, t: 'هادي', s: 'خد وقتك' },
      { v: 5, t: 'متوازن', s: 'تركيز ثابت' },
      { v: 8, t: 'سريع', s: 'مراجعة سريعة' }
    ];
    h += '<div class="om-card"><div class="om-card-t">كام صفحة في الساعة؟</div>' +
      '<div class="om-stepr">' +
      '<button class="om-stepr-b" data-a="pace-inc"' + (w.pace >= 12 ? ' disabled' : '') + '>' + ic('plus') + '</button>' +
      '<div class="om-stepr-v"><b>' + S.ar(w.pace) + '</b><span>صفحة في الساعة</span></div>' +
      '<button class="om-stepr-b" data-a="pace-dec"' + (w.pace <= 1 ? ' disabled' : '') + '>' + ic('minus') + '</button>' +
      '</div></div>';

    h += '<div class="om-card"><div class="om-card-t">اختار سرعتك</div><div class="om-opts">';
    paces.forEach(function (p2) {
      h += '<button class="om-opt' + (w.pace === p2.v ? ' om-opt--on' : '') + '" data-a="set-pace" data-v="' + p2.v + '">' +
        (p2.v === 5 ? '<span class="om-opt-tag">مقترح</span>' : '') +
        '<b>' + p2.t + '</b><span>' + p2.s + '</span><i>' + S.ar(p2.v) + ' في الساعة</i></button>';
    });
    h += '</div><p class="om-hint om-hint--tight">السرعة بتحدد عدد الصفحات في الجلسة، مش عدد الجلسات.</p></div>';
    return h;
  }

  function step4(w) {
    var h = '';
    h += '<div class="om-card"><div class="om-card-t">أقصى ساعات المذاكرة في اليوم</div>' +
      '<div class="om-stepr">' +
      '<button class="om-stepr-b" data-a="hours-inc"' + (w.hours >= 8 ? ' disabled' : '') + '>' + ic('plus') + '</button>' +
      '<div class="om-stepr-v"><b>' + S.ar(w.hours) + '</b><span>ساعة في اليوم</span></div>' +
      '<button class="om-stepr-b" data-a="hours-dec"' + (w.hours <= 1 ? ' disabled' : '') + '>' + ic('minus') + '</button>' +
      '</div>' +
      '<p class="om-hint om-hint--tight">على ' + S.ar(w.pace) + ' صفحة في الساعة، ده معناه حوالي ' + S.ar(Math.round(w.pace * w.hours)) + ' صفحة في اليوم.</p></div>';
    return h;
  }

  function step5(w) {
    var h = '';
    h += '<div class="om-card"><div class="om-card-t">نافذة وقت المذاكرة</div>' +
      '<div class="om-two">' +
      '<div class="om-field"><label>من</label><input type="time" data-bind="start" value="' + esc(w.start) + '"></div>' +
      '<div class="om-field"><label>لـ</label><input type="time" data-bind="end" value="' + esc(w.end || '21:00') + '"></div></div>' +
      '<p class="om-hint om-hint--tight">' + winHint(w) + '</p></div>';
    return h;
  }

  function step6(w) {
    var h = '';
    var lens = [25, 45, 60, 90];
    h += '<div class="om-card"><div class="om-card-t">طول الجلسة</div><div class="om-opts">';
    lens.forEach(function (l) {
      h += '<button class="om-opt' + (w.len === l ? ' om-opt--on' : '') + '" data-a="set-len" data-v="' + l + '">' +
        '<b>' + S.ar(l) + '</b><span>دقيقة تركيز</span></button>';
    });
    h += '</div><p class="om-hint om-hint--tight">ده وقت التركيز بس، والراحة بتتحسب لوحدها في الخطوة اللي بعدها.</p></div>';
    return h;
  }

  function step7(w) {
    var h = '';
    h += '<div class="om-card"><div class="om-card-t">أسلوب المذاكرة</div>' +
      '<div class="om-seg">' +
      '<button class="om-seg-b' + (w.style === 'continuous' ? ' om-seg-b--on' : '') + '" data-a="set-style" data-v="continuous">متواصل</button>' +
      '<button class="om-seg-b' + (w.style === 'breaks' ? ' om-seg-b--on' : '') + '" data-a="set-style" data-v="breaks">بفواصل</button>' +
      '</div><p class="om-hint om-hint--tight">' + (w.style === 'breaks' ? 'بعد كل جلسة راحة قصيرة، والراحة داخلة في حساب وقتك.' : 'جلسات ورا بعض من غير راحة.') + '</p></div>';

    h += '<div class="om-card" style="' + (w.style === 'continuous' ? 'opacity:.45' : '') + '">' +
      '<div class="om-card-t">طول الراحة</div><div class="om-opts">';
    [5, 10, 15].forEach(function (b2) {
      h += '<button class="om-opt' + (w.brk === b2 ? ' om-opt--on' : '') + '" data-a="set-brk" data-v="' + b2 + '"' +
        (w.style === 'continuous' ? ' disabled' : '') + '><b>' + S.ar(b2) + '</b><span>دقيقة راحة</span></button>';
    });
    h += '</div></div>';
    return h;
  }

  function step8(w) {
    var h = '';
    h += '<div class="om-card"><div class="om-card-t">شكل الخطة</div>' +
      '<div class="om-seg">' +
      '<button class="om-seg-b' + (w.format === 'day' ? ' om-seg-b--on' : '') + '" data-a="set-format" data-v="day">خطة يوم</button>' +
      '<button class="om-seg-b' + (w.format === 'week' ? ' om-seg-b--on' : '') + '" data-a="set-format" data-v="week">خطة أسبوع</button>' +
      '</div>' +
      '<div style="margin-top:14px;padding-top:12px;border-top:1px solid rgba(255,255,255,.06)">' +
      toggleRow(w.finalReview, 'toggle:finalReview', 'ضيف مراجعة نهائية', 'بترجّع الصفحات اللي خلصتها للمراجعة') +
      '</div></div>';
    return h;
  }

  function step9(w) {
    var plan = S.buildPlan(w);
    var h = '';
    h += '<div class="om-sum">' +
      '<div class="om-sum-h">' + ic('spark') + 'جاهز للمعاينة</div>' +
      '<div class="om-sum-g">' +
      '<div><div class="om-sum-v">' + S.ar(plan ? plan.covered : 0) + '</div><div class="om-sum-l">صفحة مغطّاة</div></div>' +
      '<div><div class="om-sum-v">' + S.ar(plan ? plan.sessions.length : 0) + '</div><div class="om-sum-l">عدد الجلسات</div></div>' +
      '</div>' +
      '<div class="om-sum-f">' + ic('flag') + 'تخلص ' + esc(plan ? finishLabel(plan.finish) : '—') + '</div>' +
      '<div class="om-sum-f" style="border:0;padding-top:6px;margin-top:4px;color:rgba(255,255,255,.55);font-weight:500">' +
      ic('clock') + esc(plan ? S.fmtDur(plan.sessions.reduce(function (a2, s2) { return a2 + s2.len + s2.gap; }, 0)) + ' إجمالي' : '') + '</div>' +
      '</div>';
    return h;
  }

  function winMin(w) {
    var a = S.parseHM(w.start), b = S.parseHM(w.end || w.start);
    var m = b > a ? b - a : (1440 - a + b);
    return m > 0 ? m : 60;
  }

  function winHint(w) {
    var gap = w.style === 'breaks' ? w.brk : 0;
    var block = w.len + gap;
    var fit = Math.max(1, Math.floor((winMin(w) + gap) / block));
    var cap = Math.max(1, Math.floor((w.hours * 60 + gap) / block));
    return 'نافذتك ' + hoursWord(winMin(w)) + ' في اليوم = ' + sessWord(Math.min(fit, cap)) + ' كل يوم.';
  }

  function hoursWord(min) {
    var h = Math.round((min / 60) * 10) / 10;
    if (h === 1) return 'ساعة';
    if (h === 2) return 'ساعتين';
    return S.ar(h) + ' ساعات';
  }

  function sessWord(n) {
    if (n === 1) return 'جلسة واحدة';
    if (n === 2) return 'جلستين';
    if (n <= 10) return S.ar(n) + ' جلسات';
    return S.ar(n) + ' جلسة';
  }

  /* ---------------- plan ---------------- */
  function tasksBlock() {
    var tasks = S.listTasks();
    if (!tasks.length) return '';
    var h = '<div class="om-sec-l">مهامك</div>';
    tasks.forEach(function (t) {
      h += '<div class="om-run">' +
        '<button class="om-run-m' + (t.done ? ' om-run-m--done' : '') + '" data-a="task-done" data-v="' + esc(t.id) + '">' +
        '<b>' + esc(t.title) + '</b><span>' + (t.page ? 'صفحة ' + S.ar(t.page) + ' · ' : '') + (t.done ? 'خلصتها' : 'اضغط لما تخلصها') + '</span></button>' +
        '<button class="om-run-d" data-a="task-del" data-v="' + esc(t.id) + '" aria-label="امسح المهمة">' + ic('trash') + '</button>' +
        '</div>';
    });
    return h;
  }

  function vPlan() {
    var plan = S.state.plan;
    if (!plan) {
      return '<div class="om-scroll"><div class="om-inner">' + topbar('الخطة', 'مفيش خطة لسه') +
        '<div class="om-wrap"><div class="om-empty"><div class="om-empty-i">' + ic('calendar') + '</div>' +
        '<b>اعمل خطة الأول</b><span>هتظهر هنا جلساتك بميعادها.</span></div>' +
        '<div class="om-gap"></div><button class="om-btn" data-a="new-plan">اعمل خطة</button>' +
        tasksBlock() + '</div></div></div>';
    }
    var ps = S.planStats(plan);
    var groups = S.dayGroups(plan);
    var nx = S.nextSession(plan);
    var h = '';

    h += '<div class="om-phead">';
    h += '<div class="om-top" style="padding:0"><button class="om-back" data-a="back" aria-label="رجوع">' + ic('back') + '</button>' +
      '<div class="om-titles"><h1 class="om-h1">' + esc(plan.title) + '</h1>' +
      '<p class="om-sub">' + S.ar(plan.covered) + ' صفحة • خلصت ' + ltr(S.ar(ps.done) + ' / ' + S.ar(ps.total)) + ' جلسة</p></div></div>';
    h += '<div class="om-phead-bar"></div></div>';

    h += '<div class="om-scroll" style="flex:1 1 auto"><div class="om-inner">';
    h += '<div class="om-sec-l">' + (plan.format === 'day' ? 'خطة النهاردة' : 'الأسبوع ده') + '</div>';

    groups.forEach(function (g, gi) {
      h += '<div class="om-day">';
      h += '<div class="om-day-h"><b>اليوم ' + (S.DAY_ORD[gi] || S.ar(gi + 1)) + '</b>' +
        '<span class="om-chip' + (gi === 0 ? '' : ' om-chip--muted') + '">' + esc(S.relDay(g.date)) + '</span></div>';
      g.sessions.forEach(function (s) {
        h += '<button class="om-sess' + (s.done ? ' om-sess--done' : '') + (nx && nx.i === s.i ? ' om-sess--next' : '') + '" data-a="start-session" data-v="' + s.i + '">';
        h += '<span class="om-sess-time"><b>' + ltr(esc(S.fmtClockLatn(s.start))) + '</b><span>' + S.ar(s.len) + ' min</span></span>';
        h += '<span class="om-sess-mid"><b>' + (s.review ? 'مراجعة نهائية' : 'جلسة ' + S.ar(s.i) + ': من ' + S.ar(s.from) + '–' + S.ar(s.to)) + '</b>' +
          '<span>' + (s.review ? 'كل الصفحات' : 'Pages ' + ltr(S.ar(s.from) + '–' + S.ar(s.to))) + '</span></span>';
        h += '<span class="om-sess-go' + (s.done ? ' om-sess-go--done' : '') + '">' + (s.done ? ic('check') : icf('play')) + '</span>';
        h += '</button>';
        if (s.gap > 0 && s !== g.sessions[g.sessions.length - 1]) {
          h += '<div class="om-brkrow"><span class="om-brk">' + ic('timer') + 'Break Timer: ' + S.ar(s.gap) + ' min • ' +
            ltr(esc(S.fmtClockLatn(s.brkFrom) + ' – ' + S.fmtClockLatn(s.brkTo))) + '</span></div>';
        }
      });
      h += '</div>';
    });

    h += tasksBlock();
    h += '<div class="om-gap"></div></div></div>';
    h += '<div class="om-bar">' +
      '<button class="om-btn om-btn--danger" data-a="plan-delete">' + ic('trash') + 'مسح الخطة</button>' +
      '<button class="om-btn om-btn--ghost" data-a="plan-edit">' + ic('edit') + 'تعديل</button></div>';
    return h;
  }

  /* الهوم الجديد (المبني على الكابشر) لو ملفه اتحمّل، وإلا القديم */
  var _homeFn = null;
  function homeView() {
    if (!_homeFn) {
      _homeFn = window.OMHOME ? window.OMHOME(S, window.OMT, { esc: esc, ltr: ltr, ic: ic, pgs: pgs }) : vHome;
    }
    return _homeFn();
  }

  return {
    nav: nav,
    home: homeView, wizard: vWizard, plan: vPlan,
    topbar: topbar, progress: progress, stepHead: stepHead, ring: ring,
    toggleRow: toggleRow, ic: ic, icf: icf, esc: esc, STEPS: STEPS,
    ltr: ltr, pgs: pgs, clockA: clockA, daysWord: daysWord, finishLabel: finishLabel,
    isoNum: isoNum, numPair: numPair
  };
})();
/* أمنية — home, rebuilt to the gpa-4 capture (structure and copy) */
window.OMHOME = function (S, T, helpers) {
  var esc = helpers.esc, ltr = helpers.ltr, ic = helpers.ic, pgs = helpers.pgs;

  function lastRunLabel() {
    var runs = (S.listRuns && S.listRuns()) || [];
    if (!runs.length) return '';
    var r = runs[0];
    var map = { quiz: 'Quiz', exam: 'Exam', flash: 'Flashcards', summary: 'Summary', explain: 'Explanation' };
    return map[r.kind] || r.kind || '';
  }

  return function vHome() {
    var plan = S.state.plan;
    var doc = window.OMT ? window.OMT.doc() : null;
    var st = S.stats();
    var hasKey = S.hasKey();
    var pageCount = window.OMT ? window.OMT.pageCount() : 0;
    var studied = {};
    Object.keys(S.state.marks || {}).forEach(function (k) { studied[k] = 1; });
    Object.keys(S.state.learned || {}).forEach(function (k) { studied[k] = 1; });
    var nStudied = Object.keys(studied).length;
    var pctStudied = pageCount ? Math.round((nStudied / pageCount) * 100) : 0;
    var tasks = (S.listTasks && S.listTasks()) || [];
    var openTasks = tasks.filter(function (t) { return !t.done; }).length;
    var h = '';

    h += '<div class="om-hero">';
    h += '<div class="om-brand"><div class="om-brand-l"><span class="om-mark">' + ic('moon') + '</span><b>أمنية</b></div>' +
      '<div class="om-brand-r">' +
      '<button class="om-iconbtn" data-a="go" data-to="settings" aria-label="الإعدادات">' + ic('gear') + '</button></div></div>';
    h += '<div class="om-greet"><h1>أهلًا محمد</h1><p>افتح المادة أو الكتاب الذي تريد البدء منه.</p></div></div>';

    h += '<div class="om-homebody">';

    /* بطاقة أول جلسة، بنص الكابشر */
    if (!S.state.ui.seenIntro) {
      h += '<div class="om-first2">' +
        '<div class="om-first2-h">' + ic('spark') + '<b>أول جلسة مذاكرة ليك</b></div>' +
        '<p>خلّينا نحوّل أول كتاب لجلسة مذاكرة. إنت اللي بتختار كل خطوة، ومفيش طلب بيتبعت تلقائيًا.</p>' +
        '<button class="om-btn om-btn--block" data-a="go" data-to="import">ورّيني أبدأ إزاي</button>' +
        '<button class="om-btn om-btn--block om-btn--ghost" data-a="seen-intro">مش دلوقتي</button>' +
        '</div>';
    }

    /* الأرقام */
    var lastRun = lastRunLabel();
    h += '<div class="om-stats">';
    h += '<button class="om-stat" data-a="go" data-to="hub">' +
      '<span class="om-stat-i">' + ic('layers') + '</span>' +
      '<b>اعمل مهمة من آخر شرح</b>' +
      '<span class="om-stat-v">' + (lastRun ? ltr(lastRun) : 'لسه مفيش') + '</span></button>';
    h += '<button class="om-stat" data-a="go" data-to="progress">' +
      '<span class="om-stat-i">' + ic('spark') + '</span>' +
      '<b>الاستمرارية</b>' +
      '<span class="om-stat-v">' + S.ar(S.streak()) + ' <i>يوم</i></span></button>';
    h += '<button class="om-stat" data-a="go" data-to="progress">' +
      '<span class="om-stat-i">' + ic('chart') + '</span>' +
      '<b>التقدم</b>' +
      '<span class="om-stat-v">' + ltr(S.ar(pctStudied) + '%') + '</span></button>';
    h += '<button class="om-stat" data-a="go" data-to="hub">' +
      '<span class="om-stat-i">' + ic('book') + '</span>' +
      '<b>موادي</b>' +
      '<span class="om-stat-v">' + S.ar(doc ? 1 : 0) + '</span></button>';
    h += '</div>';

    /* استكمال المذاكرة */
    if (doc) {
      h += '<button class="om-cont" data-a="go" data-to="hub">' +
        '<span class="om-cont-k">استكمال المذاكرة</span>' +
        '<span class="om-cont-n">' + ltr(esc(doc.name)) + '</span>' +
        '<span class="om-cont-s">' + (pageCount === 2 ? 'صفحتان' : ltr(S.ar(pageCount) + ' صفحة')) + ' · تقدم المادة</span>' +
        '<span class="om-cont-b"><i style="width:' + pctStudied + '%"></i></span>' +
        '<span class="om-cont-p">' + ltr(S.ar(pctStudied) + '%') + '</span>' +
        '</button>';
    }

    /* موادي */
    h += '<div class="om-sec"><b>موادي</b>' +
      '<button class="om-sec-a" data-a="go" data-to="subjects">' + (doc ? 'عرض كل المواد' : 'أضف مادة') + '</button></div>';
    if (!doc) {
      h += '<button class="om-subj om-subj--empty" data-a="go" data-to="import">' +
        '<span class="om-subj-i">' + ic('plus') + '</span>' +
        '<span class="om-subj-t"><b>لسه مفيش مادة</b><span>أضف موادك الدراسية وارفع أول PDF عشان أمنية يبدأ يشرح ويلخص ويختبرك.</span></span>' +
        '<span class="om-pick-c">' + ic('chev') + '</span></button>';
    } else {
      h += '<button class="om-subj" data-a="go" data-to="subject">' +
        '<span class="om-subj-i">' + ic('book') + '</span>' +
        '<span class="om-subj-t"><b>' + ltr(esc(doc.name)) + '</b>' +
        '<span>' + (pageCount === 2 ? 'صفحتان' : ltr(S.ar(pageCount) + ' صفحة')) + ' · تم تجهيز الكتاب للشات</span></span>' +
        '<span class="om-subj-p">' + ltr(S.ar(pctStudied) + '%') + '</span></button>';
      h += '<div class="om-subj-bar"><i style="width:' + pctStudied + '%"></i></div>';
      h += '<div class="om-subj-lbl">تقدم المادة</div>';
    }

    /* خطة الدراسة */
    h += '<div class="om-sec"><b>خطة الدراسة</b>' +
      '<button class="om-sec-a" data-a="go" data-to="plan">فتح الخطة</button></div>';
    h += '<button class="om-plan2" data-a="go" data-to="plan">' +
      '<span class="om-plan2-i">' + ic('calendar') + '</span>' +
      '<span class="om-plan2-t"><b>' + (openTasks ? ltr(S.ar(openTasks) + ' مهام اليوم') : 'لا مهام اليوم') + '</b>' +
      '<span>' + (plan ? esc(plan.title) : 'أضف موادك الدراسية وارفع أول PDF عشان أمنية يبدأ يشرح ويلخص ويختبرك.') + '</span></span>' +
      '<span class="om-pick-c">' + ic('chev') + '</span></button>';

    /* أدوات المذاكرة: مش كروت في مساحة الذكاء في المرجع، فمكانها هنا */
    h += '<div class="om-sec"><b>أدوات المذاكرة</b></div>';
    if (st.weakPages && st.weakPages.length) {
      h += '<button class="om-wk" data-a="go" data-to="weak">' +
        '<span class="om-wk-n">' + ltr(S.ar(st.weakPages.length) + ' نشطة') + '</span>' +
        '<span class="om-wk-t">نقاط الضعف · صفحة ' + S.ar(st.weakPages[0]) + '</span></button>';
    }
    h += '<button class="om-linkrow" data-a="go" data-to="weak">' + ic('chart') + '<span>نقاط الضعف</span>' + ic('chev') + '</button>';
    h += '<button class="om-linkrow" data-a="go" data-to="progress">' + ic('gauge') + '<span>التقدم</span>' + ic('chev') + '</button>';
    h += '<button class="om-linkrow" data-a="go" data-to="srs">' + ic('cards') + '<span>كروت النهاردة</span>' + ic('chev') + '</button>';
    h += '<button class="om-linkrow" data-a="go" data-to="exam">' + ic('timer') + '<span>امتحان تجريبي</span>' + ic('chev') + '</button>';
    h += '<button class="om-linkrow" data-a="go" data-to="search">' + ic('search') + '<span>بحث في الكتاب</span>' + ic('chev') + '</button>';

    if (!hasKey) {
      h += '<div class="om-note">' + ic('key') + '<span>المساعد الذكي محتاج مفتاح Gemini مجاني. حطه من الإعدادات وهو بيشتغل على جهازك بس.</span></div>';
    }
    h += '<div class="om-gap-l"></div></div>';
    return h;
  };
};
/* أمنية — شرح من سبعة أقسام، بنفس شكل المرجع:
   بادجات مرقّمة (01، 02…)، كل قسم بيتطوى، المصطلح الإنجليزي بين قوسين معزول،
   والمعادلات بتترسم من LaTeX بسيط لكن النص الأصلي بيفضل موجود (مش بيتشال زي المرجع). */
window.OMEXP = (function () {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  /* المصطلح الإنجليزي بين قوسين: بنعزله باتجاه LTR جوه النص العربي */
  function isolateEn(s) {
    return s.replace(/\(([A-Za-z][^()]{0,60})\)/g, function (m, inner) {
      return '\u2066(' + inner + ')\u2069';
    });
  }

  var GREEK = {
    '\\Delta': 'Δ', '\\delta': 'δ', '\\alpha': 'α', '\\beta': 'β', '\\gamma': 'γ',
    '\\mu': 'μ', '\\pi': 'π', '\\sigma': 'σ', '\\theta': 'θ', '\\lambda': 'λ',
    '\\rho': 'ρ', '\\omega': 'ω', '\\Sigma': 'Σ', '\\int': '∫', '\\partial': '∂',
    '\\times': '×', '\\cdot': '·', '\\pm': '±', '\\approx': '≈', '\\neq': '≠',
    '\\leq': '≤', '\\geq': '≥', '\\rightarrow': '→', '\\infty': '∞', '\\sum': 'Σ'
  };

  /* LaTeX بسيط → HTML. النص الأصلي بيتحفظ في data-tex عشان النسخ ما يضيّعش المعادلة */
  function mathHtml(tex) {
    var s = String(tex);
    s = s.replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, function (m, a, b) {
      return '<span class="om-frac"><span>' + inline(a) + '</span><span>' + inline(b) + '</span></span>';
    });
    return '<span class="om-math" dir="ltr" data-tex="' + esc(tex) + '">' + inline(s) + '</span>';
  }

  function inline(s) {
    var out = esc(s);
    Object.keys(GREEK).forEach(function (k) {
      out = out.split(k).join(GREEK[k]);
    });
    out = out.replace(/_\{([^{}]*)\}/g, '<sub>$1</sub>');
    out = out.replace(/\^\{([^{}]*)\}/g, '<sup>$1</sup>');
    out = out.replace(/_([A-Za-z0-9])/g, '<sub>$1</sub>');
    out = out.replace(/\^([A-Za-z0-9])/g, '<sup>$1</sup>');
    return out;
  }

  /* نص عادي فيه معادلات: $...$ أو C_{P} عارية */
  function rich(s) {
    var t = isolateEn(String(s).replace(/[\u200b\u200c\u200d\u200e\u200f\u061c\ufeff\u0000]/g, '').replace(/[\ue000-\uf8ff]/g, ''));
    t = esc(t);
    /* $...$ */
    t = t.replace(/\$([^$]{1,80})\$/g, function (m, tex) {
      return mathHtml(tex.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
    });
    /* رموز عارية زي C_{P} و dU/dT */
    t = t.replace(/\b([A-Za-zΔδ][A-Za-z]?)_\{([^{}]{1,12})\}/g, function (m, a, b) {
      return '<span class="om-math" dir="ltr" data-tex="' + esc(a + '_{' + b + '}') + '">' + inline(a + '_{' + b + '}') + '</span>';
    });
    t = t.replace(/\u2066/g, '<span class="om-en">\u2066').replace(/\u2069/g, '\u2069</span>');
    return t;
  }

  /* ---------------- تحليل الإجابة ---------------- */
  function parse(text) {
    var lines = String(text || '').replace(/\r/g, '').split('\n');
    var secs = [];
    var cur = null;
    var i = 0;
    function push() {
      if (cur) secs.push(cur);
      cur = null;
    }
    for (; i < lines.length; i++) {
      var raw = lines[i];
      var line = raw.trim();
      if (!line) continue;
      var badge = /^(\d{2})$/.exec(line);
      if (badge) {
        var title = '';
        var j = i + 1;
        while (j < lines.length && !lines[j].trim()) j++;
        if (j < lines.length) { title = lines[j].trim(); i = j; }
        push();
        cur = { n: badge[1], title: title, body: [] };
        continue;
      }
      var h = /^#{2,3}\s+(.*)$/.exec(line);
      if (h) {
        push();
        cur = { n: '', title: h[1].trim(), body: [] };
        continue;
      }
      if (!cur) { cur = { n: '', title: '', body: [] }; }
      cur.body.push(line);
    }
    push();
    return secs;
  }

  function bodyHtml(lines) {
    var out = '';
    var para = [];
    var bullets = [];
    function flushPara() {
      if (para.length) { out += '<p>' + rich(para.join(' ')) + '</p>'; para = []; }
    }
    function flushList() {
      if (bullets.length) {
        out += '<ul class="om-exp-ul">' + bullets.map(function (b) { return b === '\u0000' ? '' : '<li>' + rich(b) + '</li>'; }).join('') + '</ul>';
        bullets = [];
      }
    }
    lines.forEach(function (l) {
      if (l === '•' || l === '-' || l === '*') {
        flushPara();
        bullets.push('\u0000');  /* العنصر اللي بعده */
        return;
      }
      if (/^[•\-*]\s+/.test(l)) {
        flushPara();
        bullets.push(l.replace(/^[•\-*]\s+/, ''));
        return;
      }
      var sub = /^(\d+)\.\s+(.*)$/.exec(l);
      if (sub && l.length < 140) {
        flushPara(); flushList();
        out += '<h4 class="om-exp-h4">' + rich(l) + '</h4>';
        return;
      }
      if (bullets.length && bullets[bullets.length - 1] === '\u0000') { bullets[bullets.length - 1] = l; return; }
      flushList();
      para.push(l);
    });
    flushPara(); flushList();
    return out;
  }

  /* ---------------- الرسم ---------------- */
  function sectionHtml(sec, idx) {
    var n = sec.n || ('0' + (idx + 1));
    var body = bodyHtml(sec.body);
    return '<section class="om-exp-sec" data-sec="' + idx + '">' +
      '<button class="om-exp-h" data-a="exp-toggle" data-v="' + idx + '" aria-expanded="true">' +
      '<span class="om-exp-badge">' + n + '</span>' +
      '<span class="om-exp-t">' + rich(sec.title) + '</span>' +
      '<span class="om-exp-m">−</span>' +
      '</button>' +
      '<div class="om-exp-b">' + body + '</div>' +
      '</section>';
  }

  function render(text, opts) {
    opts = opts || {};
    var secs = parse(text);
    if (!secs.length) return '';
    var keys = null;
    var main = secs.filter(function (s) {
      if (/العناصر الرئيسية|نقاط أساسية/.test(s.title)) { keys = s; return false; }
      return true;
    });
    var h = '';
    h += '<div class="om-exp">';
    h += '<div class="om-exp-tabs" role="tablist">' +
      '<button class="om-exp-tab om-exp-tab--on" role="tab" data-a="exp-tab" data-v="full">تفصيلي</button>' +
      '<button class="om-exp-tab" role="tab" data-a="exp-tab" data-v="cards">بطاقات</button>' +
      '<button class="om-exp-tab" role="tab" data-a="exp-tab" data-v="steps">خطوات</button>' +
      '</div>';
    h += '<div class="om-exp-help">اقرأ الشرح كاملًا. اضغط على أي عنوان لطيّ الجزء أو فتحه.</div>';
    h += '<div class="om-exp-bar">' +
      '<button class="om-exp-btn" data-a="exp-fold">اطوِ كل الأجزاء</button>' +
      '<button class="om-exp-btn" data-a="exp-copy">نسخ</button>' +
      '</div>';
    h += '<div class="om-exp-view" data-view="full">';
    h += '<div class="om-exp-body" id="om-exp-body">' + main.map(sectionHtml).join('') + '</div>';
    if (keys) {
      h += '<div class="om-exp-tools">' +
        '<button class="om-exp-tools-h" data-a="exp-tools" aria-expanded="false">' +
        '<span>أدوات المراجعة والتدريب</span><span class="om-exp-m">+</span></button>' +
        '<div class="om-exp-tools-b" hidden>' +
        '<div class="om-exp-tools-t">نقاط أساسية للحفظ</div>' + bodyHtml(keys.body) +
        '</div></div>';
    }
    h += '</div>';
    h += '<div class="om-exp-view" data-view="cards" hidden>' + cardsHtml(main) + '</div>';
    h += '<div class="om-exp-view" data-view="steps" hidden>' + stepsHtml(main) + '</div>';
    h += '</div>';
    return h;
  }

  /* الأسطر الفاضية في نص المرجع فيها محارف مخفية (مسافة صفرية)، فـ trim لوحدها مش كفاية */
  function isBlankLine(l) {
    var s = String(l || '').replace(/[\u200b-\u200f\ufeff\u00a0\ue000-\uf8ff]/g, '').trim();
    return !s || s === '\u2022' || s === '-';
  }

  function firstPara(sec) {
    for (var i = 0; i < sec.body.length; i++) {
      var l = sec.body[i];
      if (isBlankLine(l)) continue;
      if (/^[\u2022\-*]\s+/.test(l) || /^\d+\.\s+/.test(l)) continue;
      return String(l).replace(/[\u200b-\u200f\ufeff\ue000-\uf8ff]/g, '').trim();
    }
    for (var j = 0; j < sec.body.length; j++) {
      var raw = String(sec.body[j] || '').replace(/^[\u2022\-*]\s*/, '').replace(/^\d+\.\s*/, '').replace(/[\u200b-\u200f\ufeff\ue000-\uf8ff]/g, '').trim();
      if (raw) return raw;
    }
    return '';
  }

  /* "2. القانون الأول" → "القانون الأول" عشان الترقيم مايتكررش في البطاقات والخطوات */
  function bareTitle(t) {
    return String(t || '').replace(/^\s*\d+\s*[.)\-]\s*/, '');
  }

  function cardsHtml(secs) {
    return '<div class="om-exp-cards">' + secs.map(function (s, i) {
      return '<div class="om-exp-card">' +
        '<div class="om-exp-card-n">' + (s.n || ('0' + (i + 1))) + '</div>' +
        '<div class="om-exp-card-t">' + rich(bareTitle(s.title)) + '</div>' +
        '<div class="om-exp-card-b">' + rich(firstPara(s)) + '</div>' +
        '</div>';
    }).join('') + '</div>';
  }

  function stepsHtml(secs) {
    return '<ol class="om-exp-steps">' + secs.map(function (s) {
      return '<li><b>' + rich(bareTitle(s.title)) + '</b>' +
        (firstPara(s) ? '<span>' + rich(firstPara(s)) + '</span>' : '') + '</li>';
    }).join('') + '</ol>';
  }

  return { render: render, parse: parse, rich: rich, mathHtml: mathHtml };
})();
/* أمنية — برومبت الموديولات المولّدة، مبني على هيكل المرجع:
   الشرح عربي دايمًا بسبعة أقسام مرقّمة، والمصطلح الإنجليزي بين قوسين على سطر العنوان.
   باقي الموديولات بلغة الكتاب. */
window.OMEXP_PROMPT = (function () {
  'use strict';

  var EXPLANATION = [
    'اشرح صفحات الكتاب دي شرح تفصيلي بالعربي المبسّط، بترتيب ثابت من سبعة أقسام مرقّمة،',
    'وبنفس الترقيم ده بالظبط في أول سطر كل قسم (01 إلى 07):',
    '',
    '01 الجزء 1',
    'سطر افتتاحي قصير: سلّم على الطالب بالاسم لو الاسم معروف، وقول إنك هتشرح محتوى الصفحات خطوة بخطوة.',
    '',
    '02 الفكرة العامة',
    'فقرة واحدة قصيرة تلخّص الصفحات.',
    '',
    '03 الشرح التفصيلي',
    'جسم الشرح مقسّم لعناوين فرعية مرقّمة بالشكل ده بالظبط:',
    '1. العنوان بالعربي (English term)',
    'وتحت كل عنوان فقرات قصيرة، ولو فيه تعريفات أو اصطلاحات إشارات اعرضها كنقط في ليستة.',
    'بعد كده كل عنوان فرعي من عناوين القسم 03 ياخد قسم لوحده مرقّم 04 و05 و06 بنفس عنوانه، وتحت كل واحد التفاصيل بتاعته.',
    '',
    '07 العناصر الرئيسية',
    'ليستة نقط، كل نقطة جملة كاملة بتنتهي بنقطة، بتلخّص أهم حاجة في الصفحات. ممنوع كلمات مفتاحية سايبة.',
    '',
    'قواعد لازم تلتزم بيها:',
    '- المصطلح الإنجليزي بين قوسين على سطر العنوان نفسه، مثال: 3. السعة الحرارية (Heat capacity)',
    '- أي معادلة تكتبها LaTeX بين علامتي دولار، مثال: C_{P} = (dH/dT)_{P} أو ΔU = q + w',
    '- ممنوع علامات ماركداون زي ** أو ### في النص النهائي',
    '- متألفش حاجة مش موجودة في الصفحات. لو حاجة مش في الكتاب قول إنها مش موجودة',
    '- ممنوع أي كلام عن نفسك كموديل أو أي اعتذار',
    '- اللغة عربي، والأرقام لاتينية'
  ].join('\n');

  var BASE_EN = [
    'Answer in English, the language of the book. Do not translate technical terms.',
    'Plain text with short paragraphs. No markdown asterisks, no code fences.',
    'Only use what is in these pages. If something is not in the book, say so.',
    'Write formulas as LaTeX between dollar signs, for example C_{P} = (dH/dT)_{P}.'
  ];

  var EXTRA = {
    summary: ['Summarise the pages as a structured summary: a short overview, then one heading per idea with two to four sentences under each, then the key terms with a one-line definition each.'],
    quiz: ['Write 10 multiple-choice questions, four options each with one correct answer, then the correct answer and a one-sentence rationale per question.'],
    flash: ['Write 20 flashcards as pairs, one per line: Q: ... / A: ... Keep answers short.'],
    essay: ['Write 5 likely essay questions with a model answer each: Introduction, Plan of Answer, numbered body sections, Conclusion, Key Points for Full Marks.'],
    map: ['Return the ideas as a mind map in plain outline form: the central idea, then branches, then leaves, and mark the source page for each leaf like (p1).']
  };

  function promptFor(module, bookLang) {
    if (module === 'explanation') return EXPLANATION;
    var extra = EXTRA[module] || [];
    return BASE_EN.concat(extra).join('\n');
  }

  return { promptFor: promptFor };
})();
/* أمنية — الموديولات المولّدة الخمسة (ملخص، اختباري، فلاش كارد، مقالي، خريطة ذهنية)
   مبني على نص المرجع في screens/session-*.md و samples/*.md.
   الشرح عربي؛ الخمسة دول بلغة الكتاب، وده قرار محمد المؤكد. */
(function () {
  'use strict';
  var S = window.OMS, T = window.OMT, U = window.OMUI;
  var ic = U.ic, esc = U.esc, ltr = U.ltr;

  function rr() { if (window.Omnia) window.Omnia.render(); }

  var MODES = {
    summary: { t: 'ملخص', page: 'm-summary', max: 1800 },
    quiz: { t: 'اختباري', page: 'm-quiz', max: 3000 },
    flash: { t: 'فلاش كارد', page: 'm-flash', max: 3000 },
    essay: { t: 'مقالي', page: 'm-essay', max: 3400 },
    map: { t: 'خريطة ذهنية', page: 'm-map', max: 1600 }
  };

  /* عقد التنسيق: مفاتيح إنجليزي ثابتة، والمحتوى بلغة الكتاب */
  var FORMAT = {
    summary: [
      'اكتب الملخص بالشكل ده بالظبط، من غير أي كلام قبله أو بعده:',
      'TITLE: <عنوان الملخص>',
      'H: <عنوان القسم>',
      '- <نقطة قصيرة>',
      '- <نقطة>',
      '(من 3 لـ 6 أقسام، و3 لـ 6 نقط تحت كل قسم)'
    ].join('\n'),
    quiz: [
      'اكتب 10 أسئلة اختيار من متعدد. كل سؤال بالشكل ده بالظبط:',
      'Q: <نص السؤال>',
      'A) <اختيار>',
      'B) <اختيار>',
      'C) <اختيار>',
      'D) <اختيار>',
      'ANS: <A أو B أو C أو D>',
      'WHY: <سبب الإجابة في جملة واحدة>',
      'P: <رقم الصفحة>'
    ].join('\n'),
    flash: [
      'اكتب 20 كارت مراجعة. كل كارت بالشكل ده بالظبط:',
      'FRONT: <السؤال>',
      'BACK: <الإجابة في سطر قصير>',
      'P: <رقم الصفحة>'
    ].join('\n'),
    essay: [
      'اكتب 5 أسئلة مقالية بإجابات نموذجية. كل سؤال بالشكل ده بالظبط:',
      'Q: <نص السؤال>',
      'INTRO: <مقدمة في سطرين>',
      'PLAN: <خطة الإجابة في سطر، نقطتين أو تلاتة مفصولة بفاصلة منقوطة>',
      'SEC: <عنوان قسم من أقسام الإجابة>',
      '<فقرة الشرح>',
      'SEC: <عنوان قسم تاني>',
      '<فقرة>',
      'CONCL: <خاتمة>',
      'KEY: <نقطة أساسية للدرجة النهائية>',
      'KEY: <نقطة>',
      'P: <رقم الصفحة>'
    ].join('\n'),
    map: [
      'اكتب الخريطة الذهنية بالشكل ده بالظبط:',
      'ROOT: <الفكرة المركزية>',
      'BRANCH: <اسم الفرع> | P: <رقم الصفحة>',
      'LEAF: <فكرة فرعية قصيرة> | P: <رقم الصفحة>',
      'LEAF: <فكرة فرعية قصيرة> | P: <رقم الصفحة>',
      'BRANCH: <اسم فرع تاني> | P: <رقم الصفحة>',
      '(من 4 لـ 6 فروع، ومن 2 لـ 4 أوراق تحت كل فرع)'
    ].join('\n')
  };

  var SYS_MOD = [
    'انت مساعد مذاكرة لمحمد، طالب تمريض في مصر.',
    'اكتب الإجابة بلغة الكتاب نفسه اللي في الصفحات المرفقة، ومتترجمش المصطلحات العلمية.',
    'استخدم بس المعلومات اللي في الصفحات المرفقة. لو حاجة مش موجودة فيها قول إنها مش في الكتاب.',
    'ممنوع علامات ماركداون زي ** أو ### أو ``` في الإجابة.',
    'المعادلات اكتبها LaTeX بين علامتي دولار، زي $C_{P} = (dH/dT)_{P}$.',
    'اتبع التنسيق المطلوب حرفيًا، ومن غير أي كلام قبله أو بعده.'
  ].join(' ');

  /* ---------------- state ---------------- */
  function mods() {
    if (!S.state.mods || typeof S.state.mods !== 'object') S.state.mods = {};
    return S.state.mods;
  }
  function st(m) {
    var all = mods();
    if (!all[m]) all[m] = { raw: '', busy: 0, err: '', at: 0, data: null };
    return all[m];
  }

  function bookPages() {
    var all = T.pages();
    return all && all.length ? all : [];
  }

  function promptFor(m) {
    var base = window.OMEXP_PROMPT ? window.OMEXP_PROMPT.promptFor(m) : '';
    return base + '\n\n' + FORMAT[m];
  }

  function plainErr(e) {
    var msg = (e && e.message) || '';
    if (/[ابتثجحخدذرزسشصضطظعغفقكلمنهوي]/.test(msg) && !/API key|quota|HTTP/i.test(msg)) return msg;
    if (/nokey/i.test(msg)) return 'الخطوة دي محتاجة مفتاح Gemini. حطه من الإعدادات وبعدها ارجع هنا.';
    if (/empty/i.test(msg)) return 'الموديل رجع إجابة فاضية. جرّب تاني.';
    if (/403|401|API key|permission|denied|invalid/i.test(msg)) return 'Google رفض المفتاح: مش شغال أو مش مسموح له بالموديل. اتأكد من المفتاح في الإعدادات وجرّب تاني.';
    if (/429|quota|billing/i.test(msg)) return 'المفتاح وصل لحد الاستخدام المسموح دلوقتي. استنى شوية وجرّب تاني.';
    if (/nomodel|busy/i.test(msg)) return (e && e.friendly) || 'موديل Gemini مش متاح دلوقتي. جرّب تحديث الصفحة.';
    return 'الموديل ما رجعش إجابة. جرّب تاني بعد شوية.';
  }

  function run(m) {
    var s = st(m);
    if (s.busy) return;
    var pages = bookPages();
    if (!pages.length) { s.err = 'مفيش صفحات في الكتاب. ارفع PDF أو الزق نص الأول.'; S.save(); rr(); return; }
    if (!S.hasKey()) { s.err = 'الخطوة دي محتاجة مفتاح Gemini — حطه من الإعدادات وبعدها الموديول ده بيشتغل.'; S.save(); rr(); return; }
    s.busy = 1; s.err = ''; S.save(); rr();
    S.askGemini(promptFor(m), pages, MODES[m].max, SYS_MOD).then(function (raw) {
      s.busy = 0;
      s.raw = String(raw || '');
      s.data = parse(m, s.raw);
      s.at = Date.now();
      if (!s.data || (s.data.empty)) { s.err = 'الإجابة رجعت بشكل مش مفهوم. جرّب تاني.'; s.data = null; }
      S.save(); rr();
    })['catch'](function (e) {
      s.busy = 0;
      s.err = plainErr(e);
      S.save(); rr();
    });
  }

  /* ---------------- parsing ---------------- */
  function lines(raw) { return String(raw || '').replace(/\r/g, '').replace(/\*\*/g, '').split('\n'); }
  function pageOf(v) {
    var m = String(v || '').match(/[0-9\u0660-\u0669]+/);
    if (!m) return 0;
    return parseInt(m[0].replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); }), 10) || 0;
  }
  function clean(t) { return String(t || '').replace(/^\s*[-•*]\s*/, '').trim(); }

  function parseQuiz(raw) {
    var out = [], cur = null;
    lines(raw).forEach(function (ln) {
      var t = ln.trim();
      if (!t) return;
      var mq = t.match(/^(?:Q|س)\s*\d*\s*[:.\-]\s*(.+)$/i);
      if (mq) { cur = { q: mq[1].trim(), opts: [], ans: -1, why: '', page: 0 }; out.push(cur); return; }
      if (!cur) return;
      var mo = t.match(/^([A-Da-d])\s*[\)\.\-]\s*(.+)$/);
      if (mo) { cur.opts[mo[1].toUpperCase().charCodeAt(0) - 65] = mo[2].trim(); return; }
      var ma = t.match(/^ANS\s*[:.\-]\s*([A-Da-d])/i);
      if (ma) { cur.ans = ma[1].toUpperCase().charCodeAt(0) - 65; return; }
      var mw = t.match(/^WHY\s*[:.\-]\s*(.+)$/i);
      if (mw) { cur.why = mw[1].trim(); return; }
      var mp = t.match(/^P\s*[:.\-]\s*(.+)$/i);
      if (mp) { cur.page = pageOf(mp[1]); return; }
      if (cur.opts.length && cur.opts[cur.opts.length - 1] !== undefined && !cur.why && !/^[A-D]/i.test(t)) {
        cur.opts[cur.opts.length - 1] += ' ' + t;
      }
    });
    var items = out.filter(function (q) { return q.q && q.opts.length >= 2 && q.ans >= 0; });
    return { items: items, empty: !items.length };
  }

  function parseFlash(raw) {
    var out = [], cur = null;
    lines(raw).forEach(function (ln) {
      var t = ln.trim();
      if (!t) return;
      var mf = t.match(/^(?:FRONT|Q|س)\s*[:.\-]\s*(.+)$/i);
      if (mf) { cur = { q: mf[1].trim(), a: '', page: 0 }; out.push(cur); return; }
      if (!cur) return;
      var mb = t.match(/^(?:BACK|A|ج)\s*[:.\-]\s*(.+)$/i);
      if (mb) { cur.a = mb[1].trim(); return; }
      var mp = t.match(/^P\s*[:.\-]\s*(.+)$/i);
      if (mp) { cur.page = pageOf(mp[1]); return; }
      if (!cur.a) cur.a = t;
    });
    var cards = out.filter(function (c) { return c.q && c.a; });
    return { cards: cards, empty: !cards.length };
  }

  function parseSummary(raw) {
    var title = '', blocks = [], cur = null;
    lines(raw).forEach(function (ln) {
      var t = ln.trim();
      if (!t) return;
      var mt = t.match(/^TITLE\s*[:.\-]\s*(.+)$/i);
      if (mt) { title = mt[1].trim(); return; }
      var mh = t.match(/^(?:H|##|#)\s*[:.\-]?\s*(.+)$/);
      if (mh) { cur = { h: mh[1].trim(), items: [] }; blocks.push(cur); return; }
      if (!cur) { cur = { h: '', items: [] }; blocks.push(cur); }
      cur.items.push(clean(t));
    });
    blocks = blocks.filter(function (b) { return b.h || b.items.length; });
    return { title: title, blocks: blocks, empty: !blocks.length };
  }

  function parseEssay(raw) {
    var out = [], cur = null, sec = null;
    lines(raw).forEach(function (ln) {
      var t = ln.trim();
      if (!t) return;
      var mq = t.match(/^(?:Q|E)\s*\d*\s*[:.\-]\s*(.+)$/i);
      if (mq) { cur = { q: mq[1].trim(), intro: '', plan: '', secs: [], concl: '', key: [], page: 0 }; out.push(cur); sec = null; return; }
      if (!cur) return;
      var mi = t.match(/^INTRO\s*[:.\-]\s*(.+)$/i);
      if (mi) { cur.intro = mi[1].trim(); sec = null; return; }
      var mp = t.match(/^PLAN\s*[:.\-]\s*(.+)$/i);
      if (mp) { cur.plan = mp[1].trim(); sec = null; return; }
      var ms = t.match(/^SEC\s*[:.\-]\s*(.+)$/i);
      if (ms) { sec = { h: ms[1].trim(), body: [] }; cur.secs.push(sec); return; }
      var mc = t.match(/^CONCL\s*[:.\-]\s*(.+)$/i);
      if (mc) { cur.concl = mc[1].trim(); sec = null; return; }
      var mk = t.match(/^KEY\s*[:.\-]\s*(.+)$/i);
      if (mk) { cur.key.push(mk[1].trim()); sec = null; return; }
      var mpg = t.match(/^P\s*[:.\-]\s*(.+)$/i);
      if (mpg) { cur.page = pageOf(mpg[1]); return; }
      if (sec) sec.body.push(t);
      else if (cur.intro) cur.intro += ' ' + t;
    });
    var items = out.filter(function (q) { return q.q && (q.intro || q.secs.length); });
    return { items: items, empty: !items.length };
  }

  function parseMap(raw) {
    var root = '', branches = [], cur = null;
    lines(raw).forEach(function (ln) {
      var t = ln.trim();
      if (!t) return;
      var mr = t.match(/^ROOT\s*[:.\-]\s*(.+)$/i);
      if (mr) { root = mr[1].trim(); return; }
      var mb = t.match(/^BRANCH\s*[:.\-]\s*(.+)$/i);
      if (mb) {
        var pb = mb[1].match(/^(.*?)\|\s*P\s*[:.\-]\s*(.+)$/i);
        cur = { t: (pb ? pb[1] : mb[1]).trim(), page: pb ? pageOf(pb[2]) : 0, kids: [] };
        branches.push(cur);
        return;
      }
      var ml = t.match(/^LEAF\s*[:.\-]\s*(.+)$/i);
      if (ml && cur) {
        var pl = ml[1].match(/^(.*?)\|\s*P\s*[:.\-]\s*(.+)$/i);
        cur.kids.push({ t: (pl ? pl[1] : ml[1]).trim(), page: pl ? pageOf(pl[2]) : 0, kids: [] });
      }
    });
    if (!root && !branches.length) return { empty: true };
    var tree = {
      id: 'root',
      t: root || 'كتابك',
      page: branches.length ? branches[0].page : 1,
      kids: branches.map(function (b, i) {
        return {
          id: 'b' + i, t: b.t, page: b.page, def: '',
          kids: b.kids.map(function (k, j) { return { id: 'b' + i + 'k' + j, t: k.t, page: k.page, kids: [] }; })
        };
      })
    };
    var n = 1 + branches.length;
    branches.forEach(function (b) { n += b.kids.length; });
    return { tree: tree, count: n, empty: !branches.length };
  }

  function parse(m, raw) {
    if (m === 'quiz') return parseQuiz(raw);
    if (m === 'flash') return parseFlash(raw);
    if (m === 'summary') return parseSummary(raw);
    if (m === 'essay') return parseEssay(raw);
    if (m === 'map') return parseMap(raw);
    return { empty: true };
  }

  /* ---------------- shared chrome ---------------- */
  function rich(t) { return window.OMEXP ? window.OMEXP.rich(t) : esc(t); }

  function head(m, chip) {
    var d = T.doc();
    return '<div class="om-less-top">' +
      '<button class="om-round" data-a="back" aria-label="رجوع">' + ic('back') + '</button>' +
      '<div class="om-less-pill"><b>' + esc(MODES[m].t) + '</b><span>' + ltr(esc(d ? d.name : '')) + '</span></div>' +
      (chip ? '<span class="om-mod-chip">' + chip + '</span>' : '') +
      '</div>';
  }

  function emptyBlock(m, s) {
    var h = '';
    if (s.busy) {
      return '<div class="om-mod-wait"><span class="om-typing"><i></i><i></i><i></i></span>' +
        '<p>بجهّز ' + esc(MODES[m].t) + ' من صفحاتك… ممكن ياخد نص دقيقة.</p></div>';
    }
    if (s.err) {
      h += '<div class="om-note om-note--err">' + ic('alert') + '<span>' + esc(s.err) + '</span></div>';
    }
    h += '<button class="om-btn" data-a="mod-run" data-v="' + m + '">' + ic('spark') +
      (s.raw ? 'جرّب تاني' : 'ابدأ ' + MODES[m].t + ' من صفحاتي') + '</button>';
    if (!S.hasKey()) {
      h += '<button class="om-btn om-btn--ghost om-btn--sm" data-a="go" data-to="settings">' + ic('key') + 'الإعدادات والمفتاح</button>';
    }
    return h;
  }

  function toolbar(m, s) {
    return '<div class="om-mod-tools">' +
      '<button data-a="mod-copy" data-v="' + m + '">' + ic('copy') + 'نسخ</button>' +
      '<button data-a="mod-pdf" data-v="' + m + '">' + ic('download') + 'تصدير PDF</button>' +
      '</div>';
  }

  function tailChip(m) {
    var map = {
      summary: ['الملخص وضّح لك الفكرة؟', 'فهمت الملخص، أعمل إيه بعد كده؟'],
      quiz: ['', ''],
      flash: ['', ''],
      essay: ['', ''],
      map: ['', '']
    };
    var c = map[m];
    if (!c || !c[1]) return '';
    return '<div class="om-mod-chip-hint">' + esc(c[0]) + '</div>' +
      '<button class="om-sugg-b" data-a="go" data-to="quiz">' + esc(c[1]) + '</button>';
  }

  /* ---------------- views ---------------- */
  function noDoc() {
    return '<div class="om-scroll"><div class="om-inner om-less">' +
      '<div class="om-less-top"><button class="om-round" data-a="back" aria-label="رجوع">' + ic('back') + '</button>' +
      '<div class="om-less-pill"><b>محتاج كتابك الأول</b><span>الموديولات بتشتغل من صفحاتك</span></div></div>' +
      '<div class="om-hub-empty">' + ic('book') + '<span>ارفع PDF أو الزق نص، وبعدها الموديول ده بيشتغل على كتابك.</span></div>' +
      '<div class="om-gap"></div><button class="om-btn" data-a="go" data-to="import">' + ic('plus') + 'ارفع كتابك</button>' +
      '<div class="om-gap-l"></div></div></div>';
  }

  function vSummary() {
    if (!T.doc()) return noDoc();
    var s = st('summary');
    var h = '<div class="om-scroll"><div class="om-inner om-less">';
    h += head('summary', s.data ? S.ar(s.data.blocks.length) + ' قسم' : '');
    if (!s.data) { h += emptyBlock('summary', s); h += '<div class="om-gap-l"></div></div></div>'; return h; }
    h += '<div class="om-mod-card">';
    if (s.data.title) h += '<h2 class="om-mod-title" dir="auto">' + rich(s.data.title) + '</h2>';
    s.data.blocks.forEach(function (b) {
      if (b.h) h += '<h3 class="om-mod-h" dir="auto">' + rich(b.h) + '</h3>';
      if (b.items.length) h += '<ul class="om-mod-ul" dir="auto">' + b.items.map(function (x) { return '<li>' + rich(x) + '</li>'; }).join('') + '</ul>';
    });
    h += toolbar('summary', s) + '</div>';
    h += tailChip('summary');
    h += '<div class="om-gap-l"></div></div></div>';
    return h;
  }

  /* ---------------- quiz ---------------- */
  function qrun() {
    var s = st('quiz');
    if (!s.run) s.run = { i: 0, pick: {}, seen: {}, done: 0 };
    return s.run;
  }
  function vQuiz() {
    if (!T.doc()) return noDoc();
    var s = st('quiz');
    var h = '<div class="om-scroll"><div class="om-inner om-less">';
    h += head('quiz', s.data ? S.ar(s.data.items.length) + ' سؤال' : '');
    if (!s.data) { h += emptyBlock('quiz', s); h += '<div class="om-gap-l"></div></div></div>'; return h; }
    var items = s.data.items, r = qrun();
    if (r.done) {
      var right = 0;
      items.forEach(function (q, k) { if (r.pick[k] === q.ans) right++; });
      var pct = Math.round((right / items.length) * 100);
      h += '<div class="om-mod-card om-qz-res">' +
        '<div class="om-qz-score">الدرجة: ' + ltr(S.ar(pct) + '% (' + S.ar(right) + '/' + S.ar(items.length) + ')') + '</div>' +
        '<div class="om-qz-state">الحالة: ' + (pct >= 80 ? 'مستواك كويس' : 'يحتاج مراجعة') + '</div>' +
        (pct >= 80 ? '' : '<p class="om-qz-hint">راجع الإجابات الخاطئة لتحسين مستواك وتفاديها مستقبلاً.</p>') +
        '<button class="om-btn om-btn--sm" data-a="go" data-to="weak">عرض نقاط الضعف</button>' +
        '<div class="om-qz-again"><button class="om-btn om-btn--sm om-btn--ghost" data-a="q-restart">ابدأ الكويز تاني</button></div>' +
        '</div>';
      h += toolbar('quiz', s);
      h += '<div class="om-gap-l"></div></div></div>';
      return h;
    }
    var i = Math.max(0, Math.min(r.i, items.length - 1));
    var q = items[i];
    h += '<div class="om-mod-card om-qz">';
    h += '<div class="om-qz-n">سؤال ' + S.ar(i + 1) + ' من ' + S.ar(items.length) + '</div>';
    h += '<div class="om-qz-q" dir="auto">' + rich(q.q) + '</div>';
    q.opts.forEach(function (o, k) {
      if (o === undefined) return;
      var picked = r.pick[i] === k;
      var cls = 'om-qz-o';
      if (r.seen[i]) {
        if (k === q.ans) cls += ' om-qz-o--ok';
        else if (picked) cls += ' om-qz-o--bad';
      } else if (picked) cls += ' om-qz-o--on';
      h += '<button class="' + cls + '" dir="auto" data-a="q-pick" data-v="' + i + ':' + k + '">' +
        '<span class="om-qz-l">' + String.fromCharCode(65 + k) + ')</span>' +
        '<span class="om-qz-ot">' + rich(o) + '</span></button>';
    });
    if (r.seen[i]) {
      var ok = r.pick[i] === q.ans;
      h += '<div class="om-qz-fb ' + (ok ? 'om-qz-fb--ok' : 'om-qz-fb--bad') + '">' +
        (ok ? 'إجابة صحيحة' : 'الإجابة الصحيحة: <span dir="ltr">' + esc(q.opts[q.ans] || '') + '</span>') + '</div>';
      if (q.why) h += '<p class="om-qz-why" dir="auto">' + rich(q.why) + '</p>';
    }
    h += '<div class="om-qz-nav">' +
      '<button class="om-btn om-btn--ghost om-btn--sm" data-a="q-prev"' + (i <= 0 ? ' disabled' : '') + '>السابق</button>' +
      '<span class="om-qz-c">' + ltr(S.ar(i + 1) + ' / ' + S.ar(items.length)) + '</span>' +
      '<button class="om-btn om-btn--sm" data-a="q-next">' + (i >= items.length - 1 ? 'خلص' : 'التالي') + '</button>' +
      '</div>';
    h += '</div>';
    h += toolbar('quiz', s);
    h += '<div class="om-gap-l"></div></div></div>';
    return h;
  }

  /* ---------------- flashcards ---------------- */
  function fstate() {
    var s = st('flash');
    if (!s.run) s.run = { i: 0, flip: 0 };
    return s.run;
  }
  function vFlash() {
    if (!T.doc()) return noDoc();
    var s = st('flash');
    var h = '<div class="om-scroll"><div class="om-inner om-less">';
    h += head('flash', s.data ? S.ar(s.data.cards.length) + ' بطاقة' : '');
    if (!s.data) { h += emptyBlock('flash', s); h += '<div class="om-gap-l"></div></div></div>'; return h; }
    var cards = s.data.cards, f = fstate();
    var i = Math.max(0, Math.min(f.i, cards.length - 1));
    var c = cards[i];
    h += '<div class="om-mod-card">';
    h += '<div class="om-fc-n">بطاقة ' + S.ar(i + 1) + ' من ' + S.ar(cards.length) + '</div>';
    h += '<div class="om-fc-side"><div class="om-fc-k">السؤال</div><div class="om-fc-t" dir="auto">' + rich(c.q) + '</div></div>';
    if (f.flip) {
      h += '<div class="om-fc-side om-fc-side--back"><div class="om-fc-k">الإجابة</div><div class="om-fc-t" dir="auto">' + rich(c.a) + '</div></div>';
    }
    h += '<button class="om-fc-flip" data-a="f-flip">' + (f.flip ? 'شوف السؤال' : 'اضغط لقلب البطاقة') + '</button>';
    if (c.page) h += '<div class="om-fc-p">ص ' + S.ar(c.page) + '</div>';
    h += '<div class="om-qz-nav">' +
      '<button class="om-btn om-btn--ghost om-btn--sm" data-a="f-prev"' + (i <= 0 ? ' disabled' : '') + '>السابق</button>' +
      '<span class="om-qz-c">' + ltr(S.ar(i + 1) + ' / ' + S.ar(cards.length)) + '</span>' +
      '<button class="om-btn om-btn--sm" data-a="f-next"' + (i >= cards.length - 1 ? ' disabled' : '') + '>التالي</button>' +
      '</div>';
    h += toolbar('flash', s) + '</div>';
    h += '<div class="om-gap-l"></div></div></div>';
    return h;
  }

  /* ---------------- essay ---------------- */
  function vEssay() {
    if (!T.doc()) return noDoc();
    var s = st('essay');
    var h = '<div class="om-scroll"><div class="om-inner om-less">';
    h += head('essay', s.data ? S.ar(s.data.items.length) + ' سؤال' : '');
    if (!s.data) { h += emptyBlock('essay', s); h += '<div class="om-gap-l"></div></div></div>'; return h; }
    s.data.items.forEach(function (q, i) {
      h += '<div class="om-mod-card om-essay">';
      h += '<div class="om-es-n">سؤال ' + S.ar(i + 1) + '</div>';
      h += '<div class="om-es-q" dir="auto">' + rich(q.q) + '</div>';
      if (q.intro) h += '<div class="om-es-h">Introduction</div><p class="om-es-p" dir="auto">' + rich(q.intro) + '</p>';
      if (q.plan) h += '<div class="om-es-h">Plan of Answer</div><p class="om-es-p" dir="auto">' + rich(q.plan) + '</p>';
      q.secs.forEach(function (sec, k) {
        h += '<div class="om-es-sh" dir="auto">' + S.ar(k + 1) + '. ' + rich(sec.h) + '</div>';
        sec.body.forEach(function (pp) { h += '<p class="om-es-p" dir="auto">' + rich(pp) + '</p>'; });
      });
      if (q.concl) h += '<div class="om-es-h">Conclusion</div><p class="om-es-p" dir="auto">' + rich(q.concl) + '</p>';
      if (q.key.length) {
        h += '<div class="om-es-h">Key Points for Full Marks</div><ul class="om-mod-ul" dir="auto">' +
          q.key.map(function (x) { return '<li>' + rich(x) + '</li>'; }).join('') + '</ul>';
      }
      if (q.page) h += '<div class="om-es-p2">ص ' + S.ar(q.page) + '</div>';
      h += '</div>';
    });
    h += toolbar('essay', s);
    h += '<div class="om-gap-l"></div></div></div>';
    return h;
  }

  /* ---------------- mind map ---------------- */
  function vMap() {
    if (!T.doc()) return noDoc();
    var s = st('map');
    if (s.data && s.data.tree && window.OMSTUDY && window.OMSTUDY.setMap) {
      window.OMSTUDY.setMap(s.data.tree, 1, T.pageCount());
      if (U.map) return U.map();
    }
    var h = '<div class="om-scroll"><div class="om-inner om-less">';
    h += head('map', '');
    h += emptyBlock('map', s);
    if (window.OMSTUDY && window.OMSTUDY.localMap) {
      h += '<button class="om-btn om-btn--ghost om-btn--sm" data-a="mm-local">' + ic('map') + 'ابنيها من نص كتابي من غير مفتاح</button>';
    }
    h += '<div class="om-gap-l"></div></div></div>';
    return h;
  }

  function vFor(p) {
    if (p === 'm-summary') return vSummary();
    if (p === 'm-quiz') return vQuiz();
    if (p === 'm-flash') return vFlash();
    if (p === 'm-essay') return vEssay();
    if (p === 'm-map') return vMap();
    return null;
  }

  /* ---------------- actions ---------------- */
  function act(name, v) {
    var s, r;
    switch (name) {
      case 'mod-run':
        run(v);
        return true;
      case 'mod-copy':
        s = st(v);
        if (s.raw && U.copyText) U.copyText(s.raw);
        return true;
      case 'mod-pdf':
        s = st(v);
        if (s.raw) {
          S.state.ui.printText = s.raw;
          if (U.printRun) U.printRun('raw');
        }
        return true;
      case 'q-pick':
        s = st('quiz');
        r = qrun();
        var parts = String(v || '').split(':');
        var qi = +parts[0], ok = +parts[1];
        if (!r.seen[qi]) {
          r.pick[qi] = ok; r.seen[qi] = 1;
          /* كل إجابة بتتسجل هنا، ونقاط الضعف بتتحسب منها هي بس */
          var qq = s.data.items[qi];
          if (qq) {
            if (!s.log) s.log = [];
            s.log.push({ q: qq.q, ans: qq.opts[qq.ans] || '', page: qq.page || 0, ok: ok === qq.ans, at: Date.now() });
            if (s.log.length > 300) s.log = s.log.slice(-300);
          }
          S.save(); rr();
        }
        return true;
      case 'q-next':
        s = st('quiz'); r = qrun();
        if (r.i >= s.data.items.length - 1) {
          if (!r.done) {
            /* خلص الكويز: بنسجل الاختبار ونتيجته في نشاط اليوم */
            var okN = 0, seenN = 0;
            s.data.items.forEach(function (it, k) {
              if (r.seen && r.seen[k]) { seenN++; if (r.pick[k] === it.ans) okN++; }
            });
            S.act('quiz', 1);
            if (seenN) { S.act('right', okN); S.act('wrong', seenN - okN); }
          }
          r.done = 1;
        } else { r.i = r.i + 1; }
        S.save(); rr(); return true;
      case 'q-prev':
        r = qrun(); r.i = Math.max(0, r.i - 1); S.save(); rr(); return true;
      case 'q-restart':
        s = st('quiz'); s.run = { i: 0, pick: {}, seen: {}, done: 0 }; S.save(); rr(); return true;
      case 'f-flip':
        r = fstate(); r.flip = r.flip ? 0 : 1; S.save(); rr(); return true;
      case 'f-next':
        s = st('flash'); r = fstate();
        if (r.i < s.data.cards.length - 1) { r.i = r.i + 1; r.flip = 0; S.save(); rr(); }
        return true;
      case 'f-prev':
        r = fstate();
        if (r.i > 0) { r.i = r.i - 1; r.flip = 0; S.save(); rr(); }
        return true;
    }
    return false;
  }

  window.OMMOD = { view: vFor, act: act, run: run, parse: parse, MODES: MODES };
  U.modSummary = vSummary;
  U.modQuiz = vQuiz;
  U.modFlash = vFlash;
  U.modEssay = vEssay;
  U.modMap = vMap;
})();
/* أمنية — views part 2: timer, explain, weak points, quiz, map, settings, sheets */
(function () {
  'use strict';
  var S = window.OMS;
  var OM = S.DATA;
  var U = window.OMUI;
  var ic = U.ic, icf = U.icf, esc = U.esc, topbar = U.topbar, ring = U.ring;

  var quiz = null;

  /* ---------------- timer ---------------- */
  function vTimer() {
    var t = S.state.timer;
    var plan = S.state.plan;
    if (!t || !plan) return U.home();
    var s = null;
    for (var i = 0; i < plan.sessions.length; i++) if (plan.sessions[i].i === t.sidx) s = plan.sessions[i];
    if (!s) return U.home();

    var isBreak = t.mode === 'break';
    var remain = t.paused ? Math.round((t.remain || 0) / 1000) : Math.max(0, Math.round((t.endAt - Date.now()) / 1000));
    var total = t.len * 60;
    var pct = Math.max(0, Math.min(100, ((total - remain) / total) * 100));

    var h = '<div class="om-scroll"><div class="om-inner">';
    var rngT = '\u2066' + S.ar(s.from) + '–' + S.ar(s.to) + '\u2069';
    var sessTitle = 'جلسة ' + S.ar(s.i) + ': ص ' + rngT;
    h += topbar(isBreak ? 'مؤقت الراحة' : sessTitle, isBreak ? plan.title : ('ص ' + rngT));
    h += '<div class="om-timer">';
    if (isBreak) h += '<div class="om-timer-k">مؤقت الراحة</div>';
    h += '<div class="om-timer-t">' + (isBreak ? 'أنت تبني شيئاً رائعاً 🏆' : 'ابق مركزاً، أنت تكاد تصل!') + '</div>';
    h += '<div class="om-timer-s">' + (isBreak ? 'مؤقت الراحة' : 'من ' + U.ltr(esc(S.fmtClockLatn(s.start))) + ' لـ ' + U.ltr(esc(S.fmtClockLatn(s.end)))) + '</div>';

    h += '<div class="om-timer-ring">' + ring(pct, 258, 12, isBreak ? 'var(--green)' : 'var(--gold)') +
      '<div class="om-timer-c"><div class="om-timer-num" id="om-clock">' + clock(remain) + '</div>' +
      '<div class="om-timer-lbl">' + (t.paused ? 'معلق' : (isBreak ? 'مؤقت الراحة' : 'شغال')) + '</div></div></div>' +
      '<div class="om-timer-pct">' + U.ltr(S.ar(Math.round(pct)) + '%') + '</div>';

    h += '</div>';

    var totalS = plan.sessions.length;
    var pageList = S.range(s.from, s.to).map(function (n) {
      var pd = S.pageData(n);
      return '<div class="om-kv"><b>صفحة ' + S.ar(n) + '</b><span style="direction:ltr;text-align:left">' + esc(pd ? pd.t : '') + '</span></div>';
    }).join('');
    h += '<div class="om-timer-extra">' +
      '<div class="om-card"><span class="om-pc-next-i">' + ic('layers') + '</span>' +
      '<div class="om-pc-next-t"><b>جلسة ' + U.numPair(S.ar(s.i), 'من', S.ar(totalS)) + '</b><span>' +
      (s.gap ? 'بعدها راحة ' + S.ar(s.gap) + ' دقايق' : 'آخر جلسة في اليوم') + '</span></div></div>' +
      '<div class="om-card" style="display:block;margin-top:10px"><div class="om-card-t">الصفحات في الجلسة</div>' + pageList + '</div>' +
      '</div>';

    h += '</div></div>';
    h += '<div class="om-bar">';
    if (!isBreak) {
      h += '<button class="om-btn om-btn--ghost om-btn--flat" data-a="timer-pause">' + ic(t.paused ? 'play' : 'pause') + (t.paused ? 'ابدأ المذاكرة' : 'وقف مؤقت') + '</button>';
      h += '<button class="om-btn" data-a="timer-done">' + ic('check') + 'خلصت الجلسة</button>';
    } else {
      h += '<button class="om-btn om-btn--ghost om-btn--flat" data-a="timer-skip">تخطي الراحة</button>';
      h += '<button class="om-btn" data-a="timer-next">' + ic('play') + 'الجلسة اللي بعدها</button>';
    }
    h += '</div>';
    return h;
  }

  function clock(sec) {
    var m = Math.floor(sec / 60), s = sec % 60;
    return S.ar(S.pad(m)) + ':' + S.ar(S.pad(s));
  }

  /* ---------------- explain (ai) ---------------- */
  var aiTab = 'suggestions';
  var aiPage = null;

  function aiLog() { return S.state.ai.log || []; }

  function vExplain() {
    var st = S.state;
    var pages = S.selectedPages(st.wizard);
    var h = '';
    h += topbar('اسأل عن صفحة', 'بيجاوب من كتابك ويقولك الصفحة', {
      action: '<button class="om-iconbtn" data-a="go" data-to="settings" aria-label="الإعدادات">' + ic('gear') + '</button>'
    });

    h += '<div class="om-tabs">' +
      tabBtn('suggestions', 'اقتراحات') +
      tabBtn('page', 'اشرح الصفحة دي') +
      tabBtn('summary', 'لخص اللي اتعلمته') + '</div>';

    h += '<div class="om-scroll" style="flex:1 1 auto"><div class="om-inner"><div class="om-chat">';

    h += '<div class="om-msg om-msg--ai" style="max-width:100%;margin-left:0">الإجابات من كتابك — وبيقولك رقم الصفحة اللي الكلام فيها. مش هيفتي من برّه الكتاب.' +
      '<div class="om-msg-p">' + ic('book') + 'من كتابك • ' + S.ar(S.pagesMax(S.state.wizard)) + ' صفحة</div></div>';

    if (!S.hasKey()) {
      h += '<div class="om-note" style="margin-bottom:12px">' + ic('key') +
        '<span>محتاج مفتاح Gemini مجاني عشان المساعد يشتغل. تقدر تجيبه من Google AI Studio وتحطه في الإعدادات، وهو بيتخزن على جهازك بس.</span></div>' +
        '<button class="om-btn om-btn--sm" data-a="go" data-to="settings" style="margin-bottom:14px">' + ic('gear') + 'افتح الإعدادات</button>';
    }

    if (aiTab === 'suggestions') {
      var sugg = ['يعني إيه حرارة الجسم؟', 'إزاي أحوّل من مئوي لفهرنهايت؟', 'إمتى ممنوع أقيس من الفم؟', 'ليه بنزوّد نص درجة في الإبط؟'];
      h += '<div class="om-sugg">';
      sugg.forEach(function (s) {
        h += '<button class="om-sugg-b" data-a="ai-sugg" data-v="' + esc(s) + '">' + esc(s) + '</button>';
      });
      h += '</div>';
    } else if (aiTab === 'page') {
      var pn = aiPage || (S.nextSession(st.plan) ? S.nextSession(st.plan).from : 1);
      var pd = S.pageData(pn);
      h += '<button class="om-pick om-pick--on" data-a="pick-page" style="margin-bottom:12px">' +
        '<span class="om-pick-i">' + ic('page') + '</span>' +
        '<span class="om-pick-t"><b>صفحة ' + S.ar(pn) + '</b><span>' + esc(pd ? pd.t : '') + '</span></span>' +
        '<span class="om-pick-c">' + ic('chev') + '</span></button>';
      h += '<button class="om-btn om-btn--sm" data-a="ai-explain-page" data-v="' + pn + '" style="margin-bottom:14px">' + ic('bulb') + 'اشرحلي الصفحة دي</button>';
    } else {
      var weak = S.stats();
      h += '<div class="om-card" style="margin-bottom:12px"><div class="om-card-t">ملخص من مذاكرتك</div>' +
        '<p class="om-hint">' + (weak.answered ? 'جاوبت ' + S.ar(weak.answered) + ' سؤال، صح ' + S.ar(weak.right) + ' وغلط ' + S.ar(weak.wrong) + '.' : 'لسه مجاوبتش أسئلة. الملخص هيعتمد على الصفحات بس.') + '</p></div>';
      h += '<button class="om-btn om-btn--sm" data-a="ai-summary" style="margin-bottom:14px">' + ic('spark') + 'لخص اللي اتعلمته</button>';
    }

    var log = aiLog();
    log.forEach(function (m) {
      if (m.role === 'me') {
        h += '<div class="om-msg om-msg--me">' + esc(m.text) + '</div>';
      } else if (m.role === 'err') {
        h += '<div class="om-msg om-msg--ai om-msg--err">' + esc(m.text) + '</div>';
      } else {
        h += '<div class="om-msg om-msg--ai">' + esc(m.text) +
          (m.page ? '<div class="om-msg-p">' + ic('page') + 'صفحة ' + S.ar(m.page) + '</div>' : '') + '</div>';
      }
    });
    if (S.state.ai.busy) {
      h += '<div class="om-msg om-msg--ai"><span class="om-typing"><i></i><i></i><i></i></span></div>';
    }

    h += '</div><div class="om-gap-l"></div></div></div>';

    h += '<div class="om-prompt"><div class="om-prompt-f">' +
      '<textarea id="om-ai-input" rows="1" dir="auto" placeholder="اسأل عن حاجة في الفصل…"></textarea>' +
      '<button class="om-send" data-a="ai-send" aria-label="ابعت">' + ic('send') + '</button>' +
      '</div></div>';
    return h;
  }

  function tabBtn(id, label) {
    return '<button class="om-tab' + (aiTab === id ? ' om-tab--on' : '') + '" data-a="ai-tab" data-v="' + id + '">' + esc(label) + '</button>';
  }

  /* ---------------- weak points ---------------- */
  var weakTab = 'priorities';

  function vWeak() {
    var st = S.stats();
    var plan = S.state.plan;
    var h = topbar('نقاط الضعف', plan ? plan.title : 'من إجابات الكويز');
    h += '<div class="om-scroll" style="flex:1 1 auto"><div class="om-inner"><div class="om-wrap" style="padding-top:2px">';

    h += '<div class="om-card om-statcard">' +
      ring(st.pct, 116, 9, null, '<b>' + U.ltr(S.ar(st.pct) + '%') + '</b><span>الحالة</span><em>' + esc(st.trend) + '</em>') +
      '<div class="om-leg">' +
      legRow('صح', st.right) + legRow('غلط', st.wrong) + legRow('أسئلة', st.answered) + legRow('صفحات محتاجة مراجعة', st.weakPages.length) +
      '</div></div>';

    if (!st.answered) {
      h += '<div class="om-empty" style="margin-top:10px"><div class="om-empty-i">' + ic('target') + '</div>' +
        '<b>ابدأ كويز من كتابك</b><span>الأسئلة بتتصنع من صفحاتك، وكل غلطة بتتحسب على صفحتها.</span></div>' +
        '<div class="om-gap"></div><button class="om-btn" data-a="quiz-all">' + ic('play') + 'ابدأ الكويز</button>' +
        '';
      h += '<div class="om-gap-l"></div></div></div></div>';
      return h;
    }

    h += '<div class="om-tabs" style="padding:14px 0 4px">' +
      '<button class="om-tab' + (weakTab === 'priorities' ? ' om-tab--on' : '') + '" data-a="weak-tab" data-v="priorities">الأولويات (' + S.ar(st.weakPages.length) + ')</button>' +
      '<button class="om-tab' + (weakTab === 'pages' ? ' om-tab--on' : '') + '" data-a="weak-tab" data-v="pages">الصفحات</button></div>';

    if (weakTab === 'priorities') {
      var list = st.weakPages.slice(0, 6);
      if (!list.length) {
        h += '<div class="om-empty" style="margin-top:10px"><div class="om-empty-i">' + ic('check') + '</div>' +
          '<b>مفيش صفحات ضعيفة</b><span>كل الصفحات اللي جاوبت عليها صح.</span></div>';
      }
      list.forEach(function (n, i) {
        var ps = S.pageStat(n), pd = S.pageData(n);
        h += '<button class="om-sess" style="grid-template-columns:34px 1fr auto;margin-top:8px" data-a="quiz-page" data-v="' + n + '">' +
          '<span class="om-badge" style="width:26px;height:26px;font-size:12px">' + S.ar(i + 1) + '</span>' +
          '<span class="om-sess-mid"><b style="direction:ltr;text-align:left">' + esc(pd ? pd.t : 'Page ' + n) + '</b>' +
          '<span style="color:var(--muted)">صفحة ' + S.ar(n) + ' • غلط ' + U.numPair(S.ar(ps.wrong), 'من', S.ar(ps.total)) + '</span></span>' +
          '<span class="om-sess-go">' + ic('chev') + '</span></button>';
      });
      h += '<div class="om-gap"></div><button class="om-btn om-btn--ghost om-btn--sm" data-a="quiz-all">كويز كامل تاني</button>';
    } else {
      Object.keys(S.state.marks).map(Number).sort(function (a, b) { return a - b; }).forEach(function (n) {
        var ps = S.pageStat(n), pd = S.pageData(n), learned = S.isLearned(n);
        h += '<div class="om-pcard">';
        h += '<div class="om-pcard-h"><b>صفحة ' + S.ar(n) + ' • <span style="direction:ltr;display:inline-block">' + esc(pd ? pd.t : '') + '</span></b>' +
          '<button class="om-link" data-a="page-mistakes" data-v="' + n + '">شوف الأخطاء</button></div>';
        h += '<div class="om-pcard-s"><i class="ok">' + S.ar(ps.right) + ' صح</i> • <i class="no">' + S.ar(ps.wrong) + ' غلط</i> • ' + U.ltr(S.ar(ps.pct) + '%') + '</div>';
        h += '<div class="om-pcard-b">' +
          '<button class="om-mini" data-a="quiz-page" data-v="' + n + '">' + ic('target') + 'اعمل كويز مراجعة</button>' +
          '<button class="om-mini om-mini--green' + (learned ? ' on' : '') + '" data-a="learn-page" data-v="' + n + '">' + ic('check') + (learned ? 'مفهومة' : 'فهمتها') + '</button>' +
          '</div></div>';
      });
      h += '<div class="om-gap"></div>';
    }

    h += '</div></div></div>';
    return h;
  }

  function legRow(label, v) {
    return '<div class="om-leg-r"><span>' + esc(label) + '</span><b>' + S.ar(v) + '</b></div>';
  }

  /* ---------------- quiz ---------------- */
  function startQuiz(opts) {
    var list;
    if (opts.mode === 'page') {
      list = (OM.quiz || []).filter(function (q) { return q.page === opts.page; });
      if (!list.length) list = (OM.quiz || []).slice(0, 5);
    } else {
      list = (OM.quiz || []).slice();
    }
    quiz = { list: list, i: 0, chosen: null, checked: false, right: 0, wrong: 0, mode: opts.mode, page: opts.page || null, done: false };
    U.nav.page = 'quiz';
    U.nav.params = {};
  }

  function vQuiz() {
    if (!quiz) { startQuiz({ mode: 'all' }); }
    var q = quiz;
    var h = '';
    if (q.done) {
      var total = q.right + q.wrong;
      var pct = total ? Math.round((q.right / total) * 100) : 0;
      h += '<div class="om-scroll"><div class="om-inner">' + topbar('نتيجة الكويز', q.mode === 'page' ? 'صفحة ' + S.ar(q.page) : 'فصل حرارة الجسم');
      h += '<div class="om-score"><div class="om-score-n">' + U.ltr(S.ar(q.right) + '<span> / ' + S.ar(total) + '</span>') + '</div>' +
        '<div class="om-score-t">' + U.ltr(S.ar(pct) + '%') + ' صح • ' + esc(pct >= 80 ? 'ممتاز' : pct >= 50 ? 'كويس، كمّل' : 'محتاج مراجعة') + '</div></div>';
      h += '<div class="om-wrap" style="margin-top:16px"><div class="om-card">' +
        '<div class="om-leg-r"><span>إجابات صح</span><b style="color:var(--green)">' + S.ar(q.right) + '</b></div>' +
        '<div class="om-leg-r"><span>إجابات غلط</span><b style="color:var(--red)">' + S.ar(q.wrong) + '</b></div>' +
        '<div class="om-leg-r"><span>صفحات محتاجة مراجعة</span><b>' + S.ar(S.stats().weakPages.length) + '</b></div>' +
        '</div><div class="om-gap"></div>' +
        (S.stats().weakPages.length ? '<div class="om-chips" style="margin-top:12px">' +
          S.stats().weakPages.slice(0, 6).map(function (n) {
            return '<span class="om-chip-p">صفحة ' + S.ar(n) + '</span>';
          }).join('') + '</div>' : '') +
        '<div class="om-gap"></div><button class="om-btn" data-a="quiz-review">' + ic('chart') + 'شوف نقاط الضعف</button>' +
        '<div class="om-gap"></div><button class="om-btn om-btn--ghost" data-a="quiz-again">كويز تاني</button>' +
        '</div></div></div>';
      return h;
    }

    var cur = q.list[q.i];
    h += '<div class="om-scroll"><div class="om-inner">';
    h += topbar(q.mode === 'page' ? 'كويز صفحة ' + S.ar(q.page) : 'كويز الفصل',
      'سؤال ' + U.ltr(S.ar(q.i + 1) + ' / ' + S.ar(q.list.length)), {
      htmlSub: true
    });
    h += '<div class="om-q">';
    h += '<div class="om-track" style="margin-bottom:14px"><div class="om-fill" style="width:' + Math.round((q.i / q.list.length) * 100) + '%"></div></div>';
    h += '<div class="om-q-card"><span class="om-q-tag">' + U.ltr('Page ' + cur.page) + '</span>' +
      '<div class="om-q-text">' + esc(cur.prompt) + '</div><div class="om-q-opts">';
    cur.options.forEach(function (o, idx) {
      var cls = 'om-q-opt';
      if (q.checked) {
        if (idx === cur.correct) cls += ' om-q-opt--ok';
        else if (idx === q.chosen) cls += ' om-q-opt--no';
      } else if (idx === q.chosen) cls += ' om-q-opt--on';
      h += '<button class="' + cls + '" data-a="quiz-opt" data-v="' + idx + '"><b>' + 'ABCD'[idx] + '</b><span>' + esc(o) + '</span></button>';
    });
    h += '</div>';
    if (q.checked) {
      h += '<div class="om-why"><b>' + (q.chosen === cur.correct ? 'صح' : 'الغلط هنا') + '</b>' + esc(cur.why) + '</div>';
    }
    h += '</div></div></div></div>';

    h += '<div class="om-bar">';
    if (!q.checked) {
      h += '<button class="om-btn" data-a="quiz-check"' + (q.chosen == null ? ' disabled' : '') + '>' + ic('check') + 'اتأكد</button>';
    } else {
      h += '<button class="om-btn" data-a="quiz-next">' + (q.i + 1 >= q.list.length ? 'خلص الكويز' : 'السؤال اللي بعده') + ic('chev') + '</button>';
    }
    h += '</div>';
    return h;
  }

  /* ---------------- mind map ---------------- */
  function vMap() {
    var m = OM.map || { center: '', branches: [] };
    var cx = 170, cy = 166, R = 110;
    var branches = m.branches;
    var h = topbar('خريطة الفصل', 'اضغط على أي فرع', {
      action: '<button class="om-iconbtn" data-a="go" data-to="weak" aria-label="نقاط الضعف">' + ic('chart') + '</button>'
    });
    h += '<div class="om-scroll"><div class="om-inner"><div class="om-mapwrap">';
    h += '<svg class="om-map" viewBox="0 0 340 340" role="img" aria-label="Chapter map">';
    var pts = branches.map(function (b, i) {
      var ang = (-90 + i * (360 / branches.length)) * Math.PI / 180;
      return { x: cx + Math.cos(ang) * R, y: cy + Math.sin(ang) * R, b: b };
    });
    pts.forEach(function (p) {
      h += '<line x1="' + cx + '" y1="' + cy + '" x2="' + p.x.toFixed(1) + '" y2="' + p.y.toFixed(1) + '" stroke="rgba(245,179,51,.3)" stroke-width="1.3"/>';
    });
    h += '<circle cx="' + cx + '" cy="' + cy + '" r="46" fill="rgba(245,179,51,.12)" stroke="rgba(245,179,51,.6)" stroke-width="1.4"/>';
    h += '<text x="' + cx + '" y="' + (cy - 5) + '" text-anchor="middle" fill="#F7F6F3" font-size="11.5" font-weight="700">Body</text>';
    h += '<text x="' + cx + '" y="' + (cy + 9) + '" text-anchor="middle" fill="#F7F6F3" font-size="11.5" font-weight="700">Temperature</text>';
    h += '<text x="' + cx + '" y="' + (cy + 24) + '" text-anchor="middle" fill="rgba(245,179,51,.85)" font-size="8">chapter map</text>';

    pts.forEach(function (p) {
      var words = p.b.label.split(' ');
      var lines = [], cur = '';
      words.forEach(function (w) {
        if ((cur + ' ' + w).trim().length > 12 && cur) { lines.push(cur); cur = w; } else { cur = (cur + ' ' + w).trim(); }
      });
      if (cur) lines.push(cur);
      var bw = 96, bh = 40;
      h += '<g class="om-map-n" data-a="map-node" data-v="' + p.b.id + '">';
      h += '<rect x="' + (p.x - bw / 2).toFixed(1) + '" y="' + (p.y - bh / 2).toFixed(1) + '" width="' + bw + '" height="' + bh + '" rx="13" fill="#1B1D22" stroke="rgba(255,255,255,.13)"/>';
      lines.slice(0, 2).forEach(function (l, li) {
        var yBase = p.y - (lines.length > 1 ? 4 : -4) + li * 12;
        h += '<text x="' + p.x.toFixed(1) + '" y="' + yBase.toFixed(1) + '" text-anchor="middle" fill="#EDEDEA" font-size="9.5" font-weight="600">' + esc(l) + '</text>';
      });
      h += '</g>';
    });
    h += '</svg>';
    h += '<p class="om-hint om-center" style="margin:6px 0 14px">كل فرع فيه بنود الكتاب، ومن أي بند تفتح صفحته.</p>';
    h += '<div class="om-gap"></div>';
    branches.forEach(function (b) {
      h += '<button class="om-map-branch" data-a="map-node" data-v="' + b.id + '">' +
        '<b>' + esc(b.label) + '</b>' +
        '<span>' + S.ar(b.children.length) + ' بنود • صفحة ' + S.ar(b.page) + '</span>' +
        ic('chev') + '</button>';
    });
    h += '<div class="om-gap-l"></div>';
    h += '</div></div></div>';
    return h;
  }

  /* ---------------- settings ---------------- */
  /* حالة المفتاح بكلامه هو، مش بمربع رمادي */
  function keyHint() {
    var st = S.state;
    var ks = S.keyState();
    if (ks === 'none') return 'من غير مفتاح: الشرح والملخص والإجابة بالذكاء بيتقفلوا، وباقي التطبيق شغال من كتابك.';
    if (ks === 'ok') return 'المفتاح شغال ✓ ومحفوظ على جهازك، ومش بيتبعت لأي حد غير Google.';
    if (ks === 'busy') return 'المفتاح شغال، بس جوجل مشغولة دلوقتي. جرّب تاني بعد شوية.';
    if (ks === 'bad') {
      var why = (st.ai.status || {}).why;
      if (why === 'restricted') return 'المفتاح سليم، بس عليه قيود في Google (منع مواقع أو تقييد استخدام).';
      if (why === 'notenabled') return 'المفتاح سليم، بس خدمة Gemini API مش مفعّلة على المشروع.';
      if (why === 'quota') return 'المفتاح سليم، بس حصته اليومية خلصت دلوقتي.';
      if (why === 'tier') return 'المفتاح سليم، بس الموديلات دي مش متاحة على حسابك.';
      if (why === 'net') return 'المتصفح مش عارف يوصل لجوجل من الشبكة دي (شبكة أو حجب). المفتاح محفوظ.';
      if (why === 'key') return 'جوجل رفض المفتاح: بيقول إنه مش مفتاح صالح.';
      return 'المفتاح مش راضي يشتغل، وتفاصيل رد جوجل تحت.';
    }
    return 'المفتاح محفوظ على جهازك. دوس "احفظ واختبر المفتاح" وأنا أقولك يشتغل ولا لأ.';
  }
  /* أصوات الجهاز + صوت Gemini، اللي يختاره هو */
  function voiceOpts() {
    var list = S.listVoices();
    var cur = (S.state.ai && S.state.ai.voice) || '';
    var ar = list.filter(function (v) { return /^ar(\b|-|_)/i.test(v.lang); });
    var rest = list.filter(function (v) { return !/^ar(\b|-|_)/i.test(v.lang); });
    var html = '<option value=""' + (cur === '' ? ' selected' : '') + '>تلقائي (أفضل صوت على الجهاز)</option>';
    ar.concat(rest).forEach(function (v) {
      html += '<option value="' + esc(v.name) + '"' + (cur === v.name ? ' selected' : '') + '>' + esc(v.name) + ' — ' + esc(v.lang) + '</option>';
    });
    html += '<option value="gemini"' + (cur === 'gemini' ? ' selected' : '') + '>صوت Gemini (أوضح، محتاج مفتاح)</option>';
    return { html: html, count: list.length, ar: ar.length };
  }
  function voiceLine(vs) {
    if (vs.ar) return 'جهازك فيه ' + S.ar(vs.ar) + ' صوت عربي. الصوت التلقائي بيختار الأنسب للنص.';
    if (vs.count) return 'جهازك فيه أصوات بس مفيش صوت عربي مثبت. لو ضفت مفتاح، صوت Gemini بيقرا العربي أوضح.';
    return 'جهازك مش فيه أصوات متاحة للمتصفح ده. لو ضفت مفتاح، صوت Gemini بيشتغل بدالها.';
  }

  /* رد جوجل نفسه، من غير المفتاح: كود الحالة واسم الخطأ ورسالته */
  function keyDetails() {
    var st = S.state;
    var x = st.ai && st.ai.status;
    if (!x || !x.at || x.ok) return '';
    var rows = [];
    rows.push('HTTP ' + (x.http || '—') + (x.tries ? '  (tries: ' + x.tries + ')' : ''));
    rows.push('status: ' + (x.code || '—'));
    if (x.model) rows.push('model: ' + x.model);
    rows.push('message: ' + (x.msg || '—'));
    var body = rows.join('\n');
    return '<details class="om-det"><summary>تفاصيل رد جوجل</summary><pre dir="ltr">' + esc(body) + '</pre></details>';
  }
  /* مفتاح جديد مفيهوش أي قيود: أسهل طريق لو القديم متقيد */
  function keyFallback() {
    if (S.keyState() === 'ok' || S.keyState() === 'none') return '';
    return '<p class="om-hint om-hint--tight">أسهل حل: اعمل مفتاح جديد من ' +
      '<a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener" dir="ltr">aistudio.google.com/apikey</a>' +
      ' والصقه هنا. المفتاح الجديد بيشتغل على طول من غير قيود.</p>';
  }

  function vSettings() {
    var st = S.state;
    var h = topbar('الإعدادات', 'كل حاجة بتتخزن على جهازك');
    h += '<div class="om-scroll"><div class="om-inner"><div class="om-set">';

    h += '<div class="om-set-sec"><div class="om-set-h">المساعد الذكي</div><div class="om-card">' +
      '<div class="om-field"><label>مفتاح Gemini</label><input type="password" data-bind="aikey" value="' + esc(st.ai.key) + '" placeholder="الصق المفتاح هنا" dir="ltr" style="text-align:left;direction:ltr"></div>' +
      '<p class="om-hint om-hint--tight">' + esc(keyHint()) + '</p>' +
      keyDetails() + keyFallback() +
      '<div class="om-pc-btns"><button class="om-btn om-btn--sm" data-a="save-key">' + (st.ai.checking ? 'بجرب المفتاح…' : 'احفظ واختبر المفتاح') + '</button>' +
      (S.hasKey() ? '<button class="om-btn om-btn--sm om-btn--ghost om-btn--flat" data-a="clear-key">امسحه</button>' : '') +
      '</div>' +
      (S.storageOk() ? '' : '<p class="om-hint om-hint--tight">المتصفح مليان ومش قادر يحفظ كل حاجة. امسح صورة الخريطة أو جرّب كتاب أصغر، ومفتاحك محفوظ بره البيانات دي.</p>') +
      '</div></div>';

    var vs = voiceOpts();
    h += '<div class="om-set-sec"><div class="om-set-h">الصوت</div><div class="om-card">' +
      '<p class="om-hint om-hint--tight">' + esc(voiceLine(vs)) + '</p>' +
      '<div class="om-field"><label>صوت القراءة</label><select data-bind="aivoice">' + vs.html + '</select></div>' +
      '<div class="om-pc-btns"><button class="om-btn om-btn--sm om-btn--ghost" data-a="voice-try">' + ic('volume') + 'جرّب الصوت</button></div>' +
      '</div></div>';

    h += '<div class="om-set-sec"><div class="om-set-h">الشرح والتنبيهات</div><div class="om-card">' +
      '<div class="om-rev-r"><span>مصادر الإجابة<br><i class="om-hint">بيوريك الصفحة اللي الكلام منها</i></span>' +
      '<button class="om-mini" data-a="toggle-sources">' + (st.ui.sources !== 0 ? 'مفعّل' : 'مقفول') + '</button></div>' +
      '<div class="om-rev-r"><span>تنبيهات المذاكرة<br><i class="om-hint">إشعار لما جلسة التركيز تخلص</i></span>' +
      '<button class="om-mini" data-a="toggle-notify">' + (st.ui.notify ? 'مفعّل' : 'مقفول') + '</button></div>' +
      '</div></div>';

    h += '<div class="om-set-sec"><div class="om-set-h">الخلفية</div><div class="om-card">' +
      '<div class="om-wallprev' + (st.ui.wall === 'off' ? ' om-wallprev--off' : '') + '">' +
      (st.ui.wall === 'off' ? '' : '<img src="' + esc(wallURL()) + '" alt="">') +
      '<span class="om-wallprev-tag">' + (st.ui.wall === 'off' ? 'من غير خلفية' : st.ui.wall === 'custom' ? 'صورتك' : 'الصورة الافتراضية') + '</span></div>' +
      '<div class="om-pc-btns">' +
      '<button class="om-btn om-btn--sm' + (st.ui.wall === 'default' ? '' : ' om-btn--ghost') + '" data-a="wall-default">الافتراضية</button>' +
      '<button class="om-btn om-btn--sm om-btn--ghost" data-a="wall-pick">صورة من جهازي</button>' +
      '</div>' +
      '<div class="om-pc-btns"><button class="om-btn om-btn--sm om-btn--ghost" data-a="wall-off">شيل الخلفية</button></div>' +
      '<input type="file" accept="image/*" id="om-wallfile" class="om-hidden">' +
      '<p class="om-hint om-hint--tight">الخلفية بتظهر مخففة ورا هوم والشاشة الخطة، عشان الكلام يفضل مقروء.</p></div></div>';

    h += '<div class="om-set-sec"><div class="om-set-h">الكتاب</div><div class="om-card">' +
      '<div class="om-kv"><b>الشغال دلوقتي</b><span style="max-width:58%;text-align:left">' + esc(S.bookInfo(st.wizard).title) + '</span></div>' +
      '<div class="om-kv"><b>عدد الصفحات</b><span>' + S.ar(S.pagesMax(st.wizard)) + '</span></div>' +
      '<div class="om-kv"><b>المصدر</b><span>' + (st.wizard.bookSrc === 'pdf' ? 'ملف على جهازك' : 'الفصل المبني جوه أمنية') + '</span></div>' +
      '</div></div>';

    h += '<div class="om-set-sec"><div class="om-set-h">اختصارات</div><div class="om-card">' +
      '<button class="om-linkrow" data-a="go" data-to="weak">' + ic('chart') + '<span>نقاط الضعف</span>' + ic('chev') + '</button>' +
      '<button class="om-linkrow" data-a="go" data-to="progress">' + ic('gauge') + '<span>التقدم</span>' + ic('chev') + '</button>' +
      '<button class="om-linkrow" data-a="go" data-to="srs">' + ic('cards') + '<span>كروت النهاردة</span>' + ic('chev') + '</button>' +
      '<button class="om-linkrow" data-a="go" data-to="exam">' + ic('timer') + '<span>امتحان تجريبي</span>' + ic('chev') + '</button>' +
      '<button class="om-linkrow" data-a="go" data-to="search">' + ic('search') + '<span>بحث في الكتاب</span>' + ic('chev') + '</button>' +
      '</div></div>';

    h += '<div class="om-set-sec"><div class="om-set-h">البيانات</div><div class="om-card">' +
      '<div class="om-kv"><b>الخطة</b><span>' + (st.plan ? esc(st.plan.title) : 'مفيش') + '</span></div>' +
      '<div class="om-kv"><b>إجابات الكويز</b><span>' + S.ar(S.stats().answered) + ' سؤال</span></div>' +
      '<div class="om-kv"><b>صفحات مفهومة</b><span>' + S.ar(Object.keys(st.learned).length) + '</span></div>' +
      '<div class="om-pc-btns"><button class="om-btn om-btn--sm om-btn--ghost" data-a="reset-quiz">امسح إجابات الكويز</button></div>' +
      '</div></div>';

    h += '<div class="om-set-sec"><div class="om-set-h">عن التطبيق</div><div class="om-card">' +
      '<div class="om-kv"><b>أمنية</b><span>نسخة 3</span></div>' +
      '<div class="om-kv"><b>كتابك</b><span>' + (window.OMT && window.OMT.doc() ? esc(window.OMT.doc().name) + ' • ' + S.ar(window.OMT.pageCount()) + ' صفحة' : 'لسه مرفعتش حاجة') + '</span></div>' +
      '<div class="om-kv"><b>الشغل أوفلاين</b><span>شغال</span></div></div></div>';

    h += '<div class="om-gap-l"></div></div></div></div>';
    return h;
  }

  function wallURL() {
    if (S.state.ui.wall === 'custom' && S.state.ui.wallSrc) return S.absUrl(S.state.ui.wallSrc);
    if (window.__OMNIA_WALL_URL) return window.__OMNIA_WALL_URL;
    var base = (window.__OMNIA_ASSETS || './assets/');
    return S.absUrl(base + 'wall-default.jpg');
  }

  /* ---------------- sheets ---------------- */
  function vSheet() {
    var sh = U.nav.sheet;
    if (!sh) return '';
    var inner = '';
    if (sh.type === 'book') {
      var cur = S.bookInfo(S.state.wizard);
      inner = '<h3>المادة والكتاب</h3><p>' + (cur.kind === 'pdf' ? 'شغال على الملف اللي رفعته.' : 'الفصل اللي عندك دلوقتي في أمنية.') + '</p>';
      inner += '<label class="om-sheet-row" for="om-bookfile"><b>ارفع كتابك PDF<br><span style="font-weight:500">من جهازك، وبيتقرأ أوفلاين</span></b>' + ic('plus') + '</label>';
      S.BOOKS.forEach(function (b) {
        var on = S.state.wizard.bookSrc !== 'pdf' && S.state.wizard.book === b.id;
        inner += '<button class="om-sheet-row' + (on ? ' om-sheet-row--on' : '') + '" data-a="set-book" data-v="' + b.id + '">' +
          '<b>' + esc(b.subject) + '<br><span style="font-weight:500">' + esc(b.title) + '</span></b>' +
          '<span>' + S.ar(b.pages) + ' صفحة</span>' + (on ? ic('check') : '') + '</button>';
      });
      inner += '<p class="om-hint" style="margin-top:10px">الفصل المبني جوه أمنية هو اللي عليه الكويز وخريطة الفصل. أي كتاب ترفعه بيشتغل مع الخطة والشرح.</p>';
    } else if (sh.type === 'page') {
      inner = '<h3>اختار الصفحة</h3><p>' + S.ar((OM.book || []).length) + ' صفحة في الفصل.</p>';
      (OM.book || []).forEach(function (p) {
        inner += '<button class="om-sheet-row' + (sh.data && sh.data.sel === p.n ? ' om-sheet-row--on' : '') + '" data-a="set-page" data-v="' + p.n + '">' +
          '<b>صفحة ' + S.ar(p.n) + ' <span style="font-weight:500;direction:ltr;display:inline-block">' + esc(p.t) + '</span></b>' + ic('chev') + '</button>';
      });
    } else if (sh.type === 'node') {
      var br = null;
      (OM.map || { branches: [] }).branches.forEach(function (b) { if (b.id === sh.data.id) br = b; });
      if (br) {
        inner = '<h3>' + esc(br.label) + '</h3><p>صفحة ' + S.ar(br.page) + ' وما بعدها.</p><div class="om-node-x">';
        br.children.forEach(function (c) {
          inner += '<button data-a="node-child" data-v="' + c.id + '"><b>' + esc(c.label) + '</b><span>' + esc(c.text) + '</span>' +
            '<span style="color:var(--gold);margin-top:4px">صفحة ' + S.ar(c.page) + '</span></button>';
        });
        inner += '</div>';
      }
    } else if (sh.type === 'readpage') {
      var pg = S.pageData(sh.data.n);
      if (pg) {
        inner = '<h3>صفحة ' + S.ar(pg.n) + '</h3><p style="direction:ltr;text-align:left">' + esc(pg.t) + '</p><div class="om-card">' +
          pg.lines.map(function (l) { return '<p style="direction:ltr;text-align:left;font-size:12.5px;line-height:1.6;margin:0 0 8px;color:#D3D5DA">• ' + esc(l) + '</p>'; }).join('') +
          '</div>';
      }
    } else if (sh.type === 'mistakes') {
      var n = sh.data.n;
      var rows = (OM.quiz || []).filter(function (q) { return q.page === n && S.state.answers[q.id] != null; });
      inner = '<h3>أخطاء صفحة ' + S.ar(n) + '</h3><p>' + (rows.length ? S.ar(rows.length) + ' سؤال جاوبته من الصفحة دي.' : 'لسه مجاوبتش على أسئلة من الصفحة دي.') + '</p>';
      rows.forEach(function (q) {
        var mine = S.state.answers[q.id];
        var ok = mine === q.correct;
        inner += '<div class="om-card" style="margin-bottom:8px"><div class="om-q-text" style="font-size:13px">' + esc(q.prompt) + '</div>' +
          '<p class="om-hint" style="margin-top:6px;direction:ltr;text-align:left;color:' + (ok ? 'var(--green)' : 'var(--red)') + '">your answer: ' + esc(q.options[mine]) + '</p>' +
          (ok ? '' : '<p class="om-hint" style="direction:ltr;text-align:left;color:var(--green)">correct: ' + esc(q.options[q.correct]) + '</p>') +
          '</div>';
      });
    }
    return '<div class="om-sheetwrap" data-a="sheet-close"><div class="om-sheet" data-a="sheet-stop">' +
      '<div class="om-sheet-g"></div>' + inner + '</div></div>';
  }

  U.timer = vTimer;
  U.explain = vExplain;
  U.weak = vWeak;
  U.quizView = vQuiz;
  U.map = vMap;
  U.settings = vSettings;
  U.sheet = vSheet;
  U.startQuiz = startQuiz;
  U.quizState = function () { return quiz; };
  U.setQuiz = function (q) { quiz = q; };
  U.aiTab = function (v) { if (v !== undefined) aiTab = v; return aiTab; };
  U.aiPage = function (v) { if (v !== undefined) aiPage = v; return aiPage; };
  U.wallURL = wallURL;
  U.weakTab = function (v) { if (v !== undefined) weakTab = v; return weakTab; };
  U.clock = clock;
})();
/* أمنية — book screen (موادي + المادة) والقارئ.
   الكلام هنا منقول حرفيًا من المرجع (screens/subjects-ar.md, subject-detail-ar.md,
   book-reader-ar.md, reader-tutor-menu-ar.md). */
(function () {
  'use strict';
  var S = window.OMS;
  var T = window.OMT;
  var U = window.OMUI;
  var ic = U.ic, esc = U.esc, ltr = U.ltr;

  function rr() { if (window.Omnia) window.Omnia.render(); }
  function docName() { var d = T.doc(); return d ? String(d.name || '') : ''; }
  function subjName() { return docName().replace(/\.pdf$/i, ''); }
  function pagesWord(n) {
    if (n === 1) return 'صفحة واحدة';
    if (n === 2) return 'صفحتان';
    return S.ar(n) + ' صفحات';
  }
  function studiedSet() {
    var seen = {};
    Object.keys(S.state.marks || {}).forEach(function (k) { seen[k] = 1; });
    Object.keys(S.state.learned || {}).forEach(function (k) { seen[k] = 1; });
    return seen;
  }
  function studiedCount() { return Object.keys(studiedSet()).length; }
  function studiedPct() {
    var n = T.pageCount();
    return n ? Math.round((studiedCount() / n) * 100) : 0;
  }

  /* ---------------- reader state ---------------- */
  function rd() {
    var ui = S.state.ui;
    if (!ui.rd) ui.rd = { page: 1, zoom: 100, col: 0 };
    if (!ui.rd.page) ui.rd.page = 1;
    if (!ui.rd.zoom) ui.rd.zoom = 100;
    return ui.rd;
  }
  function rdPage() {
    var r = rd();
    var max = Math.max(1, T.pageCount());
    if (r.page > max) r.page = max;
    if (r.page < 1) r.page = 1;
    return r.page;
  }

  /* صور الصفحات في القارئ بحجم أكبر من شاشة الشرح، عشان التكبير */
  var IMG = {}, LOADING = {};
  function rdImg(n) {
    if (!T.fromPdf() || !window.OMP) return '';
    if (IMG[n]) return IMG[n];
    if (!LOADING[n]) {
      LOADING[n] = 1;
      window.OMP.pageImage(n, 1400).then(function (url) {
        IMG[n] = url; delete LOADING[n]; rr();
      })['catch'](function () { delete LOADING[n]; });
    }
    return '';
  }

  /* ---------------- صوت المعلّم المباشر (أسماء المرجع نفسها) ---------------- */
  var VOICES = ['Tina', 'Cindy', 'Liora Mira', 'Raymond', 'Zane', 'Katerina', 'Ryan', 'Mia', 'Cici',
    'Theo Calm', 'Serena', 'Maia', 'Evan', 'Qiao', 'Momo', 'Wil', 'Angel', 'Li Cassian', 'Joyner',
    'Gold', 'Jennifer', 'Aiden', 'Mione', 'Sunny', 'Dylan', 'Eric', 'Peter', 'Joseph Chen', 'Marcus',
    'Li', 'Rocky', 'Kiki', 'Sohee', 'Eliška', 'Alek', 'Arda', 'Dolce', 'Lenn', 'Ono Anna', 'Sonrisa',
    'Bodega', 'Andre', 'Radio Gol', 'Rizky', 'Roya', 'Hana', 'Jakub', 'Griet', 'Marina', 'Siiri',
    'Ingrid', 'Sigga', 'Bea', 'Chloe', 'Emilien', 'longanlingxin'];

  /* ================= موادي ================= */
  function vSubjects() {
    var d = T.doc();
    var q = String(S.state.ui.subjQ || '').trim().toLowerCase();
    var name = subjName();
    var shown = !q || name.toLowerCase().indexOf(q) >= 0;
    var h = '';
    h += '<div class="om-scroll"><div class="om-inner om-less">';
    h += '<div class="om-less-top">' +
      '<button class="om-round" data-a="back" aria-label="رجوع">' + ic('back') + '</button>' +
      '<div class="om-less-pill"><b>موادي</b><span>كل موادك وكتبك في مكان واحد</span></div>' +
      '<button class="om-round om-round--gold" data-a="go" data-to="import" aria-label="إضافة مادة">' + ic('plus') + '</button>' +
      '</div>';

    h += '<div class="om-subj-search">' + ic('search') +
      '<input id="om-subj-q" type="search" data-bind="subjq" placeholder="ابحث عن مادة أو كتاب" aria-label="ابحث عن مادة أو كتاب" value="' + esc(S.state.ui.subjQ || '') + '">' +
      '</div>';

    if (!d) {
      h += '<div class="om-hub-empty">' + ic('book') + '<span>لسه مفيش مواد. أول كتاب ترفعه بيبقى مادة، وبعدها بتفتح منها الشرح والكويز والبطاقات.</span></div>';
      h += '<div class="om-gap"></div><button class="om-btn" data-a="go" data-to="import">' + ic('plus') + 'ارفع كتاب</button>';
    } else if (!shown) {
      h += '<div class="om-hub-empty">' + ic('search') + '<span>مفيش مادة بالاسم ده.</span></div>';
    } else {
      h += '<button class="om-subj" data-a="go" data-to="subject" data-name="' + esc(name) + '">' +
        '<div class="om-subj-t"><b>' + ltr(esc(name)) + '</b><span>دكتور غير معروف</span></div>' +
        '<div class="om-subj-p"><div class="om-subj-bar"><div style="width:' + studiedPct() + '%"></div></div>' +
        '<span>' + ltr(S.ar(studiedPct()) + '%') + '</span></div>' +
        '<div class="om-subj-l">تقدم المادة</div>' +
        '</button>';
      if (S.state.ui.subjDel) {
        h += '<div class="om-confirm"><p>سيتم حذف \'' + esc(name) + '\' وجميع كتبها بشكل دائم.</p>' +
          '<div class="om-confirm-b"><button class="om-btn om-btn--sm om-btn--danger" data-a="subj-del-yes">امسح المادة</button>' +
          '<button class="om-btn om-btn--sm om-btn--ghost" data-a="subj-del-no">رجوع</button></div></div>';
      } else {
        h += '<button class="om-subj-del" data-a="subj-del" aria-label="سيتم حذف \'' + esc(name) + '\' وجميع كتبها بشكل دائم.">' + ic('trash') + '</button>';
      }
    }
    h += '<div class="om-gap-l"></div></div></div>';
    return h;
  }

  /* ================= المادة (كتب المادة) ================= */
  function vSubject() {
    var d = T.doc();
    var name = subjName();
    var n = T.pageCount();
    var pct = studiedPct();
    var h = '';
    h += '<div class="om-scroll"><div class="om-inner om-less">';
    h += '<div class="om-less-top">' +
      '<button class="om-round" data-a="back" aria-label="رجوع">' + ic('back') + '</button>' +
      '<div class="om-less-pill"><b>' + ltr(esc(name || 'مادة')) + '</b><span>الكتب والتقدم داخل هذه المادة.</span></div>' +
      '</div>';

    if (!d) {
      h += '<div class="om-hub-empty">' + ic('book') + '<span>المادة دي لسه مفيهاش كتاب. ارفع PDF أو الزق نص، وبعدها بتشتغل الموديولات.</span></div>';
      h += '<div class="om-gap"></div><button class="om-btn" data-a="go" data-to="import">' + ic('plus') + 'رفع كتاب</button>';
      h += '<div class="om-gap-l"></div></div></div>';
      return h;
    }

    h += '<div class="om-subj-meta">كتاب واحد · تاريخ الامتحان: غير معروف</div>';
    h += '<div class="om-subj-hero">' +
      '<div class="om-subj-big">' + ltr(S.ar(pct) + '%') + '</div>' +
      '<div class="om-subj-big-l">تقدم المادة</div>' +
      '<div class="om-subj-hero-bar"><div style="width:' + pct + '%"></div></div>' +
      '</div>';
    h += '<button class="om-btn om-btn--ghost om-btn--sm" data-a="go" data-to="import">' + ic('plus') + 'رفع كتاب</button>';

    h += '<div class="om-hub-sec">كتب المادة</div>';
    h += '<div class="om-bookrow">' +
      '<div class="om-bookrow-t"><b>' + ltr(esc(docName())) + '</b>' +
      '<span>' + esc(pagesWord(n)) + ' · تم تجهيز الكتاب للشات</span></div>' +
      '<button class="om-bookrow-x" data-a="subj-del" aria-label="حذف">حذف</button>' +
      '</div>';

    h += '<div class="om-hub-sec">دراستك للكتاب</div>';
    h += '<div class="om-studied"><div class="om-studied-t">' +
      ltr(S.ar(studiedCount()) + '/' + S.ar(n)) + ' صفحة تمت دراستها</div>' +
      '<div class="om-subj-bar"><div style="width:' + pct + '%"></div></div>' +
      '<div class="om-studied-p">' + ltr(S.ar(pct) + '%') + '</div></div>';

    h += '<div class="om-gap"></div>';
    h += '<div class="om-twobtn">' +
      '<button class="om-btn om-btn--ghost" data-a="go" data-to="hub">' + ic('spark') + 'افتح شات الكتاب</button>' +
      '<button class="om-btn" data-a="rd-open">' + ic('book') + 'فتح الكتاب</button>' +
      '</div>';
    h += '<div class="om-gap-l"></div></div></div>';
    return h;
  }

  /* ================= القارئ ================= */
  function vReader() {
    if (!T.doc()) {
      return '<div class="om-scroll"><div class="om-inner om-less">' +
        '<div class="om-less-top"><button class="om-round" data-a="back" aria-label="رجوع">' + ic('back') + '</button>' +
        '<div class="om-less-pill"><b>محتاج كتابك الأول</b><span>القارئ بيفتح على صفحاتك</span></div></div>' +
        '<div class="om-hub-empty">' + ic('book') + '<span>ارفع PDF أو الزق نص، وبعدها الكتاب بيتفتح هنا صفحة صفحة.</span></div>' +
        '<div class="om-gap"></div><button class="om-btn" data-a="go" data-to="import">' + ic('plus') + 'ارفع كتابك</button>' +
        '<div class="om-gap-l"></div></div></div>';
    }
    var r = rd();
    var n = rdPage();
    var total = Math.max(1, T.pageCount());
    var z = r.zoom;
    var img = rdImg(n);
    var lines = T.displayLines(n);
    var col = r.col ? ' om-rd--col' : '';

    var h = '<div class="om-rd' + col + '">';

    /* الشريط العلوي: رجوع، اسم الكتاب، 1 / 2، الصفحة السابقة/التالية */
    h += '<div class="om-rd-bar">' +
      '<button class="om-round" data-a="back" aria-label="رجوع">' + ic('back') + '</button>' +
      '<div class="om-rd-id"><b>' + ltr(esc(docName())) + '</b>' +
      '<span>' + ltr(S.ar(n) + ' / ' + S.ar(total)) + '</span></div>' +
      '<div class="om-rd-nav">' +
      '<button class="om-round om-rd-pg" data-a="rd-next"' + (n >= total ? ' disabled' : '') + ' aria-label="الصفحة التالية">' + ic('chev') + '</button>' +
      '<button class="om-round om-rd-pg" data-a="rd-prev"' + (n <= 1 ? ' disabled' : '') + ' aria-label="الصفحة السابقة">' + ic('chev', 'om-flip') + '</button>' +
      '</div>' +
      '<button class="om-round om-rd-col" data-a="rd-col" aria-label="' + (r.col ? 'افتح الشريط العلوي' : 'طي الشريط العلوي') + '">' + ic(r.col ? 'expand' : 'collapse') + '</button>' +
      '</div>';

    /* التكبير + وضع التحديد */
    h += '<div class="om-rd-zoom">' +
      '<button data-a="rd-zout"' + (z <= 60 ? ' disabled' : '') + ' aria-label="تصغير">' + ic('minus') + '</button>' +
      '<span>' + ltr(z + '%') + '</span>' +
      '<button data-a="rd-zin"' + (z >= 240 ? ' disabled' : '') + ' aria-label="تكبير">' + ic('plus') + '</button>' +
      '<button class="om-rd-crop' + (S.state.ui.pregion ? ' om-rd-crop--on' : '') + '" data-a="region-toggle" aria-label="ارسم جزء على الصفحة">' + ic('crop') + '</button>' +
      '</div>';

    /* الصفحة */
    h += '<div class="om-rd-stage">';
    if (img) {
      h += '<div class="om-rd-paper" id="om-zoomwrap" style="--z:' + (z / 100) + '">' +
        '<img id="om-zoomimg" src="' + img + '" alt="صفحة ' + S.ar(n) + '" draggable="false">' +
        '<div class="om-marq" id="om-marq" hidden></div>' +
        '</div>';
    } else if (T.fromPdf()) {
      h += '<div class="om-rd-paper om-rd-paper--wait"><span class="om-typing"><i></i><i></i><i></i></span></div>';
    } else if (lines.length) {
      h += '<div class="om-rd-paper om-rd-paper--text" id="om-zoomwrap" style="--z:' + (z / 100) + '">' +
        '<div class="om-rd-txt">' + lines.map(function (l) {
          return '<p>' + ltr(esc(l)) + '</p>';
        }).join('') + '</div>' +
        '<div class="om-marq" id="om-marq" hidden></div>' +
        '</div>';
    } else {
      h += '<div class="om-rd-paper om-rd-paper--empty">الصفحة دي مفيهاش نص مقروء.</div>';
    }
    h += '</div>';

    /* الجزء المحدد */
    if (S.state.ui.pcrop) {
      h += '<div class="om-rd-crop-c">' +
        '<div class="om-rd-crop-h">الجزء اللي اخترته</div>' +
        '<img src="' + S.state.ui.pcrop + '" alt="الجزء المحدد من الصفحة">' +
        (S.state.ui.parbusy ? '<p class="om-typing"><i></i><i></i><i></i></p>'
          : (S.state.ui.parr ? '<p class="om-less-ar">' + esc(S.state.ui.parr) + '</p>' : '')) +
        '<div class="om-crop-acts">' +
        (S.hasKey() ? '<button class="om-btn om-btn--sm" data-a="region-ask">' + ic('spark') + 'اسأل عن الجزء ده</button>' : '') +
        '<button class="om-btn om-btn--sm om-btn--ghost" data-a="region-clear">امسح التحديد</button></div>' +
        (S.hasKey() ? '' : '<p class="om-hint om-hint--tight">السؤال عن جزء محدد محتاج مفتاح Gemini، والتحديد نفسه شغال من غيره.</p>') +
        '</div>';
    }

    /* زر المعلّم المباشر */
    h += '<button class="om-rd-fab" data-a="tutor-open" aria-label="فتح خيارات المعلّم المباشر">' + ic('spark') + '</button>';
    h += '</div>';

    if (S.state.ui.rdTutor) h += tutorSheet();
    return h;
  }

  /* ================= خيارات المعلّم المباشر ================= */
  function tutorSheet() {
    var n = rdPage();
    var voice = (S.state.ai && S.state.ai.tutorVoice) || 'Tina';
    var ok = !!S.state.ai && !!S.state.ai.tutorAgree;
    var h = '<div class="om-sheetwrap" data-a="tutor-close"><div class="om-sheet om-tut" data-a="sheet-stop">' +
      '<div class="om-sheet-g"></div>' +
      '<button class="om-tut-x" data-a="tutor-close" aria-label="إغلاق خيارات المعلّم المباشر">' + ic('close') + '</button>' +
      '<div class="om-tut-k">المعلّم المباشر</div>' +
      '<div class="om-tut-t">نذاكر سوا</div>' +
      '<div class="om-tut-s">' + ltr(esc(docName())) + ' · ص ' + ltr(S.ar(n)) + '</div>' +

      '<div class="om-tut-row">' +
      '<span class="om-tut-i">' + ic('book') + '</span>' +
      '<div class="om-tut-rowt"><b>الصفحة الحالية</b><span>سيستخدم المعلّم الصفحة الظاهرة كسياق.</span></div>' +
      '<span class="om-tut-ok">' + ic('check') + '</span>' +
      '</div>' +

      '<div class="om-tut-row">' +
      '<span class="om-tut-i">' + ic('volume') + '</span>' +
      '<div class="om-tut-rowt"><b>الصوت</b><span>' + esc(voice) + '</span></div>' +
      '</div>' +
      '<div class="om-tut-voices">' + VOICES.map(function (v) {
        return '<button class="om-tut-v' + (v === voice ? ' om-tut-v--on' : '') + '" data-a="tutor-voice" data-v="' + esc(v) + '">' + esc(v) + '</button>';
      }).join('') + '</div>' +

      '<p class="om-tut-note">المعلّم المباشر بيستخدم رصيد ذكاء اصطناعي واحد لكل دقيقة تبدأ، مع التقريب لأعلى، وبحد أقصى 15 دقيقة للجلسة. موافقة التسجيل مش بتغيّر الخصم.</p>' +

      '<label class="om-tut-chk"><input type="checkbox" data-bind="tutoragree"' + (ok ? ' checked' : '') + '>' +
      '<span>موافق تحفظ صوت المعلّم والنصّين لجلسة المذاكرة دي.</span></label>' +

      '<button class="om-btn om-tut-start" data-a="tutor-start">' + ic('volume') + 'ابدأ المعلّم المباشر</button>' +
      '<button class="om-tut-saved" data-a="tutor-saved">' + ic('star') + 'المقاطع المحفوظة</button>' +

      (S.state.ui.tutorMsg ? '<p class="om-tut-msg">' + esc(S.state.ui.tutorMsg) + '</p>' +
        '<button class="om-btn om-btn--sm om-btn--ghost" data-a="go" data-to="lesson">' + ic('bulb') + 'افتح الشرح المكتوب</button>' : '') +
      '</div></div>';
    return h;
  }

  /* ================= actions ================= */
  function setPage(n) {
    var r = rd();
    var max = Math.max(1, T.pageCount());
    r.page = Math.max(1, Math.min(max, n));
    S.save();
    rr();
  }

  function act(name, v, el) {
    switch (name) {
      case 'rd-open':
        rd().page = rdPage();
        S.state.ui.rdTutor = 0;
        S.save();
        if (window.Omnia) window.Omnia.go('reader');
        return true;
      case 'rd-prev': setPage(rdPage() - 1); return true;
      case 'rd-next': setPage(rdPage() + 1); return true;
      case 'rd-zin': rd().zoom = Math.min(240, rd().zoom + 20); S.save(); rr(); return true;
      case 'rd-zout': rd().zoom = Math.max(60, rd().zoom - 20); S.save(); rr(); return true;
      case 'rd-col': rd().col = rd().col ? 0 : 1; S.save(); rr(); return true;

      case 'subj-del':
        S.state.ui.subjDel = 1;
        S.save(); rr(); return true;
      case 'subj-del-no':
        S.state.ui.subjDel = 0;
        S.save(); rr(); return true;
      case 'subj-del-yes':
        S.state.ui.subjDel = 0;
        S.state.doc = null;
        S.state.marks = {};
        S.state.learned = {};
        S.state.answers = {};
        S.save();
        if (window.OMP && window.OMP.forget) { try { window.OMP.forget(); } catch (e) {} }
        if (window.Omnia) window.Omnia.go('subjects');
        return true;

      case 'tutor-open':
        S.state.ui.rdTutor = 1;
        S.state.ui.tutorMsg = '';
        S.save(); rr(); return true;
      case 'tutor-close':
        S.state.ui.rdTutor = 0;
        S.state.ui.tutorMsg = '';
        S.save(); rr(); return true;
      case 'tutor-voice':
        if (!S.state.ai) S.state.ai = {};
        S.state.ai.tutorVoice = v || '';
        S.save(); rr(); return true;
      case 'tutor-start':
        /* الجلسة الصوتية المباشرة لسه مش مبنية: بنقولها بالعربي بدل ما نعمل حاجة شكلها شغالة */
        S.state.ui.tutorMsg = 'المعلّم المباشر محتاج اتصال صوتي مباشر، وده لسه مش مبني في النسخة دي. الشرح المكتوب من الصفحة شغال عادي.';
        S.save(); rr(); return true;
      case 'tutor-saved':
        S.state.ui.tutorMsg = 'مفيش مقاطع محفوظة لسه — المقاطع بتتحفظ لما تخلص جلسة معلّم مباشر.';
        S.save(); rr(); return true;
    }
    return false;
  }

  function view(p) {
    if (p === 'reader') return vReader();
    if (p === 'subjects') return vSubjects();
    if (p === 'subject') return vSubject();
    return null;
  }

  window.OMBOOK = { view: view, act: act };
  U.reader = vReader;
  U.subjects = vSubjects;
  U.subject = vSubject;
})();
/* أمنية — AI workspace: hub, import, lesson, summary, quiz, solve, flashcards, mind map, weak points */
(function () {
  'use strict';
  var S = window.OMS;
  var T = window.OMT;
  var U = window.OMUI;
  var ic = U.ic, esc = U.esc, ltr = U.ltr, pgs = U.pgs, ring = U.ring;

  /* ---------------- saved runs + shared bits ---------------- */
  var RUN_LABEL = { explain: 'شرح صفحة', summary: 'ملخص', quiz: 'كويز', flash: 'فلاش كاردز', exam: 'امتحان', solve: 'حلّ سؤال' };
  var delPending = null;
  function runWhen(at) {
    var d = new Date(at || Date.now());
    var iso = d.getFullYear() + '-' + S.pad(d.getMonth() + 1) + '-' + S.pad(d.getDate());
    var hm = S.pad(d.getHours()) + ':' + S.pad(d.getMinutes());
    if (iso === S.todayISO()) return 'النهاردة ' + hm;
    return S.fmtDateShort(iso) + ' ' + hm;
  }
  function renderSafe() { if (window.Omnia) window.Omnia.render(); }
  function copyHint() {
    var c = S.state.ui.copied;
    if (c === 1) return '<p class="om-hint om-hint--tight">اتنسخ. الصقه في أي مكان.</p>';
    if (c === 0) return '<p class="om-hint om-hint--tight">المتصفح منع النسخ. اضغط الزرار تاني.</p>';
    return '';
  }
  function srcChips(pages, label) {
    var list = [];
    (pages || []).forEach(function (n) { if (n && list.indexOf(n) < 0) list.push(n); });
    if (!list.length) return '';
    return '<span class="om-srcrow">' + ic('book') + (label ? '<i>' + esc(label) + '</i>' : '') +
      list.slice(0, 6).map(function (n) { return '<span class="om-srcchip">صفحة ' + S.ar(n) + '</span>'; }).join('') + '</span>';
  }

  /* ---------------- shared bits ---------------- */
  function noKeyLine(what) {
    var ks0 = S.keyState();
    if (ks0 === 'ok' || ks0 === 'unknown') return '';
    var ks = S.keyState();
    var msg = (ks === 'bad' || ks === 'busy')
      ? 'المفتاح اللي في الإعدادات مش شغال دلوقتي، فـ' + esc(what) + ' متوقف. باقي الصفحة شغال عادي.'
      : esc(what) + ' محتاج مفتاح Gemini — باقي الصفحة شغال عادي.';
    return '<div class="om-keyline">' + ic('key') + '<span>' + msg + '</span>' +
      '<button class="om-keyline-b" data-a="go" data-to="settings">الإعدادات</button></div>';
  }
  function headPill(back, title, chip) {
    return '<div class="om-less-top">' +
      '<button class="om-round" data-a="back" aria-label="رجوع">' + ic('back') + '</button>' +
      '<div class="om-less-pill"><b>' + esc(title) + '</b>' + (chip ? '<span>' + chip + '</span>' : '') + '</div></div>';
  }
  function planSession() {
    var max = Math.max(1, T.pageCount());
    var p = S.state.plan;
    var s = p ? S.nextSession(p) : null;
    if (s) return s;
    var w = S.state.wizard;
    var pages = S.selectedPages(w);
    return { i: 1, from: pages[0] || 1, to: pages[pages.length - 1] || max, len: 25, gap: 0 };
  }
  function noDoc() {
    return '<div class="om-scroll"><div class="om-inner om-less">' +
      headPill(1, 'محتاج كتابك الأول', '') +
      '<div class="om-hub-empty">' + ic('book') + '<span>ارفع PDF أو الزق نص، وبعدها كل الموديولات بتشتغل من صفحاتك.</span></div>' +
      '<div class="om-gap"></div><button class="om-btn" data-a="go" data-to="import">' + ic('plus') + 'ارفع كتابك</button>' +
      '<div class="om-gap-l"></div></div></div>';
  }

  /* ---------------- page text / image ---------------- */
  function linesOf(n) { return T.lines(n); }
  function titleOf(n) {
    var p = T.pageObj(n);
    if (!p) return 'صفحة ' + n;
    var l = p.lines.filter(function (x) { return x && x.length > 2; })[0] || '';
    return l ? l.slice(0, 80) : 'صفحة ' + n;
  }
  function pageImg(n) {
    if (!T.fromPdf() || !window.OMP) return '';
    if (IMG[n]) return IMG[n];
    if (!IMGL[n]) {
      IMGL[n] = 1;
      window.OMP.pageImage(n, 900).then(function (url) {
        IMG[n] = url; delete IMGL[n];
        if (document.querySelector('.om-less') && window.Omnia) window.Omnia.render();
      })['catch'](function () { delete IMGL[n]; });
    }
    return '';
  }
  var IMG = {}, IMGL = {};
  function termChips(line) {
    var t = T.termsInLine(line);
    if (!t.length) return '';
    return '<div class="om-termrow">' + t.map(function (x) {
      return '<span class="om-term">' + ltr(esc(T.cap(x))) + '</span>';
    }).join('') + '</div>';
  }

  /* ================= hub ================= */
  /* كروت مساحة الذكاء زي ما هي في المرجع بالظبط، وبنفس ترتيبه:
     خمس موديولات، وبعدهم الخريطة الذهنية ونقاط الضعف. التقدم مش هنا في المرجع. */
  var MODULES = [
    { id: 'lesson', ic: 'bulb', t: 'شرح', d: 'شرح تفصيلي من الكتاب', page: 'lesson' },
    { id: 'summary', ic: 'layers', t: 'ملخص', d: 'تلخيص مرتب بالمصادر', page: 'm-summary' },
    { id: 'quiz', ic: 'target', t: 'اختباري', d: 'كويز تفاعلي مع تصحيح', page: 'm-quiz' },
    { id: 'solve', ic: 'page', t: 'مقالي', d: 'أسئلة متوقعة بإجابات نموذجية', page: 'm-essay' },
    { id: 'flash', ic: 'cards', t: 'فلاش كارد', d: 'بطاقات مراجعة جاهزة', page: 'm-flash' },
    { id: 'map', ic: 'map', t: 'خريطة ذهنية', d: 'حوّل محتوى كتابك إلى أفكار مترابطة', page: 'm-map' },
    { id: 'weak', ic: 'chart', t: 'نقاط الضعف', d: 'تحليل أخطائك الأخيرة', page: 'weak' }
  ];

  function vHub() {
    var d = T.doc();
    var plan = S.state.plan;
    var ps = plan ? S.planStats(plan) : null;
    var g = S.state.growth || { sessions: 0 };
    var hist = S.state.hist || [];
    var h = '';

    h += '<div class="om-scroll"><div class="om-inner om-hub">';
    h += '<div class="om-hub-top"><div class="om-hub-brand"><span class="om-mark">' + ic('moon') + '</span>' +
      '<div><b>مساحة الذكاء</b><span>كل حاجة من كتابك في مكان واحد</span></div></div>' +
      '<div class="om-hub-acts">' +
      '<button class="om-iconbtn" data-a="go" data-to="settings" aria-label="الإعدادات">' + ic('gear') + '</button>' +
      '<button class="om-round" data-a="back" aria-label="رجوع">' + ic('back') + '</button></div></div>';

    /* the book itself */
    if (!d) {
      h += '<button class="om-doccard om-doccard--empty" data-a="go" data-to="import">' +
        '<span class="om-doccard-i">' + ic('plus') + '</span>' +
        '<span class="om-doccard-t"><b>لسه مفيش كتاب</b><span>ارفع PDF أو الزق نص، والموديولات السبعة بتشتغل عليه</span></span>' +
        '<span class="om-mod-c">' + ic('chev') + '</span></button>';
    } else {
      var studied = {};
      Object.keys(S.state.marks || {}).forEach(function (k2) { studied[k2] = 1; });
      Object.keys(S.state.learned || {}).forEach(function (k3) { studied[k3] = 1; });
      var nStudied = Object.keys(studied).length;
      var pctStudied = Math.round((nStudied / Math.max(1, T.pageCount())) * 100);
      h += '<div class="om-bookcard">' +
        '<div class="om-bookcard-t"><span class="om-bookcard-i">' + ic('book') + '</span>' +
        '<div class="om-bookcard-n"><b>' + ltr(esc(d.name)) + '</b>' +
        '<span>تمت دراسة ' + ltr(S.ar(pctStudied) + '%') + ' من الكتاب · ' + ltr(S.ar(nStudied) + '/' + S.ar(T.pageCount())) + ' صفحة تمت دراستها</span></div></div>' +
        '<div class="om-bookcard-b"><div class="om-bookcard-bar"><div style="width:' + pctStudied + '%"></div></div></div>' +
        '<div class="om-bookcard-a">' +
        '<button class="om-btn om-btn--sm om-btn--ghost" data-a="go" data-to="import">' + ic('plus') + 'إضافة ملزمة</button>' +
        '<button class="om-btn om-btn--sm" data-a="rd-open">' + ic('book') + 'عرض الكتاب</button>' +
        '</div></div>';
    }

    if (d && window.OMSRS && window.OMSRS.arabicOnly()) {
      h += '<div class="om-note om-note--err">الكتاب ده عربي، وقراية العربي لسه مش مضبوطة: النص بيطلع حروف مقلوبة، فالموديولات مش هتطلع منه حاجة. جرّب كتاب إنجليزي، أو استنى لما أظبط العربي.</div>';
    }
    h += '<h2 class="om-hub-q">ماذا تريد أن تفعل؟</h2>';
    if (!d) h += '<p class="om-hub-note">كل واحدة بتفتح على طول أول ما ترفع كتابك.</p>';
    h += '<div class="om-mods">';
    MODULES.forEach(function (m, i) {
      h += '<button class="om-mod' + (i === 0 ? ' om-mod--on' : '') + (d ? '' : ' om-mod--wait') + '" data-a="hub-open" data-v="' + m.id + '">' +
        '<span class="om-mod-i">' + ic(m.ic) + '</span>' +
        '<span class="om-mod-t"><b>' + esc(m.t) + '</b><span>' + esc(m.d) + '</span></span>' +
        '<span class="om-mod-c">' + ic('chev') + '</span></button>';
    });
    h += '</div>';

    h += '<div class="om-hub-sec om-hub-sec--row"><span>جلساتك السابقة</span>' +
      '<button class="om-hub-new" data-a="go" data-to="lesson">' + ic('plus') + 'شات جديد</button></div>';
    var runs = S.listRuns();
    if (!runs.length && !hist.length) {
      h += '<div class="om-hub-empty">' + ic('clock') + '<span>أول ما تشرح صفحة أو تخلص كويز أو ملخص، الجلسة بتتحفظ هنا وترجع لها وقت ما تحب.</span></div>';
    } else {
      runs.slice(0, 6).forEach(function (r) {
        var lab = RUN_LABEL[r.type] || 'جلسة';
        var sub = r.page ? 'صفحة ' + S.ar(r.page) : (r.from ? 'صفحات ' + S.ar(r.from) + '–' + S.ar(r.to) : '');
        var extra = '';
        if (r.meta && (r.type === 'quiz' || r.type === 'exam' || r.type === 'flash')) {
          extra = r.meta.total ? ' • ' + U.numPair(S.ar(r.meta.right), 'من', S.ar(r.meta.total)) : '';
        }
        h += '<div class="om-run">' +
          '<button class="om-run-m" data-a="run-open" data-v="' + esc(r.id) + '">' +
          '<b>' + esc(lab) + '</b>' +
          '<span>' + esc(runWhen(r.at)) + (sub ? ' · ' + sub : '') + extra + '</span>' +
          '</button>' +
          (delPending === r.id
            ? '<button class="om-run-d om-run-d--on" data-a="run-del" data-v="' + esc(r.id) + '">متأكد؟</button>'
            : '<button class="om-run-d" data-a="run-del-ask" data-v="' + esc(r.id) + '" aria-label="امسح الجلسة">' + ic('trash') + '</button>') +
          '</div>';
      });
      hist.slice().reverse().slice(0, 3).forEach(function (x) {
        h += '<button class="om-hist om-hist--btn" data-a="hist-open" data-v="' + esc(x.mod || 'lesson') + '">' +
          '<div class="om-hist-t"><b>' + esc(x.t) + '</b><span>' + esc(x.k) + '</span></div>' +
          '<div class="om-hist-m">' + ltr(esc(x.d)) + (x.n ? ' • ' + S.ar(x.n) + ' صفحة' : '') + ' • اضغط تكمّل</div></button>';
      });
    }
    h += '<div class="om-gap-l"></div></div></div>';
    return h;
  }

  /* ================= import ================= */
  function vImport() {
    var d = T.doc();
    var busy = S.state.ui && S.state.ui.busy === 'pdf';
    var err = (S.state.ui && S.state.ui.pdfErr) || '';
    var h = '';
    h += '<div class="om-scroll"><div class="om-inner om-less">';
    h += headPill(1, 'كتابك', d ? S.ar(T.pageCount()) + ' صفحة' : '');
    h += '<p class="om-hint om-hint--tight" style="margin:0 2px 14px">أمنية مبتحطش أي محتوى دراسة من عندها. اللي بترفعه إنت هو اللي بتشتغل عليه، وبيتحفظ على جهازك.</p>';

    if (d) {
      var readCount = d.readable || T.pageCount();
      h += '<div class="om-doccard"><span class="om-doccard-i">' + ic('book') + '</span>' +
        '<span class="om-doccard-t"><b>' + ltr(esc(d.name)) + '</b><span>' +
        (readCount < T.pageCount() ? U.numPair(S.ar(readCount) + ' صفحة فيها نص', 'من', S.ar(T.pageCount())) : S.ar(readCount) + ' صفحة فيها نص') + ' • ' +
        S.ar(T.terms().length) + ' مصطلح • ' + S.ar(d.lines || 0) + ' سطر</span></span></div>' +
        '<div class="om-gap"></div>';
    }

    h += '<div class="om-card" style="padding:16px">';
    h += '<div class="om-card-t">' + ic('plus') + 'ارفع PDF</div>';
    h += '<p class="om-hint" style="margin-top:4px">بيتقرأ على جهازك، وبيعمل صفحة صفحة بصورتها ونصها.</p>';
    h += '<div style="margin-top:12px"><label class="om-btn om-btn--sm om-filebtn" for="om-bookfile"' + (busy ? ' aria-disabled="true"' : '') + '>' +
      ic('plus') + (busy ? 'بقرأ الملف…' : 'اختار ملف PDF') + '</label></div>';
    h += '</div>';

    h += '<div class="om-card" style="padding:16px">';
    h += '<div class="om-card-t">' + ic('edit') + 'أو الزق نص</div>';
    h += '<p class="om-hint" style="margin-top:4px">لو معاك نص المحاضرة جاهز، الزقه هنا وكل سطر بيتحول لمحتوى تقدر تذاكره.</p>';
    h += '<textarea id="om-paste" rows="5" dir="auto" data-bind="docpaste" placeholder="الزق النص هنا…" style="margin-top:10px;width:100%;background:rgba(255,255,255,.04);border:1px solid var(--line);border-radius:14px;padding:12px;color:var(--ink);font-size:13px;line-height:1.7;resize:vertical">' + esc(S.state.ui.paste || '') + '</textarea>';
    h += '<div style="margin-top:10px"><button class="om-btn om-btn--sm' + (S.state.ui.paste ? '' : ' om-btn--ghost') + '" data-a="doc-save">' + ic('check') + 'استخدم النص</button></div>';
    h += '</div>';

    if (busy === 'vision') {
      h += '<div class="om-ai-card"><span class="om-typing"><i></i><i></i><i></i></span><p class="om-hint" style="margin-top:8px">بقرا الصفحات بالصور… ' +
        S.ar(S.state.ui.visionN || 0) + ' / ' + S.ar(S.state.ui.visionTotal || 0) + '</p></div>';
    } else if (busy) {
      h += '<div class="om-ai-card"><span class="om-typing"><i></i><i></i><i></i></span><p class="om-hint" style="margin-top:8px">بستخرج نص كل صفحة…</p></div>';
    }
    if (err) h += '<div class="om-note om-note--err">' + ic('alert') + '<span>' + esc(err) + '</span></div>';
    if (S.state.ui.pdfScan && !busy) {
      h += '<div class="om-note">' + ic('key') + '<span>الصفحات دي صور، فمفيش نص جوه الملف. ' +
        (S.hasKey() ? 'أقدر أقراها بالصور وأستخرج النص.' : 'صوّر الصفحة بالكاميرا وارفعها، أو ضيف مفتاح Gemini وأنا أقراها بالصور.') +
        '</span></div>';
      if (S.hasKey()) {
        h += '<div class="om-gap"></div><button class="om-btn" data-a="pdf-vision">' + ic('spark') + 'اقراها بالصور بالذكاء</button>';
      }
    }
    if (d) h += '<div class="om-gap"></div><button class="om-btn om-btn--ghost om-btn--flat" data-a="doc-clear">' + ic('trash') + 'امسح الكتاب ده</button>';
    h += '<div class="om-gap-l"></div></div></div>';
    return h;
  }

  /* ================= lesson: interleaved explanation ================= */
  function lessonState() {
    if (!S.state.lesson) S.state.lesson = { page: 0, ai: {}, qa: [], busy: false };
    return S.state.lesson;
  }

  function vLesson() {
    if (!T.doc()) return noDoc();
    var s = planSession();
    var max = Math.max(1, T.pageCount());
    var pages = S.range(Math.max(1, Math.min(s.from, max)), Math.max(1, Math.min(s.to, max)));
    var L = lessonState();
    var pn = L.page && pages.indexOf(L.page) >= 0 ? L.page : pages[0];
    var lines = T.displayLines(pn);
    var img = pageImg(pn);
    var ai = (L.ai && L.ai[pn]) || null;
    var h = '';

    h += '<div class="om-scroll"><div class="om-inner om-less">';
    h += headPill(1, 'شرح تفصيلي', 'جلسة ' + S.ar(s.i));
    if (S.state.ui.sources !== 0) h += '<div class="om-less-from"><span>بتقرأ من صفحة</span> <b>' + ltr(S.ar(pn)) + '</b></div>';
    h += '<div class="om-less-bar"><div class="om-less-fill" style="width:' + Math.round(((pages.indexOf(pn) + 1) / pages.length) * 100) + '%"></div></div>';

    if (!S.hasKey()) h += noKeyLine('الشرح بالعربي سطر بسطر');

    h += '<div class="om-pgsec-h">صفحة ' + S.ar(pn) + '</div>';
    if (lines.length) {
      h += '<div class="om-line-acts">' + ((window.OMSTUDY && OMSTUDY.voiceBar) ? OMSTUDY.voiceBar(pn) : '') + '</div>';
      if (window.OMSTUDY && OMSTUDY.voiceNote && OMSTUDY.voiceNote()) h += OMSTUDY.voiceNote();
    }
    if (img) {
      var zz = zoomPct();
      h += '<div class="om-zoom-b">' +
        '<button class="om-mini" data-a="zoom-out"' + (zz <= 80 ? ' disabled' : '') + ' aria-label="صغّر">' + ic('minus') + '</button>' +
        '<span class="om-zoom-v">' + ltr(S.ar(zz) + '%') + '</span>' +
        '<button class="om-mini" data-a="zoom-in"' + (zz >= 240 ? ' disabled' : '') + ' aria-label="كبّر">' + ic('plus') + '</button>' +
        '<button class="om-mini' + (S.state.ui.pregion ? ' om-mini--on' : '') + '" data-a="region-toggle">' + ic('crop') + 'حدد جزء</button>' +
        '</div>';
      h += '<div class="om-pageimg om-pageimg--zoom' + (S.state.ui.pregion ? ' om-pageimg--sel' : '') + '" id="om-zoomwrap" style="--z:' + (zz / 100) + '">' +
        '<img id="om-zoomimg" src="' + img + '" alt="صفحة ' + S.ar(pn) + '" draggable="false">' +
        '<div class="om-marq" id="om-marq" hidden></div></div>';
    } else {
      if (T.fromPdf()) h += '<div class="om-pageimg om-pageimg--load"><span class="om-typing"><i></i><i></i><i></i></span></div>';
      h += '<h2 class="om-less-title">' + ltr(esc(titleOf(pn))) + '</h2>';
    }

    if (S.state.ui.pcrop) {
      h += '<div class="om-card om-cropcard"><div class="om-card-t">الجزء اللي اخترته</div>' +
        '<img class="om-cropimg" src="' + S.state.ui.pcrop + '" alt="الجزء المحدد من الصفحة">';
      if (S.state.ui.parbusy) h += '<p class="om-typing"><i></i><i></i><i></i></p>';
      else if (S.state.ui.parr) h += '<p class="om-less-ar">' + esc(S.state.ui.parr) + '</p>';
      h += '<div class="om-crop-acts">' +
        (S.hasKey() ? '<button class="om-btn om-btn--sm" data-a="region-ask">' + ic('spark') + 'اسأل عن الجزء ده</button>' : '') +
        '<button class="om-btn om-btn--sm om-btn--ghost" data-a="region-clear">امسح التحديد</button></div>';
      if (!S.hasKey()) h += '<p class="om-hint om-hint--tight">السؤال عن جزء محدد محتاج مفتاح Gemini، والتحديد نفسه شغال من غيره.</p>';
      h += '</div>';
    }

    if (!lines.length) {
      h += '<div class="om-hub-empty">' + ic('alert') + '<span>مفيش أسئلة لسه: النص اللي رفعته مفيهوش جمل كاملة فيها مصطلح أو رقم يتسأل عليه. الأسئلة بتتصنع من جمل الشرح، فلو الصفحة كلها عناوين أو سطور مقطوعة هتطلع فاضية.</span></div>';
    }

    if (lines.length) h += '<h3 class="om-pgnum">1. شرح سطر بسطر</h3>';

    var RS = window.OMSRS;
    lines.forEach(function (line, i) {
      var gl = ai ? ai[String(i)] : '';
      var on = RS ? RS.isSaved(pn, line) : false;
      h += '<div class="om-less-b">' +
        '<p class="om-less-en">' + ltr(esc(line)) + '</p>' +
        '<div class="om-line-acts">' +
        '<button class="om-mini' + (on ? ' om-mini--on' : '') + '" data-a="line-save" data-v="' + pn + ':' + i + '">' + ic('star') + (on ? 'محفوظ' : 'احفظ السطر') + '</button>' +
        '</div>' +
        (gl ? '<p class="om-less-ar">' + esc(gl) + '</p>' : termChips(line) +
          '<p class="om-less-ar om-less-ar--wait"><i>الشرح بالعربي</i><span>محتاج مفتاح Gemini — تقدر تقرا الصفحة وتسمعها عادي.</span></p>') +
        '</div>';
    });

    if (L.full && L.full[pn] && window.OMEXP) {
      h += '<div class="om-pgsec-h">الشرح الكامل</div>';
      h += window.OMEXP.render(L.full[pn]);
    } else if (lines.length) {
      h += '<button class="om-btn om-btn--sm" data-a="lesson-full"' + (L.fullBusy ? ' disabled' : '') + '>' + ic('spark') + 'اشرح الصفحة كاملة (٧ أقسام)</button>';
    }
    if (L.fullBusy) {
      h += '<div class="om-less-b"><span class="om-typing"><i></i><i></i><i></i></span>' +
        '<p class="om-hint om-hint--tight">بجهّز الشرح الكامل من الصفحة… ممكن ياخد نص دقيقة.</p></div>';
    }
    if (L.fullErr) {
      h += '<div class="om-hub-empty">' + ic('alert') + '<span>' + esc(L.fullErr) + '</span></div>';
    }
    var rq = S.state.ai && S.state.ai.lastReq;
    if (rq && rq.kind === 'explanation') {
      h += '<details class="om-req"><summary>الطلب اللي اتبعت للموديل</summary>' +
        '<div class="om-req-m">' + ltr(esc(rq.model || '')) + ' · صفحة ' + ltr(S.ar(rq.page)) +
        ' · ' + ltr(String(rq.chars || 0)) + ' حرف</div>' +
        '<pre class="om-req-p" dir="rtl">' + esc(rq.prompt || '') + '</pre>' +
        '<pre class="om-req-p" dir="ltr">' + esc(rq.pages || '') + '</pre></details>';
    }
    if (L.busy) h += '<div class="om-less-b"><span class="om-typing"><i></i><i></i><i></i></span></div>';
    if (S.hasKey() && !ai && lines.length) {
      h += '<button class="om-btn om-btn--ghost om-btn--sm" data-a="lesson-ai">' + ic('spark') + 'اشرح الصفحة دي بالعربي</button>';
    }
    if (ai && Object.keys(ai).length) {
      h += '<button class="om-btn om-btn--ghost om-btn--sm" data-a="task-add" data-v="' + pn + '">' + ic('plus') + 'حوّل الشرح ده لمهمة في خطتك</button>';
      if (S.state.ui.taskSaved) h += '<p class="om-hint om-hint--tight">المهمة اتحفظت في خطتك.</p>';
    }

    (L.qa || []).forEach(function (x) {
      h += '<div class="om-less-qa"><b>' + esc(x.q) + '</b><p>' + esc(x.a) + '</p>' +
        (x.page ? srcChips([x.page], 'من صفحاتك') : '') + '</div>';
    });

    /* key points of the page: the terms it defines */
    var keys = [];
    lines.forEach(function (line) {
      T.termsInLine(line).forEach(function (t) { if (keys.indexOf(t) < 0) keys.push(t); });
    });
    if (keys.length) {
      h += '<h3 class="om-pgnum">2. النقط الرئيسية</h3>';
      h += '<div class="om-keylist">' + keys.slice(0, 8).map(function (t) {
        return '<div class="om-keyrow">' + ic('check') + '<span>' + ltr(esc(T.cap(t))) + '</span></div>';
      }).join('') + '</div>';
    }

    h += '<div class="om-chips">';
    pages.forEach(function (n) {
      h += '<button class="om-chip-p' + (n === pn ? ' on' : '') + '" data-a="lesson-page" data-v="' + n + '">صفحة ' + S.ar(n) + '</button>';
    });
    if (pages[pages.length - 1] !== pn) {
      h += '<button class="om-chip-p" data-a="lesson-jump">آخر صفحة ↓</button>';
    }
    h += '</div>';
    h += '<div class="om-gap-l"></div></div></div>';

    var lastPage = pages[pages.length - 1];
    h += '<div class="om-sugg">' +
      (pn < lastPage ? '<button class="om-sugg-b" data-a="lesson-next">اشرح الصفحة اللي بعدها</button>' : '') +
      '<button class="om-sugg-b" data-a="go" data-to="summary">لخّص الصفحة دي</button>' +
      '<button class="om-sugg-b" data-a="quiz-page" data-v="' + pn + '">امتحني في الصفحة دي</button>' +
      '</div>';
    h += '<div class="om-prompt"><div class="om-prompt-f">' +
      '<textarea id="om-less-input" rows="1" dir="auto" placeholder="اسأل عن الشرح…"></textarea>' +
      '<button class="om-send" data-a="lesson-ask" aria-label="ابعت">' + ic('plus') + '</button>' +
      '</div><div class="om-prompt-h">الشرح من كتابك، وكل إجابة معاها رقم صفحتها.</div></div>';
    return h;
  }

  /* ================= summary ================= */
  function sumState() {
    var s = planSession();
    if (!S.state.summary) S.state.summary = { from: s.from, to: s.to, text: '', page: 0, busy: false, err: '' };
    var max = Math.max(1, T.pageCount());
    var st = S.state.summary;
    if (st.from > max) { st.from = 1; st.to = max; }
    if (st.to > max) st.to = max;
    return st;
  }
  function localSummary(from, to) { return T.summaryFor(from, to); }
  function vSummary() {
    if (!T.doc()) return noDoc();
    var st = sumState();
    var max = Math.max(1, T.pageCount());
    var rows = localSummary(st.from, st.to);
    var h = '';
    h += '<div class="om-scroll"><div class="om-inner om-less">';
    h += headPill(1, 'ملخص', S.ar(rows.length) + ' صفحة');
    if (!S.hasKey()) h += noKeyLine('الملخص المكتوب');

    h += '<div class="om-range">' +
      '<label class="om-range-f"><span>من صفحة</span><input type="number" min="1" max="' + max + '" value="' + st.from + '" data-bind="sumfrom"></label>' +
      '<label class="om-range-f"><span>لـ صفحة</span><input type="number" min="1" max="' + max + '" value="' + st.to + '" data-bind="sumto"></label>' +
      '</div>';

    h += '<div class="om-sum-card">';
    h += '<div class="om-sum-h">' + ic('layers') + '<b>ملخص الصفحات</b></div>';
    rows.forEach(function (r) {
      h += '<div class="om-sum-row"><div class="om-sum-n">' + ltr(S.ar(r.n)) + '</div>' +
        '<div class="om-sum-t"><b>' + ltr(esc(r.t)) + '</b>' +
        r.lines.map(function (l) { return '<span>' + ltr(esc(l)) + '</span>'; }).join('') + '</div></div>';
    });
    if (!rows.length) h += '<p class="om-hint">الصفحات دي مفيهاش نص كفاية. وسّع المدى.</p>';
    h += '<div class="om-sum-src">' + ic('book') + '<span>من صفحات كتابك: ' + rows.map(function (r) { return 'صفحة ' + S.ar(r.n); }).join(' • ') + '</span></div>';
    h += '</div>';

    if (st.text) {
      h += '<div class="om-ai-card"><div class="om-ai-h">' + ic('spark') + '<b>ملخص مكتوب</b></div>' +
        '<p class="om-ai-t">' + esc(st.text) + '</p>' +
        srcChips(st.page ? [st.page] : rows.map(function (r) { return r.n; }), 'من صفحاتك') + '</div>';
    }
    if (st.busy) h += '<div class="om-ai-card"><span class="om-typing"><i></i><i></i><i></i></span></div>';
    if (st.err) h += '<div class="om-note om-note--err">' + ic('alert') + '<span>' + esc(st.err) + '</span></div>';

    h += '<div class="om-gap-l"></div></div></div>';
    h += '<div class="om-bar"><button class="om-btn" data-a="sum-ai">' + ic('spark') + 'لخّص بالذكاء الاصطناعي</button></div>';
    return h;
  }

  /* ================= solve: essay question + model answer from his text ================= */
  function solveState() {
    if (!S.state.solve) S.state.solve = { q: '', text: '', page: 0, busy: false, err: '', local: null, term: '', answer: null };
    return S.state.solve;
  }
  function bestSentences(q, max) {
    var words = String(q || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(function (x) { return x.length > 3; });
    var hits = [];
    T.pages().forEach(function (p) {
      p.lines.forEach(function (l) {
        var low = String(l).toLowerCase(), sc = 0;
        words.forEach(function (w) { if (low.indexOf(w) >= 0) sc++; });
        if (sc > 0) hits.push({ n: p.n, l: l, sc: sc });
      });
    });
    hits.sort(function (a, b) { return b.sc - a.sc; });
    return hits.slice(0, max || 3);
  }
  function vSolve() {
    if (!T.doc()) return noDoc();
    var st = solveState();
    var set = T.solveSet();
    var h = '';
    h += '<div class="om-scroll"><div class="om-inner om-less">';
    h += headPill(1, 'حلّ سؤال', set.length ? S.ar(set.length) + ' سؤال' : '');
    if (!S.hasKey()) h += noKeyLine('الإجابة بالعربي');

    if (!set.length) {
      h += '<div class="om-hub-empty">' + ic('alert') + '<span>كتابك مفيهوش جمل تعريف كفاية أصنع منها سؤال. الزق نص فيه شرح أكتر.</span></div>';
      h += '<div class="om-gap-l"></div></div></div>';
      return h;
    }

    h += '<div class="om-hub-sec" style="margin-top:0">أسئلة من كتابك</div><div style="display:flex;flex-wrap:wrap;gap:8px">';
    set.forEach(function (x) {
      h += '<button class="om-sugg-b' + (st.term === x.term ? ' on' : '') + '" data-a="solve-pick" data-v="' + esc(x.term) + '">' +
        ltr(esc(x.term)) + '<i>صفحة ' + S.ar(x.page) + '</i></button>';
    });
    h += '</div>';

    if (st.term) {
      var cur = null;
      set.forEach(function (x) { if (x.term === st.term) cur = x; });
      if (cur) {
        h += '<div class="om-q-card" style="margin-top:14px"><span class="om-q-tag">سؤال مقالي</span>' +
          '<div class="om-q-text">' + esc(cur.q) + '</div></div>';
        h += '<textarea id="om-ans-input" rows="4" dir="auto" data-bind="solveans" placeholder="اكتب إجابتك الأول…" style="margin-top:12px;width:100%;background:rgba(255,255,255,.04);border:1px solid var(--line);border-radius:14px;padding:12px;color:var(--ink);font-size:13px;line-height:1.7;resize:vertical">' + esc(st.my || '') + '</textarea>';
        if (st.answer) {
          h += '<div class="om-sum-card" style="margin-top:12px"><div class="om-sum-h">' + ic('check') + '<b>الإجابة النموذجية من كتابك</b></div>';
          st.answer.forEach(function (s2) {
            h += '<div class="om-sum-row"><div class="om-sum-n">' + ltr(S.ar(cur.page)) + '</div>' +
              '<div class="om-sum-t"><span>' + ltr(esc(s2)) + '</span></div></div>';
          });
          h += '<div class="om-sum-src">' + ic('page') + '<span>من صفحة ' + S.ar(cur.page) + ' — قارنها بإجابتك</span></div></div>';
        }
      }
    }

    if (st.text) {
      h += '<div class="om-ai-card"><div class="om-ai-h">' + ic('spark') + '<b>إجابة بالذكاء</b></div>' +
        '<p class="om-ai-t">' + esc(st.text) + '</p>' + srcChips(st.page ? [st.page] : [], 'من صفحاتك') + '</div>';
    }
    if (st.busy) h += '<div class="om-ai-card"><span class="om-typing"><i></i><i></i><i></i></span></div>';
    if (st.err) h += '<div class="om-note om-note--err">' + ic('alert') + '<span>' + esc(st.err) + '</span></div>';

    h += '<div class="om-gap-l"></div></div></div>';
    if (st.term) {
      h += '<div class="om-bar">' +
        '<button class="om-btn om-btn--ghost om-btn--flat" data-a="solve-ai">' + ic('spark') + 'إجابة بالذكاء</button>' +
        '<button class="om-btn" data-a="solve-reveal">' + ic('check') + 'شوف الإجابة النموذجية</button></div>';
    }
    return h;
  }

  /* ================= flashcards ================= */
  var lastDeck = [];
  function flashState() {
    if (!S.state.flash) S.state.flash = { i: 0, flip: false, right: 0, wrong: 0, again: [], only: [] };
    return S.state.flash;
  }
  function buildDeck() { return T.buildDeck(); }
  function vFlash() {
    if (!T.doc()) return noDoc();
    var f = flashState();
    var deck = buildDeck();
    if (f.only && f.only.length) deck = deck.filter(function (c) { return f.only.indexOf(c.front) >= 0; });
    lastDeck = deck;
    var total = deck.length;
    if (f.i > total) f.i = total;
    var h = '';
    h += '<div class="om-scroll"><div class="om-inner om-less">';
    h += headPill(1, 'فلاش كاردز', total ? ltr(S.ar(Math.min(f.i + 1, total)) + ' / ' + S.ar(total)) : '');

    if (!total) {
      h += '<div class="om-hub-empty">' + ic('cards') + '<span>مفيش كروت لسه. الكروت بتتصنع من جمل كاملة فيها مصطلحات أو شرح، والنص اللي رفعته عناوين أو سطور قصيرة. ارفع صفحة فيها شرح كامل.</span></div>';
      h += '<div class="om-gap-l"></div></div></div>';
      return h;
    }

    if (f.i >= total) {
      var pct = Math.round((f.right / Math.max(1, f.right + f.wrong)) * 100);
      h += '<div class="om-flash-done">' + ring(pct, 128, 9, null,
        '<b>' + U.ltr(S.ar(pct) + '%') + '</b><span>حفظت</span>') +
        '<h2>خلصت الكروت</h2>' +
        '<p class="om-hint">عرفت ' + S.ar(f.right) + ' • رجّعت ' + S.ar(f.wrong) + '</p></div>';
      h += '<button class="om-btn" data-a="flash-restart">' + ic('refresh') + 'لفّة تانية' + (f.again.length ? ' على اللي رجّعته' : '') + '</button>' +
        '<div class="om-gap"></div><div class="om-twobtns">' +
        '<button class="om-btn om-btn--ghost" data-a="flash-copy">' + ic('copy') + 'انسخ الكروت</button>' +
        '<button class="om-btn om-btn--ghost" data-a="flash-pdf">' + ic('page') + 'احفظ PDF</button></div>' + copyHint();
      h += '<div class="om-gap-l"></div></div></div>';
      return h;
    }

    var c = deck[f.i];
    h += '<div class="om-flash-bar"><div class="om-flash-fill" style="width:' + Math.round((f.i / total) * 100) + '%"></div></div>';
    h += '<button class="om-flash' + (f.flip ? ' om-flash--back' : '') + '" data-a="flash-flip">' +
      '<span class="om-flash-k">' + (f.flip ? 'المعنى من كتابك' : 'المصطلح') + '</span>' +
      '<span class="om-flash-t">' + ltr(esc(f.flip ? c.back : c.front)) + '</span>' +
      '<span class="om-flash-h">' + (f.flip ? 'صفحة ' + S.ar(c.page) : 'اضغط تشوف المعنى') + '</span>' +
      '</button>';

    h += '<div class="om-gap"></div>';
    if (f.flip) {
      h += '<div class="om-flash-btns">' +
        '<button class="om-btn om-btn--ghost om-btn--flat" data-a="flash-wrong">' + ic('refresh') + 'رجّعه تاني</button>' +
        '<button class="om-btn" data-a="flash-right">' + ic('check') + 'عرفتها</button></div>';
    } else {
      h += '<button class="om-btn" data-a="flash-flip">' + ic('refresh') + 'اقلب الكارت</button>';
    }
    h += '<div class="om-gap-l"></div></div></div>';
    return h;
  }

  /* ================= quiz (generated from his pages) ================= */
  var quiz = null;
  function startQuiz(opts) {
    opts = opts || {};
    var list = opts.mode === 'page' ? T.buildQuiz(+opts.page, 8) : T.buildQuiz(null, 10);
    quiz = { list: list, i: 0, chosen: null, checked: false, right: 0, wrong: 0, mode: opts.mode || 'all', page: opts.page || null, done: false };
    U.nav.page = 'quiz';
    U.nav.params = {};
  }
  function vQuiz() {
    if (!T.doc()) return noDoc();
    if (!quiz) startQuiz({ mode: 'all' });
    var q = quiz;
    var h = '';
    if (!q.list.length) {
      h += '<div class="om-scroll"><div class="om-inner">' + U.topbar('كويز', 'من كتابك') +
        '<div class="om-hub-empty">' + ic('alert') + '<span>مش لاقي جمل تعريف في النص اللي رفعته، والأسئلة بتتصنع منها. الزق نص فيه شرح أكتر.</span></div>' +
        '<div class="om-gap"></div><button class="om-btn" data-a="go" data-to="import">' + ic('plus') + 'غيّر الكتاب</button>' +
        '<div class="om-gap-l"></div></div></div>';
      return h;
    }
    if (q.done) {
      var total = q.right + q.wrong;
      var pct = total ? Math.round((q.right / total) * 100) : 0;
      h += '<div class="om-scroll"><div class="om-inner">' + U.topbar('نتيجة الكويز', q.mode === 'page' ? 'صفحة ' + S.ar(q.page) : 'من كل صفحاتك');
      h += '<div class="om-score"><div class="om-score-n">' + U.ltr(S.ar(q.right) + '<span> / ' + S.ar(total) + '</span>') + '</div>' +
        '<div class="om-score-t">' + U.ltr(S.ar(pct) + '%') + ' صح • ' + esc(pct >= 80 ? 'ممتاز' : pct >= 50 ? 'كويس، كمّل' : 'محتاج مراجعة') + '</div></div>';
      var qstat = pct >= 80 ? 'خلصت وانت فاهم' : (pct >= 50 ? 'محتاج مراجعة' : 'محتاج مراجعة كتير');
      h += '<div class="om-statusrow' + (pct >= 80 ? ' om-statusrow--ok' : '') + '"><span>الحالة</span><b>' + esc(qstat) + '</b></div>';
      h += '<div class="om-wrap" style="margin-top:16px"><div class="om-card">' +
        '<div class="om-leg-r"><span>إجابات صح</span><b style="color:var(--green)">' + S.ar(q.right) + '</b></div>' +
        '<div class="om-leg-r"><span>إجابات غلط</span><b style="color:var(--red)">' + S.ar(q.wrong) + '</b></div>' +
        '<div class="om-leg-r"><span>صفحات محتاجة مراجعة</span><b>' + S.ar(S.stats().weakPages.length) + '</b></div>' +
        '</div><div class="om-gap"></div>' +
        (S.stats().weakPages.length ? '<div class="om-chips" style="margin-top:12px">' +
          S.stats().weakPages.slice(0, 6).map(function (n) {
            return '<span class="om-chip-p">صفحة ' + S.ar(n) + '</span>';
          }).join('') + '</div>' : '') +
        '<div class="om-gap"></div><button class="om-btn" data-a="quiz-review">' + ic('chart') + 'شوف نقاط الضعف</button>' +
        '<div class="om-gap"></div><div class="om-twobtns">' +
        '<button class="om-btn om-btn--ghost" data-a="quiz-copy">' + ic('copy') + 'انسخ النتيجة</button>' +
        '<button class="om-btn om-btn--ghost" data-a="quiz-pdf">' + ic('page') + 'احفظ PDF</button></div>' + copyHint() +
        '<div class="om-gap"></div><button class="om-btn om-btn--ghost" data-a="quiz-again">كويز تاني</button>' +
        '</div></div></div>';
      return h;
    }

    var cur = q.list[q.i];
    h += '<div class="om-scroll"><div class="om-inner">';
    h += U.topbar(q.mode === 'page' ? 'كويز صفحة ' + S.ar(q.page) : 'كويز من كتابك',
      'سؤال ' + U.ltr(S.ar(q.i + 1) + ' / ' + S.ar(q.list.length)), {
      htmlSub: true
    });
    h += '<div class="om-q">';
    h += '<div class="om-track" style="margin-bottom:14px"><div class="om-fill" style="width:' + Math.round((q.i / q.list.length) * 100) + '%"></div></div>';
    h += '<div class="om-q-card"><span class="om-q-tag">' + U.ltr('Page ' + cur.page) + '</span>' +
      '<div class="om-q-text">' + ltr(esc(cur.prompt)) + '</div><div class="om-q-opts">';
    cur.options.forEach(function (o, idx) {
      var cls = 'om-q-opt';
      if (q.checked) {
        if (idx === cur.correct) cls += ' om-q-opt--ok';
        else if (idx === q.chosen) cls += ' om-q-opt--no';
      } else if (idx === q.chosen) cls += ' om-q-opt--on';
      h += '<button class="' + cls + '" data-a="quiz-opt" data-v="' + idx + '"><b>' + 'ABCD'[idx] + '</b><span>' + ltr(esc(o)) + '</span></button>';
    });
    h += '</div>';
    if (q.checked) {
      h += '<div class="om-why"><b>' + (q.chosen === cur.correct ? 'صح' : 'الغلط هنا') + '</b>' + esc(cur.why) + '</div>';
    }
    h += '</div></div></div></div>';

    h += '<div class="om-bar">';
    if (!q.checked) {
      h += '<button class="om-btn" data-a="quiz-check"' + (q.chosen == null ? ' disabled' : '') + '>' + ic('check') + 'اتأكد</button>';
    } else {
      h += '<button class="om-btn" data-a="quiz-next">' + (q.i + 1 >= q.list.length ? 'خلص الكويز' : 'السؤال اللي بعده') + ic('chev') + '</button>';
    }
    h += '</div>';
    return h;
  }

  /* ================= mind map ================= */
  var mapSel = null;
  function vMap() {
    if (!T.doc()) return noDoc();
    var m = T.buildMap();
    var h = '';
    h += '<div class="om-scroll"><div class="om-inner om-less">';
    h += headPill(1, 'خريطة ذهنية', S.ar(m.branches.length) + ' فرع');

    if (!m.branches.length) {
      h += '<div class="om-hub-empty">' + ic('map') + '<span>لسه مفيش أفكار مترابطة. الخريطة بتتبني من المصطلحات اللي بتتكرر في نصك.</span></div>';
      h += '<div class="om-gap-l"></div></div></div>';
      return h;
    }

    var cx = 170, cy = 158, R = 112;
    h += '<div class="om-mapwrap"><svg class="om-map" viewBox="0 0 340 320" role="img" aria-label="Mind map">';
    h += '<circle cx="' + cx + '" cy="' + cy + '" r="' + (R + 26) + '" fill="none" stroke="rgba(255,255,255,.05)"/>';
    var pts = m.branches.map(function (b, i) {
      var ang = (-90 + i * (360 / m.branches.length)) * Math.PI / 180;
      return { b: b, x: cx + Math.cos(ang) * R, y: cy + Math.sin(ang) * R, ang: ang };
    });
    pts.forEach(function (p) {
      h += '<path d="M' + cx + ' ' + cy + ' Q' + ((cx + p.x) / 2) + ' ' + ((cy + p.y) / 2 - 14) + ' ' + p.x + ' ' + p.y + '" fill="none" stroke="rgba(245,179,51,.42)" stroke-width="1.4"/>';
    });
    pts.forEach(function (p, i) {
      var on = mapSel === p.b.id;
      h += '<g class="om-map-n' + (on ? ' on' : '') + '" data-a="map-node" data-v="' + p.b.id + '" style="cursor:pointer">' +
        '<circle cx="' + p.x + '" cy="' + p.y + '" r="' + (on ? 26 : 22) + '" fill="' + (on ? 'rgba(245,179,51,.22)' : 'rgba(255,255,255,.06)') + '" stroke="' + (on ? '#F5B333' : 'rgba(255,255,255,.14)') + '"/>' +
        '<text direction="ltr" x="' + p.x + '" y="' + (p.y + 3.5) + '" text-anchor="middle" font-size="7.6" fill="' + (on ? '#F5B333' : 'rgba(255,255,255,.82)') + '">' + esc(shortLabel(p.b.t)) + '</text>' +
        '</g>';
    });
    h += '<circle cx="' + cx + '" cy="' + cy + '" r="46" fill="rgba(245,179,51,.14)" stroke="#F5B333"/>' +
      '<text direction="ltr" x="' + cx + '" y="' + (cy - 2) + '" text-anchor="middle" font-size="9" font-weight="700" fill="#F5B333">' + esc(shortLabel(m.center, 16)) + '</text>' +
      '<text x="' + cx + '" y="' + (cy + 12) + '" text-anchor="middle" font-size="7" fill="rgba(255,255,255,.6)">' + S.ar(m.branches.length) + ' فكرة</text>';
    h += '</svg></div>';

    var sel = null;
    m.branches.forEach(function (b) { if (b.id === mapSel) sel = b; });
    if (!sel) {
      h += '<p class="om-hint" style="text-align:center;margin:10px 0 0">اضغط على أي فرع تشوف اللي تحته.</p>';
    } else {
      h += '<div class="om-sum-card" style="margin-top:12px"><div class="om-sum-h">' + ic('map') + '<b>' + ltr(esc(sel.t)) + '</b>' +
        '<span class="om-chip-p">صفحة ' + S.ar(sel.page) + '</span></div>';
      if (sel.def) h += '<p class="om-hint" style="direction:ltr;text-align:left;margin:8px 0 0">' + esc(sel.def) + '</p>';
      sel.kids.forEach(function (k) {
        h += '<div class="om-sum-row"><div class="om-sum-n">' + ic('chev') + '</div><div class="om-sum-t"><span>' + ltr(esc(k)) + '</span></div></div>';
      });
      h += '<div class="om-sum-src">' + ic('page') + '<span>من صفحة ' + S.ar(sel.page) + '</span></div></div>';
      h += '<div class="om-gap"></div><button class="om-btn om-btn--ghost om-btn--sm" data-a="map-node" data-v="">اقفل الفرع</button>';
    }

    h += '<div class="om-hub-sec">الفروع</div>';
    m.branches.forEach(function (b, i) {
      h += '<button class="om-sess" style="grid-template-columns:34px 1fr auto" data-a="map-node" data-v="' + b.id + '">' +
        '<span class="om-badge" style="width:26px;height:26px;font-size:12px">' + S.ar(i + 1) + '</span>' +
        '<span class="om-sess-mid"><b style="direction:ltr;text-align:left">' + esc(b.t) + '</b>' +
        '<span>صفحة ' + S.ar(b.page) + ' • ' + S.ar(b.kids.length) + ' فكرة</span></span>' +
        '<span class="om-sess-go">' + ic('chev') + '</span></button>';
    });

    h += '<div class="om-gap-l"></div></div></div>';
    return h;
  }
  function shortLabel(t, n) {
    var s = String(t || '');
    n = n || 11;
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }

  /* ================= weak points ================= */
  var weakTab = 'priorities';
  function legRow(label, v) {
    return '<div class="om-leg-r"><span>' + esc(label) + '</span><b>' + S.ar(v) + '</b></div>';
  }
  function vWeak() {
    if (!T.doc()) return noDoc();
    var st = S.stats();
    var h = '';
    h += '<div class="om-scroll"><div class="om-inner">';
    h += U.topbar('نقاط الضعف', 'من إجاباتك على كتابك');

    h += '<div class="om-card om-statcard">' +
      ring(st.pct, 116, 9, null, '<b>' + U.ltr(S.ar(st.pct) + '%') + '</b><span>الحالة</span><em>' + esc(st.trend) + '</em>') +
      '<div class="om-leg">' +
      legRow('صح', st.right) + legRow('غلط', st.wrong) + legRow('أسئلة', st.answered) + legRow('صفحات محتاجة مراجعة', st.weakPages.length) +
      '</div></div>';

    if (!st.answered) {
      h += '<div class="om-empty" style="margin-top:10px"><div class="om-empty-i">' + ic('target') + '</div>' +
        '<b>ابدأ كويز من كتابك</b><span>الأسئلة بتتصنع من صفحاتك، وكل غلطة بتتحسب على صفحتها هنا.</span></div>' +
        '<div class="om-gap"></div><button class="om-btn" data-a="quiz-all">' + ic('play') + 'ابدأ الكويز</button>' +
        '<div class="om-gap-l"></div></div></div>';
      return h;
    }

    h += '<div class="om-tabs" style="padding:14px 0 4px">' +
      '<button class="om-tab' + (weakTab === 'priorities' ? ' om-tab--on' : '') + '" data-a="weak-tab" data-v="priorities">الأولويات (' + S.ar(st.weakPages.length) + ')</button>' +
      '<button class="om-tab' + (weakTab === 'pages' ? ' om-tab--on' : '') + '" data-a="weak-tab" data-v="pages">الصفحات</button></div>';

    if (weakTab === 'priorities') {
      var list = st.weakPages.slice(0, 8);
      if (!list.length) {
        h += '<div class="om-empty" style="margin-top:10px"><div class="om-empty-i">' + ic('check') + '</div>' +
          '<b>مفيش صفحات ضعيفة</b><span>كل الصفحات اللي جاوبت عليها صح.</span></div>';
      }
      list.forEach(function (n, i) {
        var ps = S.pageStat(n);
        h += '<div class="om-pcard">';
        h += '<div class="om-pcard-h"><b>صفحة ' + S.ar(n) + ' • <span style="direction:ltr;display:inline-block">' + esc(shortLabel(titleOf(n), 34)) + '</span></b>' +
          '<span class="om-wpill">' + S.ar(ps.wrong) + ' غلط</span></div>';
        h += '<div class="om-pcard-s"><i class="ok">' + S.ar(ps.right) + ' صح</i> • <i class="no">' + S.ar(ps.wrong) + ' غلط</i> • ' + U.ltr(S.ar(ps.pct) + '%') + '</div>';
        h += '<div class="om-pcard-b">' +
          '<button class="om-mini" data-a="quiz-page" data-v="' + n + '">' + ic('target') + 'كويز مراجعة</button>' +
          '<button class="om-mini om-mini--green" data-a="weak-open" data-v="' + n + '">' + ic('page') + 'افتح الصفحة</button>' +
          '</div></div>';
      });
      h += '<div class="om-gap"></div><button class="om-btn om-btn--ghost om-btn--sm" data-a="quiz-all">كويز كامل تاني</button>';
    } else {
      Object.keys(S.state.marks).map(Number).sort(function (a, b) { return a - b; }).forEach(function (n) {
        var ps = S.pageStat(n), learned = S.isLearned(n);
        h += '<div class="om-pcard">';
        h += '<div class="om-pcard-h"><b>صفحة ' + S.ar(n) + ' • <span style="direction:ltr;display:inline-block">' + esc(shortLabel(titleOf(n), 30)) + '</span></b>' +
          '<button class="om-link" data-a="page-mistakes" data-v="' + n + '">شوف الأخطاء</button></div>';
        h += '<div class="om-pcard-s"><i class="ok">' + S.ar(ps.right) + ' صح</i> • <i class="no">' + S.ar(ps.wrong) + ' غلط</i> • ' + U.ltr(S.ar(ps.pct) + '%') + '</div>';
        h += '<div class="om-pcard-b">' +
          '<button class="om-mini" data-a="quiz-page" data-v="' + n + '">' + ic('target') + 'اعمل كويز مراجعة</button>' +
          '<button class="om-mini om-mini--green' + (learned ? ' on' : '') + '" data-a="learn-page" data-v="' + n + '">' + ic('check') + (learned ? 'مفهومة' : 'فهمتها') + '</button>' +
          '</div></div>';
      });
      h += '<div class="om-gap"></div>';
    }

    h += '<div class="om-gap-l"></div></div></div>';
    return h;
  }

  /* ================= focus session ================= */
  function vFocus() {
    var plan = S.state.plan;
    var t = S.state.timer;
    var s = null;
    if (t && t.mode === 'focus') {
      for (var i = 0; i < (plan ? plan.sessions.length : 0); i++) if (plan.sessions[i].i === t.sidx) s = plan.sessions[i];
    }
    if (!s) s = planSession();
    var max = Math.max(1, T.pageCount());
    var pages = S.range(Math.max(1, Math.min(s.from, max)), Math.max(1, Math.min(s.to, max)));
    var cur = S.state.focus && S.state.focus.page && pages.indexOf(S.state.focus.page) >= 0 ? S.state.focus.page : pages[0];
    var idx = pages.indexOf(cur);
    var total = t ? t.len * 60 : s.len * 60;
    var remain = t ? (t.paused ? Math.round(t.remain / 1000) : Math.max(0, Math.round((t.endAt - Date.now()) / 1000))) : total;
    var pct = Math.max(0, Math.min(100, ((total - remain) / total) * 100));

    var h = '<div class="om-scroll"><div class="om-inner om-focus">';
    h += headPill(1, 'جلسة ' + S.ar(s.i) + ': ص ' + S.ar(s.from) + '-' + S.ar(s.to), 'مؤقت');
    h += '<p class="om-focus-line">إنت بتبني حاجة حلوة</p>';
    h += '<div class="om-timer-ring om-focus-ring">' + ring(pct, 252, 12, null,
      '<div class="om-timer-k">مؤقت المذاكرة</div>' +
      '<div class="om-timer-num" id="om-clock">' + U.clock(remain) + '</div>' +
      '<div class="om-timer-lbl">' + S.ar(Math.round(pct)) + '%</div>') + '</div>';

    h += '<div class="om-pace">';
    h += '<div class="om-pace-c om-pace-c--on"><span>الحالية</span><b>صفحة ' + S.ar(cur) + '</b></div>';
    h += '<div class="om-pace-c"><span>اللي بعدها</span><b>' + (pages[idx + 1] ? 'صفحة ' + S.ar(pages[idx + 1]) : '—') + '</b></div>';
    h += '<div class="om-pace-c"><span>بعد كده</span><b>' + (pages[idx + 2] ? 'صفحة ' + S.ar(pages[idx + 2]) : 'آخر صفحة') + '</b></div>';
    h += '</div>';

    h += '<div class="om-focus-prog">التقدم: <b>' + ltr(S.ar(idx + 1) + ' / ' + S.ar(pages.length)) + '</b> صفحة</div>';

    h += '<div class="om-chips">';
    pages.forEach(function (n) {
      h += '<button class="om-chip-p' + (n === cur ? ' on' : '') + '" data-a="focus-page" data-v="' + n + '">صفحة ' + S.ar(n) + '</button>';
    });
    h += '</div>';

    h += '<div class="om-gap-l"></div></div></div>';
    h += '<div class="om-bar">' +
      '<button class="om-btn om-btn--ghost om-btn--flat" data-a="focus-pause">' + ic(t && !t.paused ? 'pause' : 'play') + (t && !t.paused ? 'وقف مؤقت' : 'ابدأ') + '</button>' +
      '<button class="om-btn" data-a="focus-finish">' + ic('check') + 'خلّصت الجلسة</button></div>';
    return h;
  }

  /* ================= session start ================= */
  var QUOTES = [
    'الاستمرار هو مفتاح الإتقان 🏆',
    'كل جلسة بتقرّبك خطوة من الامتحان.',
    'صفحة ورا صفحة، مفيش حاجة بتضيع.',
    'التركيز دلوقتي أرخص من المراجعة آخر يوم.',
    'إنت أقرب مما بتفتكر.'
  ];
  function sessionOf(i) {
    var p = S.state.plan;
    if (p && p.sessions) {
      for (var k = 0; k < p.sessions.length; k++) if (p.sessions[k].i === i) return p.sessions[k];
    }
    return planSession();
  }
  function vSession() {
    if (!T.doc()) return noDoc();
    var s = sessionOf(S.state.session ? S.state.session.i : 0);
    var h = '';
    h += '<div class="om-scroll"><div class="om-inner om-less">';
    var rngS = '\u2066' + S.ar(s.from) + '–' + S.ar(s.to) + '\u2069';
    h += headPill(1, 'جلسة ' + S.ar(s.i) + ': ص ' + rngS, 'ص ' + rngS);
    h += '<div class="om-chips" style="margin:2px 0 18px"><span class="om-chip-p">معلق</span>' +
      '<span class="om-chip-p on">' + S.ar(s.len) + ' دقيقة</span></div>';
    h += '<p class="om-sess-quote">ابق مركزاً، أنت تكاد تصل!</p>';
    h += '<button class="om-startbig" data-a="session-go">' +
      '<span class="om-startbig-i">' + U.icf('play') + '</span>' +
      '<b>ابدأ المذاكرة</b>' +
      '<span>' + S.ar(s.to - s.from + 1) + ' صفحة • ' + S.ar(s.len) + ' دقيقة تركيز</span></button>';
    h += '<div class="om-gap-l"></div></div></div>';
    h += '<div class="om-bar"><button class="om-btn" data-a="session-go">' + ic('play') + 'ابدأ</button></div>';
    return h;
  }

  /* ================= success ================= */
  function vSuccess() {
    var plan = S.state.plan;
    var s = plan ? S.nextSession(plan) : null;
    var h = '';
    h += '<div class="om-scroll"><div class="om-inner om-less">';
    h += headPill(1, 'الخطة جاهزة', '');
    h += '<div class="om-succ"><div class="om-succ-card">';
    h += '<div class="om-succ-badge">' + ic('check') + '</div>';
    h += '<h2 class="om-succ-h">خطة صغيرة. بداية كبيرة.</h2>';
    h += '<p class="om-succ-p">صفحاتك بقت مخطط. جلساتك جاهزة، صفحة ورا صفحة.</p>';
    if (s) {
      h += '<div class="om-succ-nx"><span>أول جلسة</span><b>صفحات ' + pgs(s.from, s.to) + '</b><span>' + esc(S.relDay(s.date)) + ' • ' + ltr(esc(S.fmtClockLatn(s.start))) + '</span></div>';
    }
    h += '<button class="om-btn" data-a="succ-go">' + ic('play') + 'كمّل</button>';
    h += '</div></div>';
    h += '<div class="om-gap-l"></div></div></div>';
    h += '<div class="om-bar"><button class="om-btn" data-a="succ-go">' + ic('play') + 'افتح الخطة</button></div>';
    return h;
  }

  /* ================= تقدمي ================= */
  function vProgress() {
    var st = S.state;
    var total = T.pageCount();
    var learned = Object.keys(st.learned || {}).length;
    var seen = Object.keys(st.marks || {}).length;
    var right = 0, wrong = 0;
    Object.keys(st.marks || {}).forEach(function (p) {
      right += (st.marks[p] && st.marks[p].right) || 0;
      wrong += (st.marks[p] && st.marks[p].wrong) || 0;
    });
    var acc = (right + wrong) ? Math.round(right * 100 / (right + wrong)) : 0;
    var cards = (window.OMSRS && window.OMSRS.cards) ? window.OMSRS.cards().length : 0;
    var pct = total ? Math.round(learned * 100 / total) : 0;
    var str = S.streak();
    var h = '';
    h += '<div class="om-scroll"><div class="om-inner">';
    h += U.topbar('تقدمي', 'أرقامك مع الوقت، كلها من جهازك');
    h += '<div class="om-card om-stcard">' +
      '<div class="om-st"><b>' + S.ar(pct) + '%</b><span>من الكتاب</span></div>' +
      '<div class="om-st"><b>' + S.ar(str) + '</b><span>أيام ورا بعض</span></div>' +
      '<div class="om-st"><b>' + S.ar(acc) + '%</b><span>دقة الكويز</span></div></div>';
    h += '<div class="om-pgsec-h">اللي عملته</div>';
    h += '<div class="om-card">' +
      '<div class="om-rev-r"><span>صفحات خلصتها</span><b>' + U.numPair(S.ar(learned), 'من', S.ar(total)) + '</b></div>' +
      '<div class="om-rev-r"><span>صفحات اتسألت عليها</span><b>' + S.ar(seen) + '</b></div>' +
      '<div class="om-rev-r"><span>أسئلة صح / غلط</span><b>' + S.ar(right) + ' / ' + S.ar(wrong) + '</b></div>' +
      '<div class="om-rev-r"><span>كروت المراجعة</span><b>' + S.ar(cards) + '</b></div>' +
      '<div class="om-rev-r"><span>جلسات محفوظة</span><b>' + S.ar(S.listRuns().length) + '</b></div>' +
      '<div class="om-rev-r"><span>أسطر محفوظة</span><b>' + S.ar((st.saved || []).length) + '</b></div>' +
      '</div>';
    h += '<div class="om-gap"></div><button class="om-btn om-btn--ghost" data-a="go" data-to="weak">شوف نقاط الضعف</button>';
    h += '<div class="om-gap-l"></div></div></div>';
    return h;
  }
  U.progress = vProgress;
  U.hub = vHub;
  U.session = vSession;
  U.importView = vImport;
  U.lesson = vLesson;
  U.summary = vSummary;
  U.solve = vSolve;
  U.flash = vFlash;
  U.focus = vFocus;
  U.success = vSuccess;
  U.weak = vWeak;
  U.map = vMap;
  U.quizView = vQuiz;
  U.startQuiz = startQuiz;
  U.quizState = function () { return quiz; };
  U.setQuiz = function (q) { quiz = q; };
  U.mapSel = function (v) { if (v !== undefined) mapSel = v || null; return mapSel; };
  U.weakTab = function (v) { if (v !== undefined) weakTab = v; return weakTab; };
  U.hubModules = MODULES;
  U.lessonState = lessonState;
  U.sumState = sumState;
  U.solveState = solveState;
  U.flashState = flashState;
  U.flashDeck = function () { return lastDeck; };
  U.bestSentences = bestSentences;
  U.localSummary = localSummary;
  U.planSession = planSession;

  /* ---------------- saved runs: open / delete ---------------- */
  function openRun(r) {
    if (!r) return null;
    if (r.type === 'explain') {
      var L = lessonState();
      if (r.page) L.page = r.page;
      return 'lesson';
    }
    if (r.type === 'summary') {
      var st = sumState();
      if (r.from) st.from = r.from;
      if (r.to) st.to = r.to;
      st.text = r.text || '';
      st.page = r.page || 0;
      st.err = '';
      st.busy = false;
      return 'summary';
    }
    if (r.type === 'quiz') {
      var q = quiz;
      if (!q) { startQuiz({ mode: 'all' }); q = quiz; }
      if (q && r.meta) {
        q.right = r.meta.right || 0;
        q.wrong = r.meta.wrong || 0;
        q.done = true;
        q.saved = true;
      }
      return 'quiz';
    }
    if (r.type === 'flash') return 'flash';
    if (r.type === 'exam') return 'exam';
    if (r.type === 'solve') return 'solve';
    return null;
  }
  U.openRun = openRun;
  U.runDelAsk = function (id) { if (id !== undefined) delPending = id; return delPending; };

  /* ---------------- copy / print ---------------- */
  function quizText() {
    var q = quiz;
    if (!q || !q.list || !q.list.length) return '';
    var out = ['Quiz from my book', ''];
    q.list.forEach(function (c, i) {
      out.push((i + 1) + '. ' + c.prompt);
      (c.options || []).forEach(function (o, k) { out.push('   ' + 'ABCD'[k] + ') ' + o); });
      if (c.options && c.options[c.correct]) out.push('   correct: ' + 'ABCD'[c.correct] + ') ' + c.options[c.correct]);
      out.push('');
    });
    out.push('score: ' + q.right + ' / ' + (q.right + q.wrong));
    return out.join('\n');
  }
  function flashText() {
    var d = lastDeck || [];
    if (!d.length) return '';
    return d.map(function (c, i) { return (i + 1) + '. ' + c.front + '\n   ' + c.back + '   (page ' + c.page + ')'; }).join('\n\n');
  }
  U.quizText = quizText;
  U.flashText = flashText;

  function copyText(txt) {
    var t = String(txt || '');
    if (!t) return;
    function done(ok) { S.state.ui.copied = ok ? 1 : 0; S.save(); renderSafe(); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).then(function () { done(true); })['catch'](function () { fallback(); });
    } else { fallback(); }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = t; ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.top = '-1000px'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      done(ok);
    }
  }
  U.copyText = copyText;
  U.copyQuiz = function () { copyText(quizText()); };
  U.copyFlash = function () { copyText(flashText()); };

  function printLayer() {
    var kind = S.state.ui && S.state.ui.print;
    if (!kind) return '';
    var title = kind === 'quiz' ? 'كويز من كتابي' : (kind === 'flash' ? 'فلاش كاردز من كتابي' : 'جلسة');
    var body = kind === 'quiz' ? quizText() : (kind === 'flash' ? flashText() : String(S.state.ui.printText || ''));
    return '<div class="om-print"><h1>' + esc(title) + '</h1><pre class="om-print-pre">' + esc(body) + '</pre></div>';
  }
  function printRun(kind) {
    S.state.ui.print = kind;
    S.save();
    renderSafe();
    setTimeout(function () { try { window.print(); } catch (e) {} }, 80);
  }
  U.printLayer = printLayer;
  U.printRun = printRun;

  /* ---------------- reader zoom + region ---------------- */
  function zoomPct() {
    var z = +((S.state.ui || {}).pzoom || 100);
    if (!z || isNaN(z)) z = 100;
    return Math.max(80, Math.min(240, z));
  }
  function setZoom(z) { S.state.ui.pzoom = Math.max(80, Math.min(240, +z || 100)); S.save(); }
  function toggleRegion() {
    S.state.ui.pregion = S.state.ui.pregion ? 0 : 1;
    S.save();
  }
  function regionAsk() {
    var crop = S.state.ui.pcrop;
    if (!crop || !S.hasKey()) return;
    S.state.ui.parr = '';
    S.state.ui.parbusy = 1;
    S.save(); renderSafe();
    S.askGeminiVision(crop, 'دي حتة محددة من صفحة في كتاب محمد. اشرحها بالعربي المصري في ٣ سطور قصيرة، ولو فيها مصطلح إنجليزي سيبه إنجليزي زي ما هو.')
      .then(function (txt) {
        S.state.ui.parbusy = 0;
        S.state.ui.parr = String(txt || '').trim().slice(0, 1200) || 'مفيش شرح رجع. جرّب تاني.';
        S.save(); renderSafe();
      })['catch'](function () {
        S.state.ui.parbusy = 0;
        S.state.ui.parr = 'الشرح محتاج اتصال ومفتاح شغال. جرّب تاني.';
        S.save(); renderSafe();
      });
  }
  U.zoomPct = zoomPct;
  U.setZoom = setZoom;
  U.toggleRegion = toggleRegion;
  U.regionAsk = regionAsk;
})();
/* أمنية — شاشات: كروت النهاردة (تكرار متباعد)، امتحان تجريبي، بحث وحفظ، سماع الصفحة. */
(function () {
  'use strict';
  var S = window.OMS;
  var T = window.OMT;
  var U = window.OMUI;
  var R = window.OMSRS;
  var ic = U.ic, esc = U.esc, ltr = U.ltr;

  /* حالة الشاشة في الذاكرة بس — مش بتتخزن مع بياناته */
  var srs = null;          /* {list, i, flip, right, wrong, mode} */
  var voiceMsg = '';
  var voiceOn = false;
  var voiceErr = '';
  var tick = null;

  function toast(msg, err) {
    try {
      var d = document.createElement('div');
      d.className = 'om-toast' + (err ? ' om-toast--err' : '');
      d.textContent = msg;
      document.body.appendChild(d);
      setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 8000);
    } catch (e) {}
  }
  function rr() {
    var sc = document.querySelector('.om-scroll');
    var top = sc ? sc.scrollTop : 0;
    if (window.Omnia) window.Omnia.render();
    var ns = document.querySelector('.om-scroll');
    if (ns && top) ns.scrollTop = top;
  }
  function noBook() {
    return '<div class="om-scroll"><div class="om-inner">' +
      U.topbar('لسه مفيش كتاب', 'ارفع PDF الأول', {}) +
      '<div class="om-hub-empty">' + ic('book') + '<span>الحاجة دي بتشتغل على كتابك هو. ارفع PDF من صفحة الرفع، وبعدها كل حاجة بتتحسب منه.</span></div>' +
      '<div class="om-gap"></div><button class="om-btn" data-a="go" data-to="import">ارفع كتابي</button>' +
      '</div></div>';
  }
  function mmss(ms) {
    var s2 = Math.max(0, Math.round(ms / 1000));
    var m = Math.floor(s2 / 60), s = s2 % 60;
    return S.pad(m) + ':' + S.pad(s);
  }

  /* ================= كروت النهاردة ================= */
  function vSrs() {
    if (!T.doc()) return noBook();
    R.ensure();
    if (!srs) {
      var due = R.dueList('due').length, all = R.cards().length, later = R.laterCount();
      var h = '<div class="om-scroll"><div class="om-inner">';
      h += U.topbar('كروت النهاردة', 'مراجعة بالتكرار المتباعد', {});
      h += '<div class="om-card om-stcard">' +
        '<div class="om-st"><b>' + S.ar(due) + '</b><span>مستحق النهاردة</span></div>' +
        '<div class="om-st"><b>' + S.ar(all) + '</b><span>كل الكروت</span></div>' +
        '<div class="om-st"><b>' + S.ar(later) + '</b><span>جاي في ٢٤ ساعة</span></div>' +
        '</div>';
      h += '<p class="om-note">الكارت اللي تغلط فيه يرجع عليك بعد شوية قصيرة، واللي تعرفه بيبعد لحد ما تشوفه بعد يوم أو أسبوع. كل ده بيتحسب من كروت كتابك.</p>';
      if (!all) {
        h += '<div class="om-hub-empty">' + ic('cards') + '<span>كتابك لسه مطلعش كروت. الكروت بتتصنع من مصطلحات وجمل كتابك، فمحتاج صفحات فيها كلام كامل.</span></div>';
      } else if (!due) {
        h += '<div class="om-hub-empty">' + ic('check') + '<span>مفيش كارت مستحق دلوقتي. اللي جاي: ' + S.ar(later) + ' كارت في الـ٢٤ ساعة الجاية. تقدر تراجع الكل براحتك.</span></div>';
        h += '<div class="om-gap"></div><button class="om-btn" data-a="srs-start" data-v="all">راجع الكل براحتك</button>';
      } else {
        h += '<div class="om-gap"></div><button class="om-btn" data-a="srs-start" data-v="due">ابدأ مراجعة ' + S.ar(due) + ' كارت</button>';
      }
      var wp = R.weakPages();
      if (wp.length) {
        h += '<div class="om-gap"></div><button class="om-btn om-btn--ghost" data-a="srs-start" data-v="weak">راجع كروت نقاط الضعف (' + S.ar(wp.length) + ' صفحة)</button>';
      }
      h += '<div class="om-gap-l"></div></div></div>';
      return h;
    }

    if (srs.done) {
      var d = '<div class="om-scroll"><div class="om-inner">';
      d += U.topbar('خلصت المراجعة', U.numPair(S.ar(srs.right) + ' صح', 'من', S.ar(srs.right + srs.wrong)), {});
      d += '<div class="om-card om-stcard">' +
        '<div class="om-st"><b>' + S.ar(srs.right) + '</b><span>فاكرها</span></div>' +
        '<div class="om-st"><b>' + S.ar(srs.wrong) + '</b><span>نسيتها</span></div>' +
        '<div class="om-st"><b>' + S.ar(R.dueCount()) + '</b><span>لسه مستحق</span></div></div>';
      d += '<p class="om-note">اللي نسيتها هيرجع عليك بعد شوية قصيرة. اللي عرفتها بيبعد، وده اللي بيخلي المراجعة تثبت.</p>';
      d += '<div class="om-gap"></div><button class="om-btn" data-a="srs-exit">رجوع للمساحة</button>';
      d += '<div class="om-gap"></div><button class="om-btn om-btn--ghost" data-a="go" data-to="weak">شوف نقاط الضعف</button>';
      d += '<div class="om-gap-l"></div></div></div>';
      return d;
    }

    var c = srs.list[srs.i];
    if (!c) { srs = null; return vSrs(); }
    var pct = Math.round((srs.i / srs.list.length) * 100);
    var v = '<div class="om-scroll"><div class="om-inner">';
    v += U.topbar('مراجعة الكروت', 'كارت ' + U.numPair(S.ar(srs.i + 1), 'من', S.ar(srs.list.length)), {});
    v += '<div class="om-track"><div class="om-fill" style="width:' + pct + '%"></div></div>';
    v += '<div class="om-q-card"><span class="om-q-tag">صفحة ' + S.ar(c.page) + '</span>' +
      '<div class="om-q-text">' + ltr(esc(c.t)) + '</div>' +
      (srs.flip ? '<div class="om-srs-back">' + ltr(esc(c.back)) + '</div>' : '') + '</div>';
    v += '<div class="om-line-acts">' + voiceButtons('اسمع الكارت', 'listen-card') + '</div>';
    if (voiceMsg) v += '<p class="om-note">' + esc(voiceMsg) + '</p>';
    if (voiceErr) v += '<p class="om-note om-note--err">' + esc(voiceErr) + '</p>';
    if (!srs.flip) {
      v += '<div class="om-bar"><button class="om-btn" data-a="srs-flip">شوف الإجابة</button></div>';
    } else {
      v += '<div class="om-bar om-bar--two">' +
        '<button class="om-btn om-btn--ghost" data-a="srs-wrong">' + ic('close') + 'مش فاكرها</button>' +
        '<button class="om-btn" data-a="srs-right">' + ic('check') + 'فاكرها</button></div>';
    }
    v += '<div class="om-gap-l"></div></div></div>';
    return v;
  }

  function srsStart(mode) {
    R.ensure();
    var list = mode === 'all' ? R.cards().slice(0, 20) : R.dueList(mode || 'due');
    if (!list.length) { srs = null; rr(); return; }
    srs = { list: list, i: 0, flip: false, right: 0, wrong: 0, done: false, mode: mode || 'due' };
    voiceMsg = ''; voiceErr = '';
    rr();
  }
  function srsGrade(ok) {
    if (!srs || srs.done) return;
    var c = srs.list[srs.i];
    R.grade(c, ok);
    if (ok) srs.right++; else srs.wrong++;
    srs.i++;
    srs.flip = false;
    voiceMsg = ''; voiceErr = '';
    if (srs.i >= srs.list.length) srs.done = true;
    rr();
  }

  /* ================= الامتحان التجريبي ================= */
  function examOf() {
    var e = S.state.exam;
    return (e && e.on && Array.isArray(e.list) && e.list.length) ? e : null;
  }
  function vExam() {
    if (!T.doc()) return noBook();
    var e = examOf();
    var h = '<div class="om-scroll"><div class="om-inner">';

    if (!e) {
      var n = R.examPoolCount();
      h += U.topbar('امتحان تجريبي', 'من كتابك، بوقت ونتيجة', {});
      h += '<div class="om-card"><div class="om-card-t">الامتحان بيتصنع من كتابك</div>' +
        '<p class="om-note">كتابك بيدّي <b>' + S.ar(n) + '</b> سؤال دلوقتي. الأسئلة بتتصنع من جمل الشرح اللي في صفحاتك، مش من أي حاجة تانية.</p></div>';
      if (n < 4) {
        h += '<div class="om-hub-empty">' + ic('alert') + '<span>كتابك لسه مطلعش أسئلة كفاية للامتحان. محتاج صفحات فيها جمل شرح كاملة.</span></div>';
      } else {
        var mins = S.state.examMinutes || 15;
        h += '<div class="om-card"><div class="om-card-t">الوقت</div><div class="om-opts">';
        [10, 15, 20].forEach(function (m) {
          h += '<button class="om-opt' + (mins === m ? ' om-opt--on' : '') + '" data-a="exam-min" data-v="' + m + '"><b>' + S.ar(m) + '</b><span>دقيقة</span></button>';
        });
        h += '</div></div>';
        h += '<div class="om-gap"></div><button class="om-btn" data-a="exam-start">' + ic('play') + 'ابدأ الامتحان</button>';
        h += '<p class="om-note">السؤال اللي متعرفهوش سيبك منه وكمّل، وفي الآخر هتشوف نتيجتك والأسئلة اللي غلطت فيها.</p>';
      }
      h += '<div class="om-gap-l"></div></div></div>';
      return h;
    }

    if (e.done) {
      var sc = R.examScore(e);
      var pct = Math.round((sc.right / Math.max(1, sc.total)) * 100);
      h += U.topbar('نتيجة الامتحان', U.numPair(S.ar(sc.right), 'من', S.ar(sc.total)), {});
      h += '<div class="om-card om-stcard">' +
        '<div class="om-st"><b>' + S.ar(pct) + '%</b><span>النتيجة</span></div>' +
        '<div class="om-st"><b>' + S.ar(sc.right) + '</b><span>صح</span></div>' +
        '<div class="om-st"><b>' + S.ar(sc.total - sc.right) + '</b><span>غلط</span></div></div>';
      var wrongs = [];
      e.list.forEach(function (q, i) {
        if (e.answers[i] !== q.correct) wrongs.push({ q: q, i: i, mine: e.answers[i] });
      });
      if (!wrongs.length) {
        h += '<div class="om-hub-empty">' + ic('check') + '<span>مفيش ولا غلطة. جرّب وقت أقل المرة الجاية.</span></div>';
      } else {
        h += '<div class="om-pgsec-h">اللي غلطت فيه</div>';
        wrongs.forEach(function (w) {
          h += '<div class="om-card om-rev"><span class="om-q-tag">صفحة ' + S.ar(w.q.page) + '</span>' +
            '<div class="om-q-text">' + ltr(esc(w.q.prompt)) + '</div>' +
            '<div class="om-rev-r"><span>إجابتك</span><b>' + (w.mine == null ? 'سيبتها' : ltr(esc(w.q.options[w.mine]))) + '</b></div>' +
            '<div class="om-rev-r"><span>الصح</span><b>' + ltr(esc(w.q.options[w.q.correct])) + '</b></div>' +
            '<div class="om-why">' + ltr(esc(w.q.why)) + '</div></div>';
        });
      }
      h += '<div class="om-gap"></div><button class="om-btn" data-a="exam-again">امتحان تاني</button>';
      h += '<div class="om-gap"></div><button class="om-btn om-btn--ghost" data-a="go" data-to="weak">شوف نقاط الضعف</button>';
      h += '<div class="om-gap-l"></div></div></div>';
      return h;
    }

    h += U.topbar('امتحان تجريبي', 'سؤال ' + S.ar(e.list.length), {});
    h += '<div class="om-exam-timer"><span class="om-exam-l" id="om-exam-left">' + mmss(e.deadline - Date.now()) + '</span><span>فاضل</span></div>';
    e.list.forEach(function (q, qi) {
      h += '<div class="om-q-card"><span class="om-q-tag">سؤال ' + S.ar(qi + 1) + ' • صفحة ' + S.ar(q.page) + '</span>' +
        '<div class="om-q-text">' + ltr(esc(q.prompt)) + '</div><div class="om-q-opts">';
      q.options.forEach(function (o, oi) {
        var cls = 'om-q-opt' + (e.answers[qi] === oi ? ' om-q-opt--on' : '');
        h += '<button class="' + cls + '" data-a="exam-opt" data-v="' + qi + ':' + oi + '"><b>' + 'ABCD'[oi] + '</b><span>' + ltr(esc(o)) + '</span></button>';
      });
      h += '</div></div>';
    });
    h += '<div class="om-gap"></div></div>';
    h += '<div class="om-bar"><button class="om-btn" data-a="exam-submit">' + ic('check') + 'سلّم الامتحان</button></div>';
    h += '</div>';
    return h;
  }
  function examTick() {
    var e = examOf();
    var el = document.getElementById('om-exam-left');
    if (!e || e.done) { stopTick(); return; }
    var left = e.deadline - Date.now();
    if (el) el.textContent = mmss(left);
    if (left <= 0) {
      stopTick();
      e.done = true;
      S.save();
      rr();
    }
  }
  function startTick() {
    if (tick) return;
    tick = setInterval(examTick, 1000);
  }
  function stopTick() { if (tick) { clearInterval(tick); tick = null; } }

  /* ================= بحث وحفظ ================= */
  function vSearch() {
    if (!T.doc()) return noBook();
    var q = String(S.state.ui.q || '');
    var res = R.search(q);
    var sv = R.saved();
    var h = '<div class="om-scroll"><div class="om-inner">';
    h += U.topbar('بحث في الكتاب', 'دوّر على أي كلمة في صفحاتك', {});
    h += '<div class="om-prompt-f om-search-f">' +
      '<input id="om-search-input" type="text" dir="auto" placeholder="اكتب كلمة من كتابك…" value="' + esc(q) + '"' +
      ' onkeydown="if(event.key===\'Enter\'){Omnia.act(\'search-go\')}">' +
      '<button class="om-send" data-a="search-go" aria-label="ابحث">' + ic('search') + '</button></div>';
    if (q.length >= 2) {
      h += '<div class="om-pgsec-h">' + (res.length ? S.ar(res.length) + ' نتيجة' : 'مفيش نتيجة') + '</div>';
      if (!res.length) {
        h += '<div class="om-hub-empty">' + ic('search') + '<span>الكلمة دي مش موجودة في كتابك. جرّب كلمة أقصر أو جزء من الكلمة.</span></div>';
      }
      res.slice(0, 25).forEach(function (r) {
        var on = R.isSaved(r.p, r.line);
        h += '<div class="om-res"><span class="om-q-tag">صفحة ' + S.ar(r.p) + '</span>' +
          '<p class="om-res-l">' + ltr(esc(r.line)) + '</p>' +
          '<div class="om-line-acts">' +
          '<button class="om-mini' + (on ? ' om-mini--on' : '') + '" data-a="search-save" data-v="' + r.p + ':' + r.i + '">' + ic('star') + (on ? 'محفوظ' : 'احفظ السطر') + '</button>' +
          voiceButtons('اسمع الصفحة', 'listen-page', r.p) +
          '</div></div>';
      });
    }
    h += '<div class="om-pgsec-h">السطور المحفوظة (' + S.ar(sv.length) + ')</div>';
    if (!sv.length) {
      h += '<div class="om-hub-empty">' + ic('star') + '<span>لسه محفظتش سطر. من نتيجة بحث، أو من صفحة الشرح، اضغط "احفظ السطر" وهتلاقيه هنا.</span></div>';
    } else {
      sv.slice(0, 30).forEach(function (x) {
        h += '<div class="om-res"><span class="om-q-tag">صفحة ' + S.ar(x.p) + '</span>' +
          '<p class="om-res-l">' + ltr(esc(x.line)) + '</p>' +
          '<div class="om-line-acts"><button class="om-mini" data-a="search-unsave" data-v="' + x.p + ':' + x.line.replace(/:/g, ' ') + '">' + ic('trash') + 'شيله</button></div></div>';
      });
    }
    if (voiceMsg) h += '<p class="om-note">' + esc(voiceMsg) + '</p>';
    if (voiceErr) h += '<p class="om-note om-note--err">' + esc(voiceErr) + '</p>';
    h += '<div class="om-gap-l"></div></div></div>';
    return h;
  }

  /* ================= سماع صفحة ================= */
  function pageText(pn) {
    var lines = T.displayLines(pn);
    return lines.join('. ');
  }
  function listen(text, forceModel) {
    voiceMsg = ''; voiceErr = '';
    if (!text) { voiceErr = 'مفيش نص يتقرا هنا.'; rr(); return; }
    R.onDone(function () { voiceOn = false; rr(); });
    R.onFail(function (why) {
      voiceOn = false;
      if (why === 'nokey') voiceErr = 'الصوت الأوضح محتاج مفتاح Gemini — باقي الشاشة شغال عادي.';
      else if (why === 'noplay') voiceErr = 'الصوت مش راضي يتشغل على المتصفح ده.';
      else voiceErr = 'الصوت مش متاح دلوقتي. جرّب تاني بعد شوية.';
      try { toast(voiceErr, true); } catch (e) {}
      rr();
    });
    var r = R.speakText(text, { model: !!forceModel });
    if (!r.ok) {
      voiceOn = false;
      /* مفيش صوت ينفع على الجهاز ومفيش مفتاح: سطر واحد وبس */
      voiceErr = S.hasKey()
        ? 'الصوت مش متاح دلوقتي. جرّب تاني بعد شوية.'
        : 'جهازك مفيهوش صوت ينفع يقرا النص ده — لو ضفت مفتاح Gemini هيشتغل بصوت أوضح.';
      try { toast(voiceErr, true); } catch (e) {}
      rr();
      return;
    }
    voiceOn = true;
    rr();
  }
  function stopVoice() { R.stopSpeak(); voiceOn = false; rr(); }
  /* نفس أزرار الصوت بتتستخدم في شاشة الشرح (27-hub) */
  function voiceBar(pn) {
    if (R.speaking() || voiceOn) return '<button class="om-mini" data-a="listen-stop">' + ic('pause') + 'وقّف الصوت</button>';
    var h = '<button class="om-mini" data-a="hub-listen" data-v="' + pn + '">' + ic('volume') + 'اسمع الصفحة</button>';
    if (S.hasKey()) h += '<button class="om-mini" data-a="hub-listen-clear" data-v="' + pn + '">' + ic('spark') + 'صوت أوضح</button>';
    return h;
  }
  function voiceNote() {
    return voiceErr ? '<p class="om-note om-note--err">' + esc(voiceErr) + '</p>' : '';
  }
  function voiceButtons(label, action, val) {
    if (voiceOn) return '<button class="om-mini" data-a="listen-stop">' + ic('pause') + 'وقّف الصوت</button>';
    var at = val != null ? ' data-v="' + val + '"' : '';
    var h = '<button class="om-mini" data-a="' + action + '"' + at + '>' + ic('volume') + label + '</button>';
    if (S.hasKey()) h += '<button class="om-mini" data-a="listen-clear"' + at + '>' + ic('spark') + 'صوت أوضح</button>';
    return h;
  }

  /* ================= الإجراءات ================= */
  function act(n, v) {
    switch (n) {
      case 'srs-start': srsStart(v || 'due'); return true;
      case 'srs-flip': if (srs) { srs.flip = true; rr(); } return true;
      case 'srs-right': srsGrade(true); return true;
      case 'srs-wrong': srsGrade(false); return true;
      case 'srs-exit': srs = null; voiceMsg = ''; voiceErr = ''; if (window.Omnia) window.Omnia.go('hub', { replace: true }); else rr(); return true;

      case 'exam-min': S.state.examMinutes = +v || 15; S.save(); rr(); return true;
      case 'exam-start': {
        var r = R.examBuild(S.state.examMinutes || 15);
        if (r.err) { S.state.exam = null; S.save(); voiceErr = r.err; rr(); return true; }
        voiceErr = '';
        startTick();
        rr();
        return true;
      }
      case 'exam-opt': {
        var e = examOf();
        if (!e) return true;
        var p = String(v || '').split(':');
        e.answers[+p[0]] = +p[1];
        S.save();
        rr();
        return true;
      }
      case 'exam-submit': {
        var e2 = examOf();
        if (e2) {
          e2.done = true; S.save();
          var xsc = R.examScore(e2);
          S.addRun({
            type: 'exam',
            title: U.numPair(S.ar(xsc.right), 'من', S.ar(xsc.total)),
            meta: { right: xsc.right, total: xsc.total, pct: Math.round((xsc.right / Math.max(1, xsc.total)) * 100) }
          });
        }
        stopTick();
        rr();
        return true;
      }
      case 'exam-again': S.state.exam = null; S.save(); rr(); return true;
      case 'exam-exit': stopTick(); if (window.Omnia) window.Omnia.go('hub', { replace: true }); return true;
      case 'exam-close': S.state.exam = null; S.save(); stopTick(); if (window.Omnia) window.Omnia.go('hub', { replace: true }); return true;

      case 'search-go': {
        var el = document.getElementById('om-search-input');
        S.state.ui.q = el ? String(el.value || '') : '';
        S.save();
        rr();
        return true;
      }
      case 'search-save': {
        var p2 = String(v || '').split(':');
        var pn = +p2[0], i2 = +p2[1];
        var line = T.displayLines(pn)[i2] || '';
        R.saveLine(pn, line);
        rr();
        return true;
      }
      case 'search-unsave': {
        var s2 = String(v || '');
        var cut = s2.indexOf(':');
        R.unsave(+s2.slice(0, cut), s2.slice(cut + 1));
        rr();
        return true;
      }
      case 'line-save': {
        var p3 = String(v || '').split(':');
        var pn3 = +p3[0], i3 = +p3[1];
        var ln = T.displayLines(pn3)[i3] || '';
        if (R.saveLine(pn3, ln)) { voiceMsg = 'السطر اتحفظ.'; } else { voiceMsg = 'السطر ده محفوظ أصلاً.'; }
        rr();
        return true;
      }
      case 'listen-page': listen(pageText(+v)); return true;
      case 'listen-clear': listen(pageText(+v), true); return true;
      case 'listen-stop': stopVoice(); return true;
      case 'hub-listen': listen(pageText(+v)); return true;
      case 'hub-listen-clear': listen(pageText(+v), true); return true;
      case 'listen-card': if (srs && srs.list[srs.i]) listen(String(srs.list[srs.i].t) + '. ' + String(srs.list[srs.i].back)); return true;
      default: return false;
    }
  }

  function view(page) {
    if (page === 'srs') return vSrs();
    if (page === 'exam') {
      if (examOf()) startTick(); else stopTick();
      return vExam();
    }
    if (page === 'search') return vSearch();
    return null;
  }

  /* أدوات المذاكرة دي مش كروت في مساحة الذكاء في المرجع، فمكانها بقى هوم والإعدادات */
  window.OMSTUDY = { view: view, act: act, listen: listen, voiceBar: voiceBar, voiceNote: voiceNote, speaking: function () { return voiceOn || R.speaking(); } };
})();
/* أمنية — خريطة ذهنية حقيقية: جذر في النص، فروع حواليه، فروع فرعية،
   سحب وتقريب بإصبعين، كل فرع بيتفتح ويتقفل، وألوان لكل فرع، وتصدير صورة. */
(function () {
  'use strict';
  var S = window.OMS;
  var T = window.OMT;
  var U = window.OMUI;
  var R = window.OMSRS;
  var ic = U.ic, esc = U.esc;

  var COLORS = ['#F5B333', '#4FC3A1', '#8B8BF5', '#E8778A', '#4FA8E8', '#B8D24B', '#E0954F'];
  var FONT = 'Cairo, "Noto Kufi Arabic", system-ui, sans-serif';
  var view = { x: 0, y: 0, k: 1 };
  var collapsed = {};
  var drag = null;
  var moved = 0;
  var png = '';
  var mctx = null;

  function textW(t, size) {
    try {
      if (!mctx) mctx = document.createElement('canvas').getContext('2d');
      mctx.font = '700 ' + size + 'px ' + FONT;
      return mctx.measureText(String(t)).width;
    } catch (e) {
      return String(t).length * size * 0.56;
    }
  }
  function isAr(t) { return /[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(String(t)); }
  function wrap(t, size, maxW) {
    var words = String(t || '').split(/\s+/), lines = [], cur = '';
    words.forEach(function (w) {
      var tryLine = cur ? cur + ' ' + w : w;
      if (textW(tryLine, size) > maxW && cur) { lines.push(cur); cur = w; }
      else cur = tryLine;
    });
    if (cur) lines.push(cur);
    if (lines.length > 2) { lines = [lines[0], lines.slice(1).join(' ') + '…']; }
    return lines;
  }

  function mapKey() { var d = T.doc(); return d ? d.name + '|' + T.pageCount() : ''; }
  function store() {
    var s = S.state;
    if (!s.maps || typeof s.maps !== 'object') s.maps = {};
    return s.maps;
  }
  function savedMap() { var m = store()[mapKey()]; return (m && m.tree) ? m : null; }

  /* ---------------- building the tree from his own pages ---------------- */
  function build(from, to) {
    var d = T.doc();
    if (!d) return null;
    var max = T.pageCount();
    from = Math.max(1, Math.min(max, from || 1));
    to = Math.max(from, Math.min(max, to || max));
    var terms = T.terms().filter(function (x) { return x.page >= from && x.page <= to; });
    var inRange = [];
    T.pages().forEach(function (p) { if (p.n >= from && p.n <= to) inRange.push(p); });

    var rootLabel = (d.name || 'كتابك').replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
    var head = inRange[0] && inRange[0].lines && inRange[0].lines[0] ? String(inRange[0].lines[0]).trim() : '';
    if (head && head.length >= 6 && head.length <= 60) rootLabel = head;
    rootLabel = rootLabel.replace(/\s*[—\-–]?\s*(Page|صفحة)\s*\d+\s*$/i, '').trim() || rootLabel;
    if (rootLabel.length > 48) rootLabel = rootLabel.slice(0, 46) + '…';
    var used = {};
    used[rootLabel.toLowerCase()] = 1;

    var picked = terms.slice(0, 7);
    /* لو الكتاب مطلعش مصطلحات كفاية، الفروع تبقى صفحات في المدى */
    if (picked.length < 3) {
      inRange.slice(0, 6).forEach(function (p, i) {
        var t = (p.lines && p.lines[0]) ? String(p.lines[0]).trim().slice(0, 40) : 'صفحة ' + p.n;
        picked.push({ t: t, page: p.n, def: '', sent: '', fake: true });
      });
    }

    var seenLabels = {};
    var kept = [];
    picked.forEach(function (x) {
      var k = String(x.t || '').toLowerCase().trim();
      if (!k || k.length < 3) return;
      if (/^(page|صفحة)\b/i.test(k)) return;
      if (seenLabels[k] || used[k]) return;
      seenLabels[k] = 1;
      used[k] = 1;
      kept.push(x);
    });
    picked = kept.length ? kept : picked.slice(0, 1);

    var kids = picked.map(function (x, i) {
      var sub = [];
      if (!x.fake) {
        /* فروع فرعية: مصطلحات تانية على نفس الصفحة، وبعدها أول جملة في الصفحة */
        terms.forEach(function (y) {
          if (sub.length >= 3) return;
          if (y === x) return;
          if (String(y.t).toLowerCase() === String(x.t).toLowerCase()) return;
          if (y.page !== x.page) return;
          var yk = String(y.t || '').toLowerCase().trim();
          if (!yk || yk.length < 4 || seenLabels[yk] || used[yk]) return;
          if (/^(page|صفحة)\b/i.test(yk)) return;
          seenLabels[yk] = 1; used[yk] = 1;
          sub.push({ id: 'b' + i + 'k' + sub.length, t: T.cap(y.t), page: y.page, kids: [], def: y.def || '' });
        });
        if (!sub.length) {
          T.allSentences().forEach(function (o) {
            if (sub.length >= 2) return;
            if (o.page !== x.page) return;
            if (o.s.toLowerCase().indexOf(String(x.t).toLowerCase()) < 0) return;
            var w = o.s.split(/\s+/);
            if (w.length < 4) return;
            sub.push({ id: 'b' + i + 'k' + sub.length, t: w.slice(0, 7).join(' ') + (w.length > 7 ? '…' : ''), page: o.page, kids: [] });
          });
        }
      }
      return {
        id: 'b' + i,
        t: T.cap(x.t),
        page: x.page,
        def: x.def || '',
        kids: sub
      };
    });

    var tree = { id: 'root', t: rootLabel, page: from, kids: kids };
    store()[mapKey()] = { tree: tree, from: from, to: to, at: Date.now() };
    S.save();
    return tree;
  }

  /* ---------------- radial layout ---------------- */
  function layout(tree) {
    var nodes = [], edges = [];
    var root = { id: 'root', x: 0, y: 0, t: tree.t, page: tree.page, depth: 0, color: '#F5B333', kids: (tree.kids || []).length, open: !collapsed['root'] };
    nodes.push(root);
    if (collapsed['root']) return { nodes: nodes, edges: edges };
    var bs = tree.kids || [];
    var N = Math.max(1, bs.length);
    var R1 = 165;
    bs.forEach(function (b, i) {
      var a = -Math.PI / 2 + (i * 2 * Math.PI) / N;
      var bx = Math.cos(a) * R1, by = Math.sin(a) * R1;
      var col = COLORS[i % COLORS.length];
      var bn = { id: b.id, x: bx, y: by, t: b.t, page: b.page, depth: 1, color: col, kids: (b.kids || []).length, open: !collapsed[b.id], def: b.def };
      nodes.push(bn);
      edges.push({ from: root, to: bn, color: col, depth: 1 });
      if (!bn.open) return;
      var ks = b.kids || [];
      var M = ks.length;
      var spread = Math.min(0.95, (2 * Math.PI / N) * 0.55);
      ks.forEach(function (k, j) {
        var ka = a + (M === 1 ? 0 : (-spread + (2 * spread * j) / (M - 1)));
        /* نصف قطر متبادل: العقدة اللي جنبها مش على نفس الدايرة */
        var R2 = 300 + (j % 2 ? 78 : 0) + (j > 1 ? 34 : 0);
        var kx = Math.cos(ka) * R2, ky = Math.sin(ka) * R2;
        var kn = { id: k.id, x: kx, y: ky, t: k.t, page: k.page, depth: 2, color: col, kids: 0, open: true };
        nodes.push(kn);
        edges.push({ from: bn, to: kn, color: col, depth: 2 });
      });
    });
    return { nodes: nodes, edges: edges };
  }

  function nodeBox(n) {
    var size = n.depth === 0 ? 13 : (n.depth === 1 ? 12 : 10.5);
    var maxW = n.depth === 0 ? 150 : (n.depth === 1 ? 130 : 118);
    var lines = wrap(n.t, size, maxW);
    var w = 26;
    lines.forEach(function (l) { w = Math.max(w, textW(l, size) + 24); });
    w = Math.min(w, maxW + 26);
    var h = 18 + lines.length * (size + 4);
    return { lines: lines, w: w, h: h, size: size };
  }

  function bboxOf(nodes) {
    var x1 = 1e9, y1 = 1e9, x2 = -1e9, y2 = -1e9;
    nodes.forEach(function (n) {
      var b = n.box || nodeBox(n);
      x1 = Math.min(x1, n.x - b.w / 2); x2 = Math.max(x2, n.x + b.w / 2);
      y1 = Math.min(y1, n.y - b.h / 2); y2 = Math.max(y2, n.y + b.h / 2);
    });
    var pad = 46;
    return { x: x1 - pad, y: y1 - pad, w: (x2 - x1) + pad * 2, h: (y2 - y1) + pad * 2 };
  }

  /* ---------------- the screen ---------------- */
  function vMap() {
    if (!T.doc()) {
      return '<div class="om-scroll"><div class="om-inner">' + U.topbar('خريطة ذهنية', 'من كتابك', {}) +
        '<div class="om-hub-empty">' + ic('map') + '<span>الخريطة بتتبني من كتابك. ارفع PDF الأول.</span></div>' +
        '<div class="om-gap"></div><button class="om-btn" data-a="go" data-to="import">ارفع كتابي</button></div></div>';
    }
    /* أول مرة: بتبني نفسها من الكتاب كله، مش تسيباه قدام شاشة فاضية */
    if (!savedMap()) build(1, T.pageCount());
    var m = savedMap();
    var max = T.pageCount();
    var h = '<div class="om-scroll"><div class="om-inner om-less">';
    h += U.topbar('خريطة ذهنية', m ? ('من صفحة ' + S.ar(m.from) + ' لصفحة ' + S.ar(m.to)) : 'من كتابك', {
      action: '<button class="om-iconbtn" data-a="go" data-to="hub" aria-label="المساحة">' + ic('map') + '</button>'
    });

    if (!m) {
      h += '<div class="om-hub-empty">' + ic('map') + '<span>لسه مبنيتش الخريطة. اختار المدى اللي عايزه وابنيها من مصطلحات وجمل كتابك.</span></div>';
      h += '<div class="om-gap"></div><button class="om-btn" data-a="mm-build">' + ic('spark') + 'ابني الخريطة من الكتاب كله</button>';
      h += '<div class="om-gap-l"></div></div></div>';
      return h;
    }

    var tree = m.tree;
    var L = layout(tree);
    L.nodes.forEach(function (n) { n.box = nodeBox(n); });
    /* نافذة مقروءة على الموبايل: بنعرض حتة من الخريطة بحجم يتقرا، والباقي بالسحب والتقريب */
    var WW = 470, HH = 610;
    /* الخريطة المولّدة بتتقاس على الشاشة أول مرة، عشان تبان كلها من غير ما تتقطع */
    if (m.gen) {
      var bb = bboxOf(L.nodes);
      if (bb && bb.w && bb.h) {
        var kf = Math.min(1, (WW * 0.92) / bb.w, (HH * 0.92) / bb.h);
        if (!view.fitted) {
          view.k = kf;
          view.x = -(bb.x + bb.w / 2) * kf;
          view.y = -(bb.y + bb.h / 2) * kf;
          view.fitted = 1;
        }
      }
    }
    var vb = [-WW / 2, -HH / 2, WW, HH];

    h += '<div class="om-mm-wrap"><svg class="om-mm" viewBox="' + vb.join(' ') + '"' +
      ' preserveAspectRatio="xMidYMid meet" role="img" aria-label="خريطة ذهنية" dir="ltr"' +
      ' onpointerdown="OMSTUDY.mmDown(event)" onpointermove="OMSTUDY.mmMove(event)"' +
      ' onpointerup="OMSTUDY.mmUp(event)" onpointercancel="OMSTUDY.mmUp(event)" onwheel="OMSTUDY.mmWheel(event)">';
    h += '<g id="om-mm-vp" transform="translate(' + view.x + ' ' + view.y + ') scale(' + view.k + ')">';

    L.edges.forEach(function (e) {
      var mx = (e.from.x + e.to.x) / 2, my = (e.from.y + e.to.y) / 2;
      var dx = e.to.x - e.from.x, dy = e.to.y - e.from.y;
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      var ox = (-dy / len) * (len * 0.14), oy = (dx / len) * (len * 0.14);
      h += '<path d="M' + e.from.x + ' ' + e.from.y + ' Q' + (mx + ox) + ' ' + (my + oy) + ' ' + e.to.x + ' ' + e.to.y + '"' +
        ' fill="none" stroke="' + e.color + '" stroke-opacity="' + (e.depth === 1 ? '0.55' : '0.32') + '"' +
        ' stroke-width="' + (e.depth === 1 ? 2 : 1.3) + '" stroke-linecap="round"/>';
    });

    L.nodes.forEach(function (n) {
      var b = n.box;
      var ar = isAr(n.t);
      var fill = n.depth === 0 ? 'rgba(245,179,51,0.18)' : hexA(n.color, n.depth === 1 ? 0.16 : 0.1);
      var stroke = n.depth === 0 ? '#F5B333' : n.color;
      h += '<g data-a="mm-node" data-v="' + n.id + '" style="cursor:pointer">' +
        '<rect x="' + (n.x - b.w / 2) + '" y="' + (n.y - b.h / 2) + '" width="' + b.w + '" height="' + b.h + '"' +
        ' rx="' + (n.depth === 0 ? 16 : 12) + '" fill="' + fill + '" stroke="' + stroke + '" stroke-opacity="' +
        (n.depth === 0 ? '0.95' : '0.7') + '" stroke-width="' + (n.depth === 0 ? 1.8 : 1.2) + '"/>';
      var y0 = n.y - ((b.lines.length - 1) * (b.size + 4)) / 2 + b.size / 3;
      b.lines.forEach(function (ln, i) {
        h += '<text x="' + n.x + '" y="' + (y0 + i * (b.size + 4)) + '" text-anchor="middle"' +
          ' direction="' + (ar ? 'rtl' : 'ltr') + '" font-family=\'' + FONT + '\'' +
          ' font-size="' + b.size + '" font-weight="' + (n.depth === 0 ? 700 : 600) + '"' +
          ' fill="' + (n.depth === 0 ? '#F5B333' : 'rgba(255,255,255,0.9)') + '">' + esc(ln) + '</text>';
      });
      if (n.kids) {
        h += '<circle cx="' + (n.x + b.w / 2 - 7) + '" cy="' + (n.y - b.h / 2 + 7) + '" r="7" fill="' + stroke + '" fill-opacity="0.9"/>' +
          '<text x="' + (n.x + b.w / 2 - 7) + '" y="' + (n.y - b.h / 2 + 10.5) + '" text-anchor="middle" font-size="9" font-weight="700" fill="#10121A">' +
          (n.open ? '−' : '+') + '</text>';
      }
      h += '</g>';
    });
    h += '</g></svg></div>';

    h += '<div class="om-mm-bar">' +
      '<button class="om-mini" data-a="mm-zoom" data-v="in">' + ic('plus') + 'قرّب</button>' +
      '<button class="om-mini" data-a="mm-zoom" data-v="out">' + ic('minus') + 'بعّد</button>' +
      '<button class="om-mini" data-a="mm-fit">' + ic('refresh') + 'ظبط</button>' +
      '<button class="om-mini" data-a="mm-openall">' + ic('layers') + 'افتح الكل</button>' +
      '</div>';
    h += '<p class="om-hint om-mm-hint">اسحب بإصبعك تحرّك في الخريطة، وقرّب بإصبعين. اضغط على أي فرع يفتح أو يقفل اللي تحته.</p>';

    if (png) {
      h += '<div class="om-mm-png"><img src="' + png + '" alt="الخريطة كصورة">' +
        '<div class="om-line-acts"><a class="om-mini" href="' + png + '" download="omnia-mindmap.png">' + ic('image') + 'نزّل الصورة</a>' +
        '<button class="om-mini" data-a="mm-png-off">' + ic('close') + 'اقفل</button></div></div>';
    }
    h += '<div class="om-gap"></div><button class="om-btn om-btn--ghost" data-a="mm-shot">' + ic('image') + 'احفظ الخريطة صورة</button>';

    /* المدى */
    var from = m.from, to = m.to;
    h += '<div class="om-card om-mm-range"><div class="om-card-t">المدى اللي بنيت منه</div>' +
      '<div class="om-mm-inputs">' +
      '<label>من صفحة<input type="number" id="om-mm-from" min="1" max="' + max + '" value="' + from + '"></label>' +
      '<label>لصفحة<input type="number" id="om-mm-to" min="1" max="' + max + '" value="' + to + '"></label>' +
      '</div>' +
      '<button class="om-btn om-btn--sm" data-a="mm-rebuild">' + ic('refresh') + 'ابني الخريطة من المدى ده</button></div>';

    var total = L.nodes.length;
    h += '<p class="om-hint">' + U.numPair(S.ar(total) + ' عقدة', 'من', S.ar((tree.kids || []).length) + ' فرع رئيسي') + '، كلها من صفحات كتابك.</p>';
    h += '<div class="om-gap-l"></div></div></div>';
    return h;
  }

  function hexA(hex, a) {
    var h = String(hex).replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  }

  /* ---------------- pan + pinch ---------------- */
  function mmDown(e) {
    moved = 0;
    var tgt = e.target;
    var hit = (tgt && tgt.closest) ? tgt.closest('g[data-a="mm-node"]') : null;
    drag = { pts: {}, sx: e.clientX, sy: e.clientY, ox: view.x, oy: view.y, d0: 0, k0: view.k, hit: hit };
    drag.pts[e.pointerId] = { x: e.clientX, y: e.clientY };
    var el = e.currentTarget;
    if (el && el.setPointerCapture) { try { el.setPointerCapture(e.pointerId); } catch (err) {} }
  }
  function mmMove(e) {
    if (!drag) return;
    drag.pts[e.pointerId] = { x: e.clientX, y: e.clientY };
    var ids = Object.keys(drag.pts);
    if (ids.length >= 2) {
      var a = drag.pts[ids[0]], b = drag.pts[ids[1]];
      var d = Math.hypot(a.x - b.x, a.y - b.y);
      if (!drag.d0) { drag.d0 = d; drag.k0 = view.k; return; }
      var k = Math.max(0.45, Math.min(4, drag.k0 * (d / drag.d0)));
      view.k = k;
      applyView();
      return;
    }
    var dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    moved = Math.max(moved, Math.abs(dx) + Math.abs(dy));
    view.x = drag.ox + dx;
    view.y = drag.oy + dy;
    applyView();
  }
  function mmUp(e) {
    if (drag && drag.pts) delete drag.pts[e.pointerId];
    var ids = drag && drag.pts ? Object.keys(drag.pts) : [];
    if (ids.length) return;
    var hit = drag && drag.hit;
    var still = drag ? moved : 99;
    drag = null;
    /* النقرة بتتعامل هنا، لأن pointer capture بيحوّل الـ click نفسه للـ svg */
    if (hit && still < 12) {
      var id = hit.getAttribute('data-v');
      moved = 50;
      if (collapsed[id]) delete collapsed[id]; else collapsed[id] = 1;
      rr();
    }
  }
  function mmWheel(e) {
    if (e && e.preventDefault) e.preventDefault();
    var f = e.deltaY < 0 ? 1.12 : 0.89;
    view.k = Math.max(0.45, Math.min(4, view.k * f));
    applyView();
  }
  function applyView() {
    var g = document.getElementById('om-mm-vp');
    if (g) g.setAttribute('transform', 'translate(' + view.x + ' ' + view.y + ') scale(' + view.k + ')');
  }
  function fit() { view = { x: 0, y: 0, k: 1 }; applyView(); }

  /* ---------------- export as an image ---------------- */
  function shot() {
    var svg = document.querySelector('.om-mm');
    if (!svg) return;
    var clone = svg.cloneNode(true);
    var g = clone.querySelector('#om-mm-vp');
    if (g) g.setAttribute('transform', 'translate(0 0) scale(1)');
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    var box = (clone.getAttribute('viewBox') || '0 0 800 600').split(/\s+/).map(Number);
    /* الصورة بتطلع بالخريطة كلها، مش باللي ظاهر على الشاشة */
    try {
      var all = clone.querySelectorAll('g[data-a="mm-node"] rect');
      var x1 = 1e9, y1 = 1e9, x2 = -1e9, y2 = -1e9;
      for (var i = 0; i < all.length; i++) {
        var r = all[i];
        var rx = +r.getAttribute('x'), ry = +r.getAttribute('y');
        var rw = +r.getAttribute('width'), rh = +r.getAttribute('height');
        x1 = Math.min(x1, rx); y1 = Math.min(y1, ry);
        x2 = Math.max(x2, rx + rw); y2 = Math.max(y2, ry + rh);
      }
      if (x2 > x1) box = [x1 - 60, y1 - 60, (x2 - x1) + 120, (y2 - y1) + 120];
    } catch (e) {}
    var w = Math.max(320, Math.round(box[2])), h = Math.max(240, Math.round(box[3]));
    clone.setAttribute('width', w);
    clone.setAttribute('height', h);
    var bg = '<rect x="' + box[0] + '" y="' + box[1] + '" width="' + w + '" height="' + h + '" fill="#10121A"/>';
    clone.insertAdjacentHTML('afterbegin', bg);
    var src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(clone));
    var img = new Image();
    img.onload = function () {
      var c = document.createElement('canvas');
      c.width = w * 2;
      c.height = h * 2;
      var cx = c.getContext('2d');
      cx.fillStyle = '#10121A';
      cx.fillRect(0, 0, c.width, c.height);
      cx.drawImage(img, 0, 0, c.width, c.height);
      try { png = c.toDataURL('image/png'); } catch (e) { png = ''; }
      rr();
    };
    img.onerror = function () { png = ''; rr(); };
    img.src = src;
  }

  function rr() {
    var sc = document.querySelector('.om-scroll');
    var top = sc ? sc.scrollTop : 0;
    if (window.Omnia) window.Omnia.render();
    var ns = document.querySelector('.om-scroll');
    if (ns && top) ns.scrollTop = top;
  }

  function act(n, v) {
    switch (n) {
      case 'mm-build': {
        var t = build(1, T.pageCount());
        collapsed = {};
        fit();
        png = '';
        rr();
        return true;
      }
      case 'mm-rebuild': {
        var f = document.getElementById('om-mm-from');
        var t2 = document.getElementById('om-mm-to');
        var from = f ? parseInt(f.value, 10) || 1 : 1;
        var to = t2 ? parseInt(t2.value, 10) || T.pageCount() : T.pageCount();
        if (to < from) { var tmp = from; from = to; to = tmp; }
        build(from, to);
        collapsed = {};
        fit();
        png = '';
        rr();
        return true;
      }
      case 'mm-node': {
        if (moved > 10) { moved = 0; return true; }
        if (collapsed[v]) delete collapsed[v]; else collapsed[v] = 1;
        rr();
        return true;
      }
      case 'mm-zoom': view.k = Math.max(0.45, Math.min(4, view.k * (v === 'in' ? 1.25 : 0.8))); applyView(); return true;
      case 'mm-fit': fit(); return true;
      case 'mm-openall': collapsed = {}; rr(); return true;
      case 'mm-shot': shot(); return true;
      case 'mm-png-off': png = ''; rr(); return true;
      default: return false;
    }
  }

  /* خريطة حقيقية بدل قايمة النص القديمة */
  U.map = vMap;
  window.OMSTUDY = window.OMSTUDY || {};
  window.OMSTUDY.mmDown = mmDown;
  window.OMSTUDY.mmMove = mmMove;
  window.OMSTUDY.mmUp = mmUp;
  window.OMSTUDY.mmWheel = mmWheel;
  /* الخريطة المولّدة من الموديل بتتحفظ هنا، والقايمة المحلية تفضل متاحة */
  window.OMSTUDY.setMap = function (tree, from, to) {
    if (!tree) return;
    store()[mapKey()] = { tree: tree, from: from || 1, to: to || T.pageCount(), at: Date.now(), gen: 1 };
    S.save();
  };
  window.OMSTUDY.localMap = function () {
    build(1, T.pageCount());
    if (window.Omnia) window.Omnia.go('map');
  };
  var prevAct = window.OMSTUDY.act;
  window.OMSTUDY.act = function (n, v) { return act(n, v) || (prevAct ? prevAct(n, v) : false); };
  var prevView = window.OMSTUDY.view;
  window.OMSTUDY.view = function (page) {
    if (page === 'map') return vMap();
    return prevView ? prevView(page) : null;
  };
})();
/* أمنية — نقاط الضعف، بالشكل اللي في المرجع (screens/weak-ar.md و weak-detail-ar.md)
   الأرقام كلها من إجاباته هو في الكويزات، مفيش أي رقم مبني جوه التطبيق. */
(function () {
  'use strict';
  var S = window.OMS, T = window.OMT, U = window.OMUI;
  var ic = U.ic, esc = U.esc, ltr = U.ltr;

  function rr() { if (window.Omnia) window.Omnia.render(); }

  function log() {
    var m = S.state.mods && S.state.mods.quiz;
    return (m && m.log) || [];
  }
  function stats() {
    var rows = log();
    var right = 0, wrong = 0, byPage = {};
    rows.forEach(function (r) {
      if (!r) return;
      var p = r.page || 0;
      if (!byPage[p]) byPage[p] = { right: 0, wrong: 0, items: [] };
      if (r.ok) { right++; byPage[p].right++; }
      else { wrong++; byPage[p].wrong++; byPage[p].items.push(r); }
    });
    var total = right + wrong;
    return {
      total: total, right: right, wrong: wrong,
      pct: total ? Math.round((right / total) * 100) : 0,
      byPage: byPage,
      pages: Object.keys(byPage).map(Number).filter(function (n) { return byPage[n].wrong > 0; }).sort(function (a, b) { return a - b; })
    };
  }
  function topicOf(n) {
    var p = T.pageObj(n);
    var l = p && p.lines ? p.lines.filter(function (x) { return x && x.length > 2; })[0] : '';
    return l ? String(l).slice(0, 70) : 'صفحة ' + S.ar(n);
  }
  function subj() {
    var d = T.doc();
    return d ? String(d.name || '').replace(/\.pdf$/i, '') : 'موادي';
  }

  function head(title, sub, right) {
    return '<div class="om-less-top">' +
      '<button class="om-round" data-a="back" aria-label="رجوع">' + ic('back') + '</button>' +
      '<div class="om-less-pill"><b>' + esc(title) + '</b><span>' + esc(sub) + '</span></div>' +
      (right || '') + '</div>';
  }

  function vWeak() {
    var st = stats();
    var h = '<div class="om-scroll"><div class="om-inner om-less">';
    if (S.state.ui.weakDetail) return h + detail(st) + '</div></div>';
    h += head('نقاط الضعف', 'ملخص نقاط الضعف والتحصيل مصنف حسب المواد الدراسية');
    if (!st.total) {
      h += '<div class="om-hub-empty"><span>لسه مفيش إجابات. اعمل كويز من كتابك، وكل إجابة بتتحسب هنا لوحدها: نسبة الدقة والصفحات اللي محتاجة مراجعة.</span></div>';
      h += '<div class="om-gap"></div><button class="om-btn" data-a="go" data-to="m-quiz">' + ic('target') + 'ابدأ كويز</button>';
      h += '<div class="om-gap-l"></div></div></div>';
      return h;
    }
    var acc = st.pct;
    h += '<div class="om-wk-card">' +
      '<div class="om-wk-top"><b>' + ltr(esc(subj())) + '</b>' +
      (acc < 60 ? '<span class="om-wk-badge">أولوية عالية</span>' : '') + '</div>' +
      '<div class="om-wk-sub">أجاب ' + ltr(S.ar(st.total)) + ' سؤال · ' + ltr(S.ar(st.wrong)) + ' خطأ</div>' +
      '<div class="om-wk-nums">' +
      '<div class="om-wk-n"><b>' + ltr(S.ar(acc) + '%') + '</b><span>نسبة الدقة</span></div>' +
      '<div class="om-wk-n"><b>' + ltr(S.ar(st.wrong)) + '</b><span>نقاط الضعف النشطة</span></div>' +
      '<div class="om-wk-n"><b>' + ltr(S.ar(st.wrong)) + '</b><span>إجابات خاطئة</span></div>' +
      '</div>' +
      st.pages.slice(0, 3).map(function (n) {
        return '<div class="om-wk-topic"><span>' + ltr(esc(topicOf(n))) + ' · صفحة ' + S.ar(n) + '</span></div>';
      }).join('') +
      '<button class="om-wk-more" data-a="weak-detail">عرض التفاصيل والتوصيات' + ic('chev') + '</button>' +
      '</div>';
    h += '<div class="om-gap-l"></div></div></div>';
    return h;
  }

  function detail(st) {
    var acc = st.pct;
    var h = head('نقاط الضعف', subj(), '<button class="om-round" data-a="weak-back" aria-label="رجوع للقائمة">' + ic('close') + '</button>');
    h += '<div class="om-wk-hero">' +
      '<div class="om-wk-hero-k">نسبة الدقة</div>' +
      '<div class="om-wk-hero-v">' + ltr(S.ar(acc) + '%') + '</div>' +
      '<div class="om-wk-hero-s">' + (acc >= 80 ? 'مستواك كويس' : 'يحتاج مراجعة') + '</div>' +
      '</div>';
    h += '<div class="om-wk-nums om-wk-nums--card">' +
      '<div class="om-wk-n"><b>' + ltr(S.ar(st.right)) + '</b><span>إجابة صحيحة</span></div>' +
      '<div class="om-wk-n"><b>' + ltr(S.ar(st.wrong)) + '</b><span>إجابات خاطئة</span></div>' +
      '<div class="om-wk-n"><b>' + ltr(S.ar(st.total)) + '</b><span>الأسئلة</span></div>' +
      '<div class="om-wk-n"><b>' + ltr(S.ar(st.pages.length)) + '</b><span>صفحات تحتاج مراجعة</span></div>' +
      '</div>';
    h += '<div class="om-hub-sec">توصيات المراجعة المقترحة</div>';
    h += '<div class="om-wk-reco"><b>' + ltr(S.ar(1)) + '</b><span>صفحة ' + S.ar(st.pages[0]) + '</span></div>';
    h += '<p class="om-wk-hint">مبنية على أداء الأسئلة الأخيرة</p>';
    h += '<div class="om-hub-sec">الأولويات (' + ltr(S.ar(st.pages.length)) + ')</div>';
    h += '<div class="om-hub-sec">صفحات تحتاج مراجعة (' + ltr(S.ar(st.pages.length)) + ')</div>';
    st.pages.forEach(function (n) {
      var p = st.byPage[n];
      var tot = p.right + p.wrong;
      var pp = tot ? Math.round((p.right / tot) * 100) : 0;
      h += '<div class="om-wk-page">' +
        '<div class="om-wk-page-h"><b>صفحة ' + S.ar(n) + '</b></div>' +
        '<div class="om-wk-page-m">' + ltr(S.ar(p.right) + ' إجابة صحيحة · ' + S.ar(p.wrong) + ' إجابة خاطئة · ' + S.ar(pp) + '%') + '</div>' +
        '<div class="om-wk-page-a">' +
        '<button class="om-btn om-btn--sm om-btn--ghost" data-a="weak-errs" data-v="' + n + '">عرض الأخطاء</button>' +
        '<button class="om-btn om-btn--sm om-btn--ghost" data-a="weak-quiz" data-v="' + n + '">أنشئ كويز مراجعة</button>' +
        '<button class="om-btn om-btn--sm" data-a="weak-open" data-v="' + n + '">افتح الصفحة</button>' +
        '</div>' +
        (S.state.ui.weakErrs === n
          ? '<div class="om-wk-errs">' + p.items.map(function (r) {
            return '<div class="om-wk-err"><b dir="auto">' + esc(r.q || '') + '</b>' +
              (r.ans ? '<span dir="auto">' + esc(r.ans) + '</span>' : '') + '</div>';
          }).join('') + '</div>'
          : '') +
        '</div>';
    });
    h += '<div class="om-gap-l"></div></div></div>';
    return h;
  }

  function act(name, v) {
    switch (name) {
      case 'weak-detail':
        S.state.ui.weakDetail = 1;
        S.save(); rr(); return true;
      case 'weak-back':
        S.state.ui.weakDetail = 0;
        S.state.ui.weakErrs = 0;
        S.save(); rr(); return true;
      case 'weak-errs':
        S.state.ui.weakErrs = S.state.ui.weakErrs === +v ? 0 : +v;
        S.save(); rr(); return true;
      case 'weak-quiz':
        if (window.Omnia) window.Omnia.go('m-quiz');
        if (window.OMMOD) window.OMMOD.run('quiz');
        return true;
      case 'weak-open':
        if (window.OMS.state.ui.rd) window.OMS.state.ui.rd.page = +v || 1;
        S.save();
        if (window.Omnia) window.Omnia.go('reader');
        return true;
    }
    return false;
  }

  U.weak = vWeak;
  window.OMWEAK = { view: vWeak, act: act, stats: stats };
})();
/* أمنية — التقدم، بالشكل اللي في المرجع (screens/progress-ar.md).
   كل رقم هنا من نشاطه هو على الجهاز (S.act + الصفحات المشروحة + الكويزات + الخطط)،
   مفيش رقم واحد مبني جوه التطبيق. */
(function () {
  'use strict';
  var S = window.OMS, T = window.OMT, U = window.OMUI;
  var ic = U.ic, esc = U.esc, ltr = U.ltr;

  function rr() { if (window.Omnia) window.Omnia.render(); }
  var FULL = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  var SHORT = ['الأ', 'الا', 'الث', 'الأ', 'الخ', 'الج', 'الس'];
  var MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  function docPct() {
    var n = T.pageCount();
    var learned = Object.keys(S.state.learned || {}).length;
    return { total: n, learned: learned, pct: n ? Math.round((learned / n) * 100) : 0 };
  }
  function qTotals() {
    var right = 0, wrong = 0;
    Object.keys(S.state.marks || {}).forEach(function (p) {
      right += (S.state.marks[p] && S.state.marks[p].right) || 0;
      wrong += (S.state.marks[p] && S.state.marks[p].wrong) || 0;
    });
    return { right: right, wrong: wrong, total: right + wrong, pct: (right + wrong) ? Math.round((right * 100) / (right + wrong)) : 0 };
  }
  function mins(m) {
    m = Math.round(m || 0);
    if (m < 60) return S.ar(m) + ' د';
    var h = Math.floor(m / 60), r = m % 60;
    return S.ar(h) + ' س' + (r ? ' ' + S.ar(r) + ' د' : '');
  }
  function cnt(n, one, two, many) {
    if (n === 1) return one;
    if (n === 2) return two;
    return S.ar(n) + ' ' + many;
  }
  function dateLine(d) {
    return FULL[d.getDay()] + '، ' + S.ar(d.getDate()) + ' ' + MONTHS[d.getMonth()];
  }

  /* ================= الشاشة ================= */
  function vProgress() {
    var tot = S.actTotal();
    var dp = docPct();
    var q = qTotals();
    var goal = S.goalMin();
    var week = S.actRange(7);
    var today = S.actDay();
    var metDays = week.filter(function (d) { return (d.b.min || 0) >= goal; }).length;
    var plan = S.state.plan;
    var ps = plan ? S.planStats(plan) : { done: 0, total: 0, pct: 0 };
    var tasks = S.listTasks ? S.listTasks() : [];
    var tasksDone = tasks.filter(function (t) { return t.done; }).length;
    var h = '';

    h += '<div class="om-scroll"><div class="om-inner">';
    h += U.topbar('التقدم', 'تابع أداءك مع الوقت.');

    /* رحلتك الدراسية */
    h += '<div class="om-pg-hero">' +
      '<div class="om-pg-ring" style="--v:' + dp.pct + '">' + ltr(S.ar(dp.pct) + '%') + '</div>' +
      '<div class="om-pg-hero-t"><span>رحلتك الدراسية</span>' +
      '<b>اكتمل ' + ltr(S.ar(dp.pct) + '%') + '</b>' +
      '<em>' + (dp.total ? 'ذاكرت ' + S.ar(dp.learned) + ' من ' + S.ar(dp.total) + ' صفحة' : 'لسه مفيش كتاب مفتوح') + '</em></div>' +
      '</div>';

    /* تقدمك من البداية */
    h += '<div class="om-hub-sec">تقدمك من البداية</div>';
    h += '<p class="om-pg-note">يشمل وقت استخدام التطبيق بعد تسجيل الدخول، مع الاحتفاظ بوقت جلسات التركيز القديمة.</p>';
    h += '<div class="om-pg-grid">' +
      statCard('clock', mins(tot.min), 'إجمالي الوقت داخل أمنية') +
      statCard('book', S.ar(dp.learned), 'الصفحات المشروحة') +
      statCard('spark', S.ar(tot.reqs), 'طلبات الذكاء الاصطناعي') +
      statCard('target', S.ar(tot.quiz), 'اختبارات محلولة') +
      '</div>';

    /* الالتزام بالمذاكرة */
    var pctToday = Math.min(100, Math.round(((today.min || 0) * 100) / goal));
    h += '<div class="om-pg-commit">' +
      '<div class="om-pg-commit-h">' +
      '<div><b>الالتزام بالمذاكرة</b><span>حسب هدفك الحالي: حققته في ' + S.ar(metDays) + ' من ' + S.ar(7) + ' أيام</span></div>' +
      '<div class="om-pg-ring om-pg-ring--sm" style="--v:' + pctToday + '">' + ltr(S.ar(pctToday) + '%') + '</div>' +
      '</div>' +
      '<div class="om-pg-bar"><i style="width:' + pctToday + '%"></i></div>' +
      '<div class="om-pg-bar-l"><span>اليوم: ' + S.ar(today.min || 0) + ' من ' + S.ar(goal) + ' دقيقة</span></div>' +
      '<div class="om-pg-goal">' +
      '<button class="om-round" data-a="goal-inc" aria-label="زيادة هدف المذاكرة اليومي">' + ic('plus') + '</button>' +
      '<div class="om-pg-goal-v"><b>' + ltr(S.ar(Math.round(goal / 60) || 1)) + '</b><span>ساعة / يوم</span></div>' +
      '<button class="om-round" data-a="goal-dec" aria-label="تقليل هدف المذاكرة اليومي">' + ic('minus') + '</button>' +
      '</div>' +
      '<button class="om-btn om-pg-save" data-a="goal-save">حفظ الهدف اليومي</button>' +
      (S.state.ui.goalSaved ? '<div class="om-pg-saved">الهدف محفوظ: ' + ltr(S.ar(S.goalMin()) + ' دقيقة في اليوم') + '</div>' : '') +
      '</div>';

    /* تقدمك اليومي */
    h += '<div class="om-hub-sec">تقدمك اليومي</div>';
    h += '<p class="om-pg-note">وقت المذاكرة والصفحات المشروحة والطلبات والاختبارات لكل يوم.</p>';
    var maxMin = Math.max(goal, Math.max.apply(null, week.map(function (d) { return d.b.min || 0; })) || 1);
    h += '<div class="om-pg-card">' +
      '<div class="om-pg-card-h"><b>وقت المذاكرة لكل يوم</b><span>آخر 7 أيام</span></div>' +
      '<div class="om-pg-chart">' +
      week.map(function (d) {
        var v = d.b.min || 0;
        var hgt = Math.max(3, Math.round((v / maxMin) * 100));
        var okDay = v >= goal;
        return '<div class="om-pg-col"><i class="' + (okDay ? 'is-ok' : '') + '" style="height:' + hgt + '%"></i>' +
          '<span>' + SHORT[d.date.getDay()] + '</span></div>';
      }).join('') +
      '</div>' +
      '<div class="om-pg-legend"><span><i></i>ذاكرت</span><span><i class="is-ok"></i>حققت الهدف</span></div>' +
      '<div class="om-pg-days">' +
      week.slice().reverse().map(function (d) {
        return '<div class="om-pg-day"><div class="om-pg-day-t"><b>' + dateLine(d.date) + '</b><span>' + mins(d.b.min) + '</span></div>' +
          '<div class="om-pg-day-s">' + cnt(d.b.pages, 'صفحة واحدة', 'صفحتان', 'صفحات') + ' · ' +
          cnt(d.b.reqs, 'طلب واحد', 'طلبان', 'طلبات') + ' · ' +
          cnt(d.b.quiz, 'اختبار واحد', 'اختباران', 'اختبارات') + ' · ' +
          ltr(S.ar(d.b.right) + ' / ' + S.ar(d.b.right + d.b.wrong)) + ' صحيحة · تركيز ' + mins(d.b.focus) + '</div></div>';
      }).join('') +
      '</div>' +
      '<button class="om-btn om-btn--ghost om-btn--sm" data-a="prog-cal">' + (S.state.ui.progCal ? 'اقفل تقويم النشاط' : 'فتح تقويم النشاط الكامل') + '</button>' +
      (S.state.ui.progCal ? calendar() : '') +
      '</div>';

    /* إنجاز الخطط */
    h += '<div class="om-hub-sec">إنجاز الخطط</div>';
    h += '<p class="om-pg-note">اعرف الخطط التي أنهيتها والخطط التي تحتاج تكملها.</p>';
    var donePlans = plan && ps.total && ps.done >= ps.total ? 1 : 0;
    var openPlans = plan && ps.total && ps.done < ps.total ? 1 : 0;
    var draftPlans = !plan && S.state.wizard && S.state.wizard.title ? 1 : 0;
    h += '<div class="om-pg-three">' +
      '<div><b>' + S.ar(donePlans) + '</b><span>مكتملة</span></div>' +
      '<div><b>' + S.ar(openPlans) + '</b><span>غير مكتملة</span></div>' +
      '<div><b>' + S.ar(draftPlans) + '</b><span>مسودات</span></div>' +
      '</div>';
    if (!openPlans) h += '<div class="om-pg-empty">لا توجد خطط معتمدة غير مكتملة.</div>';

    /* ملخص النشاط */
    h += '<div class="om-hub-sec">ملخص النشاط</div>';
    h += '<div class="om-pg-grid om-pg-grid--4">' +
      statCard('target', ltr(S.ar(q.pct) + '%'), 'متوسط الاختبارات') +
      statCard('clock', mins(tot.focus), 'وقت جلسات التركيز') +
      statCard('spark', S.ar(q.total), 'الأسئلة المجابة') +
      statCard('check', S.ar(q.right), 'الإجابات الصحيحة') +
      statCard('gauge', S.ar(S.streak()), 'الاستمرارية') +
      statCard('cards', S.ar(tasksDone) + '/' + S.ar(tasks.length), 'المهام المكتملة') +
      statCard('chart', S.ar(S.activeDays()), 'أيام المذاكرة النشطة') +
      statCard('book', S.ar(T.doc() ? 1 : 0), 'المواد التي تم إنشاؤها') +
      '</div>';

    /* حسب المادة */
    if (T.doc()) {
      h += '<div class="om-hub-sec">حسب المادة</div>';
      h += '<div class="om-pg-subj">' +
        '<div class="om-pg-subj-h"><b dir="auto">' + esc(String(T.doc().name || '').replace(/\.pdf$/i, '')) + '</b>' +
        '<span>ذاكرت ' + S.ar(dp.learned) + ' من ' + S.ar(dp.total) + ' صفحة</span></div>' +
        '<div class="om-pg-subj-p"><b>' + ltr(S.ar(dp.pct) + '%') + '</b><span>تقدم المادة</span></div>' +
        '<div class="om-pg-subj-m">متوسط الاختبارات: ' + ltr(S.ar(q.pct) + '%') + '</div>' +
        '<div class="om-pg-subj-m">الأسئلة: ' + S.ar(q.total) + '</div>' +
        '</div>';
    }
    h += '<div class="om-gap-l"></div></div></div>';
    return h;
  }

  function statCard(icon, v, label) {
    return '<div class="om-pg-stat">' +
      '<div class="om-pg-stat-i">' + ic(icon) + '</div>' +
      '<div><b>' + v + '</b><span>' + label + '</span></div></div>';
  }

  /* تقويم النشاط الكامل: شاشة المرجع نفسها ما اتلقطتش، فده ملء مني
     (٥ أسابيع، كل خلية يوم، غامق أكتر كل ما الوقت زاد) */
  function calendar() {
    var days = S.actRange(35);
    var max = Math.max(1, Math.max.apply(null, days.map(function (d) { return d.b.min || 0; })));
    var cells = days.map(function (d) {
      var v = d.b.min || 0;
      var lvl = v === 0 ? 0 : Math.min(4, Math.ceil((v / max) * 4));
      return '<i class="om-pg-cell om-pg-cell--' + lvl + '" title="' + dateLine(d.date) + '"></i>';
    }).join('');
    return '<div class="om-pg-cal">' + cells + '</div>';
  }

  function act(name, v) {
    switch (name) {
      case 'goal-inc':
        S.state.goalMin = Math.min(720, S.goalMin() + 60);
        S.save(); rr(); return true;
      case 'goal-dec':
        S.state.goalMin = Math.max(15, S.goalMin() - 60);
        S.save(); rr(); return true;
      case 'goal-save':
        S.state.ui.goalSaved = Date.now();
        S.save(); rr(); return true;
      case 'prog-cal':
        S.state.ui.progCal = S.state.ui.progCal ? 0 : 1;
        S.save(); rr(); return true;
    }
    return false;
  }

  U.progress = vProgress;
  window.OMPROG = { view: vProgress, act: act };
})();
/* أمنية — الخطة: شاشة الخطة + معالج ٥ خطوات + المسودة + الخطة المعتمدة.
   الكلام كله منقول حرفيًا من المرجع: screens/plan-ar.md, plan-list-ar.md,
   plan-wizard-step1..5-ar.md, plan-generated-ar.md, plan-draft-ar.md, plan-approved-ar.md */
(function () {
  'use strict';
  var S = window.OMS, T = window.OMT, U = window.OMUI;
  var ic = U.ic, esc = U.esc, ltr = U.ltr;
  var STEPS = 5;
  var META = [
    { t: 'مادة المذاكرة', s: 'اختر المادة والكتاب' },
    { t: 'اختر الصفحات', s: 'ضع في الخطة الصفحات التي لم تُشرح بعد فقط' },
    { t: 'سرعتك', s: 'كم تقدر تذاكر' },
    { t: 'جدولك', s: 'متى وكيف تذاكر' },
    { t: 'مراجعة', s: 'راجع كل شيء قبل إنشاء المسودة' }
  ];

  function rr() { if (window.Omnia) window.Omnia.render(); }
  function go(p) { if (window.Omnia) window.Omnia.go(p); }
  function wiz() {
    var w = S.state.wizard;
    if (!w.pageMode) w.pageMode = w.unlearned ? 'unlearned' : 'all';
    if (!w.format) w.format = 'week';
    if (!w.len) w.len = 45;
    if (!w.style) w.style = 'breaks';
    if (!w.brk) w.brk = 10;
    if (!w.hours) w.hours = 2;
    return w;
  }
  function stepPct(n) { return Math.round((n / STEPS) * 100); }
  function pagesOf(w) { return S.selectedPages(w); }
  function titleOf(w) { return String(w.title || '').trim() || 'خطة مذاكرة'; }
  function bookName() {
    var b = S.bookInfo(wiz());
    return b && b.title ? String(b.title) : 'اختر المادة والكتاب';
  }
  function endDate(w) {
    var plan = S.buildPlan(w);
    var days = 1;
    if (plan && plan.sessions && plan.sessions.length) {
      days = 1;
      plan.sessions.forEach(function (s) { if ((s.day || 0) + 1 > days) days = (s.day || 0) + 1; });
    }
    var d = new Date();
    d.setDate(d.getDate() + days - 1);
    var FULL = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    var MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    return { txt: FULL[d.getDay()] + '، ' + S.ar(d.getDate()) + ' ' + MONTHS[d.getMonth()], iso: S.dayKey(d) };
  }

  /* ================= المعالج ================= */
  function vWizard() {
    var w = wiz();
    var h = '<div class="om-scroll"><div class="om-inner">';
    h += U.topbar('خطة مخصصة', 'ابنِ جدول مذاكرة يناسبك.');
    var ready = Math.max(0, Math.min(STEPS, w.step - 1));
    h += '<div class="om-pl-prog">' +
      '<div class="om-pl-prog-h"><span>تقدم إعداد الخطة</span><b>' + S.ar(ready) + ' من ' + S.ar(STEPS) + ' جاهزة</b></div>' +
      '<div class="om-pl-prog-bar"><i style="width:' + stepPct(ready) + '%"></i></div>' +
      '<div class="om-pl-prog-p">' + ltr(S.ar(stepPct(ready)) + '%') + '</div>' +
      '</div>';
    h += '<div class="om-pl-step"><span class="om-pl-stepn">' + S.ar(w.step) + '</span>' +
      '<div><b>' + esc(META[w.step - 1].t) + '</b><span>' + esc(META[w.step - 1].s) + '</span></div></div>';
    h += stepBody(w);
    h += '<div class="om-gap-l"></div></div></div>';
    h += pickers();
    h += '<div class="om-bar">';
    if (w.step < STEPS) {
      h += '<button class="om-btn" data-a="wiz-next"' + (canNext(w) ? '' : ' disabled') + '>التالي</button>';
    } else {
      h += '<button class="om-btn" data-a="gen-plan"' + (canNext(w) ? '' : ' disabled') + '>' + ic('spark') + 'إنشاء الخطة</button>';
    }
    if (w.step > 1) h += '<button class="om-btn om-btn--ghost" data-a="wiz-back">رجوع</button>';
    h += '</div>';
    return h;
  }

  function pickers() {
    var ui = S.state.ui;
    var d = T.doc();
    var nm = d ? String(d.name || '').replace(/\.pdf$/i, '') : '';
    var subj = nm || 'لسه مفيش مادة';
    if (ui.planPick === 'subject') {
      return '<div class="om-pl-sheet"><div class="om-pl-sheet-c om-pl-sheet-c--list">' +
        '<div class="om-pl-sheet-h"><b>اختر المادة والكتاب</b><button class="om-pl-ib" data-a="pick-close" aria-label="إغلاق">' + ic('close') + '</button></div>' +
        '<div class="om-pl-lbl">اختر مادة</div>' +
        '<button class="om-pl-pickrow" data-a="pick-subject"><span class="om-pl-pick-i">' + ic('book') + '</span>' +
        '<b dir="auto">' + esc(subj) + '</b><span class="om-pl-pick-c">' + ic('chev') + '</span></button>' +
        (d ? '' : '<div class="om-pl-note">ارفع كتابك الأول من موادي، وبعدها اختاره هنا.</div>') +
        '</div></div>';
    }
    if (ui.planPick === 'book') {
      return '<div class="om-pl-sheet"><div class="om-pl-sheet-c om-pl-sheet-c--list">' +
        '<div class="om-pl-sheet-h"><b>اختر كتابًا</b><button class="om-pl-ib" data-a="pick-close" aria-label="إغلاق">' + ic('close') + '</button></div>' +
        '<button class="om-pl-pickrow' + (d ? '' : ' is-off') + '" data-a="pick-book">' +
        '<span class="om-pl-pick-i">' + ic('book') + '</span>' +
        '<span class="om-pl-pick-t"><b dir="auto">' + esc(subj) + '</b>' +
        '<span>' + (d ? 'جاهز · ' + ltr(S.ar(T.pageCount()) + ' صفحة') : 'لسه مفيش كتاب') + '</span></span>' +
        '<span class="om-pl-pick-c">' + ic('chev') + '</span></button>' +
        '</div></div>';
    }
    return '';
  }

  function canNext(w) {
    if (w.step === 1) return !!(T.doc() || S.bookInfo(w).pages);
    if (w.step === 2) return pagesOf(w).length > 0;
    return true;
  }

  function stepBody(w) {
    var n = w.step;
    var h = '';
    if (n === 1) {
      h += '<div class="om-pl-card">' +
        '<label class="om-pl-lbl">عنوان الخطة</label>' +
        '<input class="om-pl-input" type="text" data-bind="title" value="' + esc(w.title) + '" placeholder="مثال: مراجعة الفصل الثالث" maxlength="60">' +
        '<button class="om-pl-pick" data-a="wiz-book">' +
        '<span class="om-pl-pick-i">' + ic('book') + '</span>' +
        '<span class="om-pl-pick-t"><b>' + esc(bookName()) + '</b><span>' +
        (T.doc() ? 'اضغط لاختيار ما ستذاكره' : 'اضغط لاختيار ما ستذاكره') + '</span></span>' +
        '<span class="om-pl-pick-c">' + ic('chev') + '</span></button>' +
        '</div>';
      return h;
    }
    if (n === 2) {
      var max = S.pagesMax(w);
      var pages = pagesOf(w);
      h += '<div class="om-pl-card">' +
        '<div class="om-pl-lbl">نطاق الصفحات للمذاكرة · ' + ltr(S.ar(w.from) + '–' + S.ar(w.to)) + '</div>' +
        '<div class="om-pl-two">' +
        '<div><label class="om-pl-lbl">من صفحة</label><input class="om-pl-input" type="number" inputmode="numeric" min="1" max="' + max + '" data-bind="from" value="' + w.from + '"></div>' +
        '<div><label class="om-pl-lbl">إلى صفحة</label><input class="om-pl-input" type="number" inputmode="numeric" min="1" max="' + max + '" data-bind="to" value="' + w.to + '"></div>' +
        '</div></div>';
      h += '<div class="om-pl-card"><div class="om-pl-lbl">الصفحات المطلوبة</div>' +
        '<button class="om-pl-opt' + (w.pageMode === 'unlearned' ? ' is-on' : '') + '" data-a="pl-mode" data-v="unlearned"><b>الصفحات غير المشروحة فقط</b><span>الصفحات اللي لسه ما اتشرحتش</span></button>' +
        '<button class="om-pl-opt' + (w.pageMode === 'all' ? ' is-on' : '') + '" data-a="pl-mode" data-v="all"><b>كل الصفحات</b><span>حتى اللي شرحتها</span></button>' +
        '<p class="om-pl-note">تم اختيار ' + ltr(S.ar(pages.length)) + ' صفحة' + (w.pageMode === 'unlearned' ? ' غير مشروحة' : '') + '</p>' +
        '</div>';
      return h;
    }
    if (n === 3) {
      var paces = [
        { v: 3, t: 'مريّح', s: 'على راحتك' },
        { v: 5, t: 'متوازن', s: 'تركيز ثابت' },
        { v: 8, t: 'سريع', s: 'مراجعة سريعة' }
      ];
      h += '<div class="om-pl-card">' +
        '<div class="om-pl-lbl">كم صفحة تقدر تقرأ في الساعة؟</div>' +
        '<div class="om-pl-stepper">' +
        '<button class="om-round" data-a="pace-inc" aria-label="زيادة السرعة">' + ic('plus') + '</button>' +
        '<div class="om-pl-step-v"><b>' + ltr(S.ar(w.pace)) + '</b><span>' + S.ar(w.pace) + ' صفحة / ساعة</span></div>' +
        '<button class="om-round" data-a="pace-dec" aria-label="تقليل السرعة">' + ic('minus') + '</button>' +
        '</div></div>';
      h += '<div class="om-pl-card"><div class="om-pl-lbl">مش متأكد؟ اختر سرعة</div>';
      paces.forEach(function (p) {
        h += '<button class="om-pl-opt om-pl-opt--pace' + (w.pace === p.v ? ' is-on' : '') + '" data-a="set-pace" data-v="' + p.v + '">' +
          (p.v === 5 ? '<span class="om-pl-tag">مُقترح</span>' : '') +
          '<b>' + esc(p.t) + '</b><span>' + esc(p.s) + '</span><i>' + ltr(S.ar(p.v) + '/h') + '</i></button>';
      });
      h += '</div>';
      h += '<div class="om-pl-card"><div class="om-pl-lbl">ساعات يوميًا</div>' +
        '<div class="om-pl-stepper">' +
        '<button class="om-round" data-a="hours-inc" aria-label="زيادة الساعات">' + ic('plus') + '</button>' +
        '<div class="om-pl-step-v"><b>' + ltr(S.ar(w.hours)) + '</b><span>' + (w.hours === 1 ? 'ساعة' : 'ساعة') + '</span></div>' +
        '<button class="om-round" data-a="hours-dec" aria-label="تقليل الساعات">' + ic('minus') + '</button>' +
        '</div></div>';
      return h;
    }
    if (n === 4) {
      h += '<div class="om-pl-card"><div class="om-pl-lbl">وقت المذاكرة</div>' +
        '<div class="om-pl-two">' +
        '<div><label class="om-pl-lbl">من</label><input class="om-pl-input" type="time" data-bind="start" value="' + esc(w.start) + '"></div>' +
        '<div><label class="om-pl-lbl">إلى</label><input class="om-pl-input" type="time" data-bind="end" value="' + esc(w.end) + '"></div>' +
        '</div></div>';
      h += '<div class="om-pl-card"><div class="om-pl-lbl">مدة الجلسة</div><div class="om-pl-chips">' +
        [25, 45, 60, 90].map(function (m) {
          return '<button class="om-pl-chip' + (w.len === m ? ' is-on' : '') + '" data-a="set-len" data-v="' + m + '">' + S.ar(m) + ' دقيقة تركيز</button>';
        }).join('') + '</div></div>';
      h += '<div class="om-pl-card"><div class="om-pl-lbl">نمط المذاكرة</div><div class="om-pl-chips">' +
        '<button class="om-pl-chip' + (w.style !== 'breaks' ? ' is-on' : '') + '" data-a="set-style" data-v="one">متواصلة</button>' +
        '<button class="om-pl-chip' + (w.style === 'breaks' ? ' is-on' : '') + '" data-a="set-style" data-v="breaks">استراحة كل 45 دقيقة</button>' +
        '</div></div>';
      if (w.style === 'breaks') {
        h += '<div class="om-pl-card"><div class="om-pl-lbl">مدة الراحة</div><div class="om-pl-chips">' +
          [5, 10, 15].map(function (m) {
            return '<button class="om-pl-chip' + (w.brk === m ? ' is-on' : '') + '" data-a="set-brk" data-v="' + m + '">' + S.ar(m) + ' دقائق راحة</button>';
          }).join('') + '</div></div>';
      }
      return h;
    }
    /* step 5 */
    var pages5 = pagesOf(w);
    var built = S.buildPlan(w);
    var sessN = built ? built.sessions.length : 0;
    var ed = endDate(w);
    h += '<div class="om-pl-card"><div class="om-pl-lbl">نوع الخطة</div><div class="om-pl-chips">' +
      '<button class="om-pl-chip' + (w.format === 'day' ? ' is-on' : '') + '" data-a="set-format" data-v="day">خطة يوم</button>' +
      '<button class="om-pl-chip' + (w.format !== 'day' ? ' is-on' : '') + '" data-a="set-format" data-v="week">خطة أسبوع</button>' +
      '</div></div>';
    h += '<div class="om-pl-card"><div class="om-pl-lbl">مراجعة</div>' +
      '<button class="om-pl-opt' + (w.finalReview ? ' is-on' : '') + '" data-a="toggle-review"><b>مراجعة نهائية</b>' +
      '<span>إضافة الصفحات المراجَعة مرة أخرى.</span></button></div>';
    h += '<div class="om-pl-card om-pl-sum">' +
      '<div class="om-pl-sum-h"><b>جاهزة للمعاينة</b><span class="om-pl-badge">' + ic('check') + '</span></div>' +
      '<div class="om-pl-sum-r"><span>' + ltr(S.ar(pages5.length)) + '</span><em>صفحات مشمولة</em></div>' +
      '<div class="om-pl-sum-r"><span>' + ltr(S.ar(sessN)) + '</span><em>الحد الأقصى للجلسات</em></div>' +
      '<div class="om-pl-sum-r"><span>' + ltr(S.ar(w.pace) + '/يوم') + '</span><em>سرعتك</em></div>' +
      '<div class="om-pl-sum-r"><span>' + ltr(esc(ed.txt)) + '</span><em>تنتهي بحلول</em></div>' +
      '</div>';
    return h;
  }

  /* ================= شاشة الخطة ================= */
  function vPlan() {
    var plan = S.state.plan;
    if (plan && !plan.approved) return draftView(plan);
    if (plan) return approvedView(plan);
    return emptyView();
  }

  function sheet(kind) {
    if (kind === 'draft') {
      return '<div class="om-pl-sheet"><div class="om-pl-sheet-c">' +
        '<div class="om-pl-sheet-i">' + ic('check') + '</div>' +
        '<b>خطوتك الجاية بقت واضحة</b>' +
        '<p>مسودتك جاهزة. راجع كل جلسة وعدّل براحتك، واعتمد الخطة لما تكون مناسبة ليك.</p>' +
        '<button class="om-btn" data-a="sheet-close">متابعة</button></div></div>';
    }
    if (kind === 'approved') {
      return '<div class="om-pl-sheet"><div class="om-pl-sheet-c">' +
        '<div class="om-pl-sheet-i">' + ic('star') + '</div>' +
        '<b>خطة صغيرة. بداية كبيرة.</b>' +
        '<p>خلاص اعتمدنا خطة وجلساتك جاهزة. خدها صفحة بصفحة، وإنت قدّها.</p>' +
        '<button class="om-btn" data-a="sheet-close">متابعة</button></div></div>';
    }
    return '';
  }

  function tasksToday() {
    var list = S.listTasks ? S.listTasks() : [];
    return list.filter(function (t) { return !t.done; });
  }

  function examsBlock() {
    var ex = S.state.exam;
    var h = '<div class="om-pl-sec"><b>الامتحانات القادمة</b><span>الإنقاذ يبدأ من هنا</span></div>';
    h += '<button class="om-pl-mini" data-a="go" data-to="exams">' + ic('plus') + 'إضافة امتحان</button>';
    if (!ex) h += '<div class="om-pl-empty"><b>الامتحانات القادمة</b><span>أضف الامتحانات للبقاء منظمًا.</span>' +
      '<button class="om-btn om-btn--sm om-btn--ghost" data-a="go" data-to="exams">إضافة امتحان</button></div>';
    return h;
  }

  function tasksBlock() {
    var t = tasksToday();
    var h = '<div class="om-pl-sec"><b>مهام اليوم</b><span>ابدأ بالأهم ثم علّم المنجز</span></div>';
    h += '<button class="om-pl-mini" data-a="go" data-to="tasks">عرض الكل</button>';
    if (!t.length) h += '<div class="om-pl-empty"><b>لا توجد مهام اليوم</b><span>ولّد خطة أسبوعية وستظهر المهام هنا</span></div>';
    else {
      t.slice(0, 5).forEach(function (x) {
        h += '<button class="om-pl-task" data-a="task-done" data-v="' + esc(x.id) + '"><span>' + ic('check') + '</span><b dir="auto">' + esc(x.title || '') + '</b></button>';
      });
    }
    return h;
  }

  function emptyView() {
    var h = '<div class="om-scroll"><div class="om-inner">';
    h += U.topbar('الخطة', 'جدولك الأسبوعي ومهام اليوم.');
    h += '<button class="om-pl-build" data-a="new-plan">' +
      '<span class="om-pl-build-i">' + ic('calendar') + '</span>' +
      '<span class="om-pl-build-t"><b>بناء خطة مخصصة</b><span>ابنِ جدول مذاكرة يناسبك.</span></span>' +
      '<span class="om-pl-build-c">' + ic('chev') + '</span></button>';
    h += '<div class="om-pl-sec"><b>خططك</b><span>افتح أي خطة لعرض جلساتها ومهامها فقط.</span></div>';
    h += '<div class="om-pl-empty"><b>لا توجد خطط مذاكرة بعد</b><span>أنشئ خطة عندما تكون مستعدًا لتنظيم مذاكرتك.</span></div>';
    h += tasksBlock();
    h += examsBlock();
    h += '<div class="om-gap-l"></div></div></div>';
    return h;
  }

  function planCard(plan) {
    var ps = S.planStats(plan);
    return '<div class="om-pl-card2">' +
      '<div class="om-pl-card2-h"><span class="om-pl-active">خطة نشطة</span></div>' +
      '<b class="om-pl-card2-t" dir="auto">' + esc(plan.title || 'خطة مذاكرة') + '</b>' +
      '<div class="om-pl-card2-m">خطة مخصصة</div>' +
      '<div class="om-pl-card2-s">الجلسات: ' + ltr(S.ar(ps.total)) + '</div>' +
      '<div class="om-pl-card2-b">' +
      '<button class="om-btn om-btn--sm om-btn--ghost" data-a="plan-open">عرض الخطة</button>' +
      '<button class="om-btn om-btn--sm" data-a="plan-start">ابدأ المذاكرة</button>' +
      '</div></div>';
  }

  function dayGroupsHtml(plan, opts) {
    opts = opts || {};
    var groups = S.dayGroups(plan);
    var nx = S.nextSession(plan);
    var h = '';
    groups.forEach(function (g, gi) {
      h += '<div class="om-pl-day">' +
        '<div class="om-pl-day-h"><b>' + (gi === 0 ? 'هذا الأسبوع' : 'اليوم ' + S.ar(gi + 1)) + '</b>' +
        '<span>' + (gi === 0 ? 'اليوم ' + S.ar(1) : esc(S.relDay(g.date))) + '</span></div>' +
        '<div class="om-pl-day-m">الجلسات: ' + ltr(S.ar(g.sessions.length)) + ' · ' + ltr(S.ar(g.sessions.reduce(function (a, s) { return a + (s.len || 0); }, 0)) + ' دقيقة') + '</div>';
      g.sessions.forEach(function (s) {
        h += '<div class="om-pl-sess' + (s.done ? ' is-done' : '') + (nx && nx.i === s.i && !opts.draft ? ' is-next' : '') + '">' +
          '<div class="om-pl-sess-m"><b>جلسة ' + S.ar(s.i) + ': ص ' + ltr(S.ar(s.from) + '–' + S.ar(s.to)) + '</b>' +
          '<span>ص ' + ltr(S.ar(s.from) + '–' + S.ar(s.to)) + '</span></div>' +
          '<div class="om-pl-sess-t"><b>' + ltr(esc(S.fmtClockLatn(s.start))) + '</b><span>' + ltr(S.ar(s.len) + ' دقيقة') + '</span></div>' +
          (opts.draft
            ? '<div class="om-pl-sess-b"><button class="om-pl-ib" data-a="plan-del-sess" data-v="' + s.i + '" aria-label="حذف">' + ic('trash') + '</button>' +
            '<button class="om-pl-ib" data-a="plan-edit" aria-label="تعديل">' + ic('edit') + '</button></div>'
            : '<button class="om-pl-ib om-pl-ib--go" data-a="start-session" data-v="' + s.i + '" aria-label="ابدأ الجلسة">' + (s.done ? ic('check') : ic('play')) + '</button>') +
          '</div>';
      });
      h += '</div>';
    });
    return h;
  }

  function draftView(plan) {
    var ps = S.planStats(plan);
    var h = '<div class="om-scroll"><div class="om-inner">';
    h += U.topbar(plan.title || 'خطة مذاكرة', 'جاهزة للمعاينة');
    h += '<div class="om-pl-warn">هذه الخطة هي مسودة للمعاينة فقط. لن يتم إنشاء مهام أو تنبيهات فعلية حتى تقوم باعتمادها.</div>';
    h += '<div class="om-pl-two2">' +
      '<div class="om-pl-stat"><b>' + ltr(S.ar(plan.covered || 0)) + '</b><span>صفحات مشمولة</span></div>' +
      '<div class="om-pl-stat"><b>' + ltr(S.ar(ps.total)) + '</b><span>إجمالي الجلسات</span></div>' +
      '</div>';
    h += '<div class="om-pl-tags"><span>' + (plan.format === 'day' ? 'خطة يوم' : 'خطة أسبوع') + '</span>' +
      '<span>تنتهي بحلول ' + ltr(esc(plan.endsISO || endDate(wiz()).iso)) + '</span></div>';
    h += dayGroupsHtml(plan, { draft: true });
    h += '<div class="om-gap-l"></div></div></div>';
    h += '<div class="om-bar"><button class="om-btn" data-a="plan-approve">اعتماد الخطة</button></div>';
    h += sheet(S.state.ui.planSheet === 'draft' ? 'draft' : '');
    return h;
  }

  function approvedView(plan) {
    var ps = S.planStats(plan);
    var nx = S.nextSession(plan);
    var h = '<div class="om-scroll"><div class="om-inner">';
    h += U.topbar(plan.title || 'خطة مذاكرة', 'اكتمل بنسبة ' + S.ar(ps.pct) + '%');
    h += '<div class="om-pl-stats">' +
      '<div><b>' + ltr(S.ar(ps.pct) + '%') + '</b><span>النسبة</span></div>' +
      '<div><b>' + ltr(S.ar(ps.done)) + '</b><span>المكتملة</span></div>' +
      '<div><b>' + ltr(S.ar(Math.max(0, ps.total - ps.done))) + '</b><span>المتبقية</span></div>' +
      '<div><b>' + ltr(S.ar(ps.total)) + '</b><span>إجمالي الجلسات</span></div>' +
      '</div>';
    if (nx) {
      h += '<div class="om-pl-next"><div class="om-pl-next-h">الجلسة القادمة</div>' +
        '<div class="om-pl-next-b"><b>جلسة ص ' + ltr(S.ar(nx.from) + '–' + S.ar(nx.to)) + '</b>' +
        '<span>جلسة ' + S.ar(nx.i) + ': ص ' + ltr(S.ar(nx.from) + '–' + S.ar(nx.to)) + '</span>' +
        '<em>' + ltr(S.ar(nx.len) + ' دقيقة') + '</em></div>' +
        '<button class="om-btn" data-a="start-session" data-v="' + nx.i + '">ابدأ المذاكرة</button></div>';
    }
    h += dayGroupsHtml(plan);
    h += tasksBlock();
    h += '<div class="om-gap-l"></div></div></div>';
    h += sheet(S.state.ui.planSheet === 'approved' ? 'approved' : '');
    if (S.state.ui.afterBreak) {
      h += '<div class="om-pl-sheet"><div class="om-pl-sheet-c">' +
        '<div class="om-pl-sheet-i">' + ic('check') + '</div>' +
        '<b>اكتملت مرحلة المذاكرة!</b>' +
        '<p>أنت تبني شيئاً رائعاً 🏆</p>' +
        '<button class="om-btn" data-a="after-break-done">إكمال الجلسة</button></div></div>';
    }
    return h;
  }

  /* ================= الأفعال ================= */
  function act(name, v) {
    var w = wiz();
    switch (name) {
      case 'new-plan':
        S.state.wizard = S.defaults().wizard;
        S.save(); go('wizard'); return true;
      case 'wiz-next':
        if (!canNext(w)) return true;
        w.step = Math.min(STEPS, w.step + 1);
        S.save(); rr(); return true;
      case 'wiz-back':
        w.step = Math.max(1, w.step - 1);
        S.save(); rr(); return true;
      case 'wiz-book':
        S.state.ui.planPick = 'subject'; S.save(); rr(); return true;
      case 'pick-subject':
        S.state.ui.planPick = 'book'; S.save(); rr(); return true;
      case 'pick-book':
        S.state.ui.planPick = ''; S.save(); rr(); return true;
      case 'pick-close':
        S.state.ui.planPick = ''; S.save(); rr(); return true;
      case 'pl-mode':
        w.pageMode = v === 'all' ? 'all' : 'unlearned';
        w.unlearned = w.pageMode === 'unlearned';
        S.save(); rr(); return true;
      case 'pace-inc':
        w.pace = Math.min(20, (w.pace || 5) + 1); S.save(); rr(); return true;
      case 'pace-dec':
        w.pace = Math.max(1, (w.pace || 5) - 1); S.save(); rr(); return true;
      case 'set-pace':
        w.pace = Math.max(1, Math.min(20, +v || 5)); S.save(); rr(); return true;
      case 'hours-inc':
        w.hours = Math.min(12, (w.hours || 2) + 1); S.save(); rr(); return true;
      case 'hours-dec':
        w.hours = Math.max(1, (w.hours || 2) - 1); S.save(); rr(); return true;
      case 'set-len':
        w.len = +v || 45; S.save(); rr(); return true;
      case 'set-style':
        w.style = v === 'one' ? 'one' : 'breaks'; S.save(); rr(); return true;
      case 'set-brk':
        w.brk = +v || 10; S.save(); rr(); return true;
      case 'set-format':
        w.format = v === 'day' ? 'day' : 'week'; S.save(); rr(); return true;
      case 'toggle-review':
        w.finalReview = !w.finalReview; S.save(); rr(); return true;
      case 'gen-plan': {
        if (!T.doc()) { go('import'); return true; }
        var plan = S.buildPlan(w);
        if (!plan) { rr(); return true; }
        plan.approved = false;
        plan.format = w.format || 'week';
        plan.endsISO = endDate(w).iso;
        S.state.plan = plan;
        S.state.ui.planSheet = 'draft';
        S.state.timer = null;
        S.save();
        go('plan');
        return true;
      }
      case 'plan-approve':
        if (S.state.plan) {
          S.state.plan.approved = true;
          S.state.ui.planSheet = 'approved';
          S.save();
          if (window.OMEXTRA) window.OMEXTRA.notify('خطتك جاهزة', 'خطة «' + (S.state.plan.title || 'مذاكرة') + '» معتمدة وجلساتها جاهزة.');
          rr();
        }
        return true;
      case 'plan-del-sess': {
        var p = S.state.plan;
        if (!p) return true;
        p.sessions = p.sessions.filter(function (s) { return s.i !== +v; });
        p.sessions.forEach(function (s, k) { s.i = k + 1; });
        S.save(); rr(); return true;
      }
      case 'plan-open':
        go('plan'); return true;
      case 'plan-start': {
        var pn = S.state.plan;
        var nx = pn ? S.nextSession(pn) : null;
        if (nx) { S.state.session = { i: nx.i }; S.save(); go('session'); }
        return true;
      }
      case 'after-break-done': {
        S.state.ui.afterBreak = 0;
        var pa = S.state.plan;
        var nxa = pa ? S.nextSession(pa) : null;
        S.save();
        if (nxa) { S.state.session = { i: nxa.i }; S.save(); go('session'); }
        else rr();
        return true;
      }
      case 'sheet-close':
        S.state.ui.planSheet = ''; S.save(); rr(); return true;
      case 'task-done':
        S.doneTask(v); rr(); return true;
    }
    return false;
  }

  U.wizard = vWizard;
  U.plan = vPlan;
  window.OMPLAN = { view: vPlan, wizard: vWizard, act: act };
})();
/* أمنية — الإعدادات وحسابي، بالكلام المنقول من screens/settings-ar.md و profile-ar.md */
(function () {
  'use strict';
  var S = window.OMS, T = window.OMT, U = window.OMUI;
  var ic = U.ic, esc = U.esc, ltr = U.ltr;

  function rr() { if (window.Omnia) window.Omnia.render(); }
  function go(p) { if (window.Omnia) window.Omnia.go(p); }
  var LANGS = ['العربية', 'English', 'Français'];
  var THEMES = ['النظام', 'فاتح', 'داكن'];
  var VOICES = ['Tina', 'Cindy', 'Liora Mira', 'Raymond', 'Zane', 'Katerina', 'Ryan', 'Mia', 'Cici',
    'Theo Calm', 'Serena', 'Maia', 'Evan', 'Qiao', 'Momo', 'Wil', 'Angel', 'Li Cassian', 'Joyner',
    'Gold', 'Jennifer', 'Aiden', 'Mione', 'Sunny', 'Dylan', 'Eric', 'Peter', 'Joseph Chen', 'Marcus',
    'Li', 'Rocky', 'Kiki', 'Sohee', 'Eliška', 'Alek', 'Arda', 'Dolce', 'Lenn', 'Ono Anna', 'Sonrisa',
    'Bodega', 'Andre', 'Radio Gol', 'Rizky', 'Roya', 'Hana', 'Jakub', 'Griet', 'Marina', 'Siiri',
    'Ingrid', 'Sigga', 'Bea', 'Chloe', 'Emilien', 'longanlingxin'];

  function ui() { var s = S.state.ui; if (!s.lang) s.lang = 'العربية'; if (!s.theme) s.theme = 'داكن'; return s; }

  /* ---------------- الإعدادات ---------------- */
  function vSettings() {
    var st = S.state, u = ui();
    var h = '<div class="om-scroll"><div class="om-inner">';
    h += U.topbar('الإعدادات', 'تفضيلات التطبيق والحساب');

    h += '<div class="om-set-h2">تفضيلات المذاكرة</div>';
    h += '<div class="om-set-card">' +
      '<div class="om-set-row"><div><b>إشعارات المهام والامتحانات والمذاكرة</b>' +
      '<span>' + (st.ui.notify ? 'الإشعارات مفعلة على الجهاز ده.' : 'الإشعارات غير مفعلة. فعّلها هنا أو عند بدء مؤقت مذاكرة.') + '</span></div>' +
      '<button class="om-set-sw' + (st.ui.notify ? ' is-on' : '') + '" data-a="toggle-notify" aria-label="إشعارات المهام والامتحانات والمذاكرة"><i></i></button></div>' +
      '<div class="om-set-row"><div><b>إظهار المصادر في ردود AI</b>' +
      '<span>بيوريك الصفحة اللي الكلام منها.</span></div>' +
      '<button class="om-set-sw' + (st.ui.sources !== 0 ? ' is-on' : '') + '" data-a="toggle-sources" aria-label="إظهار المصادر في ردود AI"><i></i></button></div>' +
      '</div>';

    h += '<div class="om-set-h2">اللغة والمظهر</div>';
    h += '<div class="om-set-card">' +
      '<p class="om-set-note" dir="ltr" style="text-align:start">Arabic and RTL layout are supported.</p>' +
      '<div class="om-set-chips">' + LANGS.map(function (l) {
        return '<button class="om-set-chip' + (u.lang === l ? ' is-on' : '') + '" data-a="set-lang" data-v="' + esc(l) + '">' + esc(l) + '</button>';
      }).join('') + '</div>' +
      '<div class="om-set-chips">' + THEMES.map(function (t) {
        return '<button class="om-set-chip' + (u.theme === t ? ' is-on' : '') + '" data-a="set-theme" data-v="' + esc(t) + '">' + esc(t) + '</button>';
      }).join('') + '</div>' +
      '<p class="om-set-note">المظهر الفاتح لسه مش جاهز في النسخة دي؛ اختياره بيتحفظ وهيتفعّل مع تحديث المظهر.</p>' +
      '</div>';

    h += '<div class="om-set-h2">صوت المعلّم المباشر</div>';
    h += '<div class="om-set-card">' +
      '<p class="om-set-note">الصوت ده هيتحفظ لجلسة المعلّم المباشر الجاية.</p>' +
      '<div class="om-set-chips om-set-chips--wrap">' + VOICES.map(function (v) {
        return '<button class="om-set-chip' + (st.ai.voice === v ? ' is-on' : '') + '" data-a="set-voice" data-v="' + esc(v) + '">' + esc(v) + '</button>';
      }).join('') + '</div></div>';

    h += '<div class="om-set-h2">المفتاح والبيانات</div>';
    h += '<div class="om-set-card">' +
      '<div class="om-set-row" style="display:block">' +
      '<b>مفتاح Gemini</b><span>المفتاح بيتخزن على جهازك بس، ومش بيتبعت لأي حاجة غير جوجل.</span>' +
      '<div class="om-field" style="margin-top:10px"><input type="password" data-bind="aikey" value="' + esc(st.ai.key) + '" placeholder="الصق المفتاح هنا" dir="ltr" style="text-align:left;direction:ltr"></div>' +
      '<div class="om-pc-btns" style="margin-top:10px"><button class="om-btn om-btn--sm" data-a="save-key">' + (st.ai.checking ? 'بجرب المفتاح…' : 'احفظ واختبر المفتاح') + '</button>' +
      (S.hasKey() ? '<button class="om-btn om-btn--sm om-btn--ghost" data-a="clear-key">امسحه</button>' : '') +
      '</div></div>' +
      '<div class="om-set-row"><div><b>الخلفية</b><span>صورة مخففة ورا الشاشات</span></div>' +
      '<div style="display:flex;gap:6px"><button class="om-set-link" data-a="wall-default">الافتراضية</button>' +
      '<button class="om-set-link" data-a="wall-pick">صورة</button>' +
      '<button class="om-set-link" data-a="wall-off">شيل</button></div></div>' +
      '<input type="file" accept="image/*" id="om-wallfile" class="om-hidden">' +
      '</div>';

    h += '<div class="om-set-h2">الحساب</div>';
    h += '<div class="om-set-card">' +
      '<button class="om-set-linkrow" data-a="go" data-to="profile">' + ic('page') + '<span>حسابي</span>' + ic('chev') + '</button>' +
      '<button class="om-set-linkrow" data-a="go" data-to="progress">' + ic('gauge') + '<span>التقدم</span>' + ic('chev') + '</button>' +
      '<button class="om-set-linkrow" data-a="go" data-to="weak">' + ic('chart') + '<span>نقاط الضعف</span>' + ic('chev') + '</button>' +
      '<button class="om-set-linkrow" data-a="go" data-to="plan">' + ic('calendar') + '<span>الخطة</span>' + ic('chev') + '</button>' +
      '</div>';

    h += '<div class="om-gap-l"></div></div></div>';
    return h;
  }

  /* ---------------- حسابي ---------------- */
  function vProfile() {
    var st = S.state;
    var q = (function () {
      var r = 0, w = 0;
      Object.keys(st.marks || {}).forEach(function (k) { r += (st.marks[k].right || 0); w += (st.marks[k].wrong || 0); });
      return { r: r, w: w, pct: (r + w) ? Math.round((r * 100) / (r + w)) : 0 };
    })();
    var tasks = S.listTasks ? S.listTasks() : [];
    var done = tasks.filter(function (t) { return t.done; }).length;
    var dp = (function () {
      var n = T.pageCount(), l = Object.keys(st.learned || {}).length;
      return n ? Math.round((l / n) * 100) : 0;
    })();
    var h = '<div class="om-scroll"><div class="om-inner">';
    h += U.topbar('حسابي', 'ملفك وخياراتك الدراسية');
    h += '<div class="om-pf-head">' +
      '<div class="om-pf-av">' + esc('م') + '</div>' +
      '<div class="om-pf-id"><b>محمد عصام</b><span>حساب محلي على جهازك</span>' +
      '<em>' + esc(T.doc() ? String(T.doc().name || '').replace(/\.pdf$/i, '') : 'لسه مفيش كتاب') + '</em></div>' +
      '<span class="om-pf-badge">مجانية</span></div>';

    h += '<div class="om-set-h2">الملف الدراسي</div>';
    h += '<div class="om-set-card">' +
      '<div class="om-pf-stats">' +
      '<div><b>' + ltr(S.ar(dp) + '%') + '</b><span>التقدم</span></div>' +
      '<div><b>' + ltr(S.ar(q.pct) + '%') + '</b><span>Quiz</span></div>' +
      '<div><b>' + ltr(S.ar(S.streak())) + '</b><span>Streak</span></div>' +
      '<div><b>' + ltr(S.ar(done) + '/' + S.ar(tasks.length)) + '</b><span>Tasks</span></div>' +
      '</div></div>';

    h += '<div class="om-set-h2">الاشتراك</div>';
    h += '<div class="om-set-card"><div class="om-set-row"><div><b>مجانية</b>' +
      '<span>نشط · كل الميزات مفتوحة، من غير أي حد أقصى. المفتاح بتاعك إنت.</span></div></div>' +
      '<div class="om-set-note">مفيش اشتراك مدفوع في النسخة دي، ومفيش حدود على عدد الشروحات أو الكتب.</div></div>';

    h += '<div class="om-set-h2">اختصارات</div>';
    h += '<div class="om-set-card">' +
      row('progress', 'التقدم') + row('weak', 'نقاط الضعف') + row('plan', 'الخطة') +
      row('settings', 'الإعدادات') +
      '<button class="om-set-linkrow" data-a="reset-guide">' + ic('refresh') + '<span>إعادة دليل المذاكرة</span>' + ic('chev') + '</button>' +
      '</div>';

    h += '<div class="om-gap-l"></div></div></div>';
    return h;
  }
  function row(to, label) {
    return '<button class="om-set-linkrow" data-a="go" data-to="' + to + '"><span>' + esc(label) + '</span>' + ic('chev') + '</button>';
  }

  function act(name, v) {
    var u = ui();
    switch (name) {
      case 'set-lang': u.lang = v; S.save(); rr(); return true;
      case 'set-theme':
        u.theme = v; S.save();
        if (window.Omnia && window.Omnia.theme) window.Omnia.theme();
        rr(); return true;
      case 'set-voice': S.state.ai.voice = v; S.save(); rr(); return true;
      case 'reset-guide': S.state.ui.seenIntro = 0; S.save(); rr(); return true;
    }
    return false;
  }

  U.settings = vSettings;
  U.profile = vProfile;
  window.OMSET = { act: act };
})();
/* أمنية — الإشعارات والامتحانات والتذكيرات، من screens/prof-notifications-ar.md،
   prof-exams-ar.md و prof-reminders-ar.md */
(function () {
  'use strict';
  var S = window.OMS, T = window.OMT, U = window.OMUI;
  var ic = U.ic, esc = U.esc, ltr = U.ltr;
  var MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  var FULL = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

  function rr() { if (window.Omnia) window.Omnia.render(); }
  function dayTxt(ts) {
    var d = new Date(ts);
    return FULL[d.getDay()] + '، ' + S.ar(d.getDate()) + ' ' + MONTHS[d.getMonth()];
  }
  function st() {
    var s = S.state;
    if (!s.notifs) s.notifs = [];
    if (!s.reminders) s.reminders = [];
    if (!s.examList) s.examList = [];
    if (!s.ui.rem) s.ui.rem = { title: '', body: '', at: '', repeat: 'none', link: 'none' };
    return s;
  }

  /* ---------------- الإشعارات ---------------- */
  function vNotifs() {
    var s = st();
    var list = s.notifs.slice().reverse();
    var unread = list.filter(function (n) { return !n.read; }).length;
    var h = '<div class="om-scroll"><div class="om-inner">';
    h += U.topbar('الإشعارات', 'تنبيهات الخطة، الامتحانات، والاشتراك.');
    h += '<div class="om-nt-bar"><div><b>' + ltr(S.ar(unread)) + '</b><span>إشعارات غير مقروءة</span></div>' +
      (unread ? '<button class="om-set-link" data-a="nt-read">تعليم الكل كمقروء</button>' : '') + '</div>';
    if (!list.length) {
      h += '<div class="om-pl-empty"><b>لا توجد إشعارات</b><span>لما يبدأ كتابك أو خطتك، الإشعار بيظهر هنا.</span></div>';
    } else {
      list.forEach(function (n) {
        h += '<div class="om-nt' + (n.read ? '' : ' is-new') + '"><b dir="auto">' + esc(n.title) + '</b>' +
          '<p dir="auto">' + esc(n.body) + '</p><span>' + dayTxt(n.at) + '</span></div>';
      });
    }
    h += '<div class="om-gap-l"></div></div></div>';
    return h;
  }

  /* ---------------- الامتحانات ---------------- */
  function vExams() {
    var s = st();
    var up = s.examList.filter(function (e) { return !e.done; });
    var h = '<div class="om-scroll"><div class="om-inner">';
    h += U.topbar('الامتحانات', 'جدول الامتحانات القادمة.');
    h += '<div class="om-set-h2">الامتحانات القادمة</div>';
    if (!up.length) {
      h += '<div class="om-pl-empty"><b>لا توجد امتحانات قادمة حاليًا.</b><span>أضف امتحانك، وهيتحسب في خطتك وتذكيراتك.</span></div>';
    } else {
      up.forEach(function (e) {
        h += '<div class="om-ex"><div class="om-ex-d"><b>' + ltr(S.ar(e.day)) + '</b><span>' + esc(e.mon || '') + '</span></div>' +
          '<div class="om-ex-t"><b dir="auto">' + esc(e.title) + '</b><span>' + esc(e.subject || '') + '</span></div></div>';
      });
    }
    h += '<div class="om-set-h2">كل الامتحانات</div>';
    if (!s.examList.length) {
      h += '<div class="om-pl-empty"><b>لا توجد امتحانات قادمة</b><span>لا توجد امتحانات قادمة حاليًا.</span></div>';
    }
    h += '<div class="om-gap"></div>';
    h += '<div class="om-set-h2">إضافة امتحان</div><div class="om-set-card">' +
      '<div class="om-field"><label>اسم الامتحان</label><input type="text" data-bind="extitle" value="' + esc(s.ui.exTitle || '') + '" placeholder="مثال: امتحان الفصل الثالث"></div>' +
      '<div class="om-field" style="margin-top:8px"><label>التاريخ</label><input type="date" data-bind="exdate" value="' + esc(s.ui.exDate || '') + '"></div>' +
      '<div class="om-pc-btns" style="margin-top:10px"><button class="om-btn om-btn--sm" data-a="ex-add">إضافة امتحان</button></div></div>';
    h += '<div class="om-gap-l"></div></div></div>';
    return h;
  }

  /* ---------------- التذكيرات ---------------- */
  function vReminders() {
    var s = st();
    var r = s.ui.rem;
    var perm = (window.Notification && Notification.permission) || 'default';
    var h = '<div class="om-scroll"><div class="om-inner">';
    h += U.topbar('التذكيرات', 'نظّم تنبيهات المذاكرة وتابع كل جلسة بوضوح.');
    h += '<div class="om-rem-hero"><div class="om-rem-hero-i">' + ic('clock') + '</div>' +
      '<div><b>خليك ملتزم بميعادك</b><span>اسمح بإشعارات الجهاز لتنبيهات جلسات المذاكرة والراحة.</span></div></div>' +
      '<button class="om-btn om-btn--sm' + (perm === 'granted' ? ' om-btn--ghost' : '') + '" data-a="rem-perm" style="margin-top:10px;width:100%">' +
      (perm === 'granted' ? 'الإشعارات مسموحة' : 'السماح بالإشعارات') + '</button>' +
      '<p class="om-set-note">التنبيهات بتشتغل والتطبيق مفتوح بس. مفيش تنبيه بيوصل والتطبيق مقفول.</p>';

    h += '<div class="om-set-h2">تذكير جديد</div><div class="om-set-card">' +
      '<div class="om-field"><label>العنوان</label><input type="text" data-bind="remtitle" value="' + esc(r.title) + '" placeholder="مثال: مراجعة الفصل الثالث"></div>' +
      '<div class="om-field" style="margin-top:8px"><label>التفاصيل</label><input type="text" data-bind="rembody" value="' + esc(r.body) + '" placeholder="اختياري"></div>' +
      '<div class="om-field" style="margin-top:8px"><label>وقت التذكير</label>' +
      '<input type="datetime-local" data-bind="remat" value="' + esc(r.at) + '"></div>' +
      '<p class="om-set-note">' + (r.at ? 'التذكير في ' + ltr(esc(r.at.replace('T', ' '))) : 'لم يتم اختيار تاريخ') + '</p>' +
      '<div class="om-set-h2" style="margin-top:6px">التكرار</div><div class="om-set-chips">' +
      [['none', 'بدون تكرار'], ['day', 'كل يوم'], ['week', 'كل أسبوع']].map(function (o) {
        return '<button class="om-set-chip' + (r.repeat === o[0] ? ' is-on' : '') + '" data-a="rem-repeat" data-v="' + o[0] + '">' + o[1] + '</button>';
      }).join('') + '</div>' +
      '<div class="om-set-h2" style="margin-top:6px">ربط التذكير بـ</div><div class="om-set-chips">' +
      [['none', 'بدون ربط'], ['task', 'مهمة مذاكرة'], ['exam', 'امتحان']].map(function (o) {
        return '<button class="om-set-chip' + (r.link === o[0] ? ' is-on' : '') + '" data-a="rem-link" data-v="' + o[0] + '">' + o[1] + '</button>';
      }).join('') + '</div>' +
      '<div class="om-pc-btns" style="margin-top:12px"><button class="om-btn om-btn--sm" data-a="rem-add">إضافة تذكير</button></div>' +
      '</div>';

    h += '<div class="om-set-h2">تذكيراتك</div>';
    if (!s.reminders.length) {
      h += '<div class="om-pl-empty"><b>لا توجد تذكيرات</b><span>أنشئ تذكيرًا للبقاء على المسار.</span></div>';
    } else {
      s.reminders.slice().reverse().forEach(function (x) {
        h += '<div class="om-rem"><div><b dir="auto">' + esc(x.title) + '</b>' +
          '<span>' + ltr(esc(x.at.replace('T', ' '))) + (x.repeat === 'day' ? ' · كل يوم' : x.repeat === 'week' ? ' · كل أسبوع' : '') + '</span></div>' +
          '<button class="om-pl-ib" data-a="rem-del" data-v="' + esc(x.id) + '" aria-label="حذف">' + ic('trash') + '</button></div>';
      });
    }
    h += '<div class="om-gap-l"></div></div></div>';
    return h;
  }

  function act(name, v) {
    var s = st();
    switch (name) {
      case 'nt-read':
        (s.notifs || []).forEach(function (n) { n.read = 1; });
        S.save(); rr(); return true;
      case 'ex-add': {
        var t = String(s.ui.exTitle || '').trim();
        var d = String(s.ui.exDate || '');
        if (!t || !d) return true;
        var dt = new Date(d + 'T09:00:00');
        s.examList.push({ id: 'ex' + Date.now().toString(36), title: t, day: dt.getDate(), mon: MONTHS[dt.getMonth()], date: d, done: 0 });
        s.examList.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
        s.ui.exTitle = ''; s.ui.exDate = '';
        S.save(); rr(); return true;
      }
      case 'rem-perm':
        if (window.Notification && Notification.requestPermission) {
          Notification.requestPermission().then(function (p) {
            s.ui.notify = p === 'granted' ? 1 : 0;
            S.save(); rr();
          });
        }
        return true;
      case 'rem-repeat':
        s.ui.rem.repeat = v; S.save(); rr(); return true;
      case 'rem-link':
        s.ui.rem.link = v; S.save(); rr(); return true;
      case 'rem-add': {
        var r = s.ui.rem;
        if (!String(r.title || '').trim() || !r.at) return true;
        s.reminders.push({ id: 'rm' + Date.now().toString(36), title: r.title, body: r.body, at: r.at, repeat: r.repeat, link: r.link });
        s.ui.rem = { title: '', body: '', at: '', repeat: 'none', link: 'none' };
        S.save(); rr(); return true;
      }
      case 'rem-del':
        s.reminders = s.reminders.filter(function (x) { return x.id !== v; });
        S.save(); rr(); return true;
    }
    return false;
  }

  /* إشعار حقيقي لما يحصل حدث في التطبيق */
  function notify(title, body) {
    var s = S.state;
    if (!s.notifs) s.notifs = [];
    s.notifs.push({ title: title, body: body, at: Date.now(), read: 0 });
    if (s.notifs.length > 60) s.notifs = s.notifs.slice(-60);
    S.save();
  }

  U.notifications = vNotifs;
  U.exams = vExams;
  U.reminders = vReminders;
  window.OMEXTRA = { act: act, notify: notify };
})();
/* أمنية — app shell, router and events */
(function () {
  'use strict';
  var S = window.OMS;
  var U = window.OMUI;
  var OM = S.DATA;

  var app = null;
  var rootEl = null;
  var ticker = null;
  var beatTimer = null;
  var backStack = [];   /* احتياطي لو المتصفح مش بيدعم pushState */
  var realHist = 0;     /* كام شاشة دخلناها في تاريخ المتصفح نفسه */

  /* ---------------- wall ---------------- */
  function applyWall() {
    if (!app) return;
    var ui = S.state.ui;
    if (ui.wall === 'off') {
      app.classList.remove('om-app--wall');
      app.style.removeProperty('--wall-img');
      return;
    }
    app.classList.add('om-app--wall');
    var url = ui.wall === 'custom' && ui.wallSrc ? ui.wallSrc : (window.__OMNIA_WALL_URL || ((window.__OMNIA_ASSETS || './assets/') + 'wall-default.webp'));
    /* a relative url() inside a custom property resolves against the stylesheet, not the page */
    app.style.setProperty('--wall-img', 'url("' + S.absUrl(url) + '")');
  }

  /* ---------------- render ---------------- */
  function currentView() {
    var p = U.nav.page;
    if (window.OMMOD) { var mv = window.OMMOD.view(p); if (mv) return mv; }
    if (window.OMBOOK) { var bv = window.OMBOOK.view(p); if (bv) return bv; }
    if (window.OMSTUDY) { var extra = window.OMSTUDY.view(p); if (extra) return extra; }
    if (p === 'wizard') return U.wizard();
    if (p === 'plan') return U.plan();
    if (p === 'timer') return U.timer();
    if (p === 'explain') return U.explain();
    if (p === 'weak') return U.weak();
    if (p === 'quiz') return U.quizView();
    if (p === 'map') return U.map();
    if (p === 'settings') return U.settings();
    if (p === 'profile') return U.profile();
    if (p === 'notifications') return U.notifications();
    if (p === 'exams') return U.exams();
    if (p === 'reminders') return U.reminders();
    if (p === 'hub') return U.hub();
    if (p === 'progress') return U.progress();
    if (p === 'session') return U.session();
    if (p === 'import') return U.importView();
    if (p === 'lesson') return U.lesson();
    if (p === 'summary') return U.summary();
    if (p === 'solve') return U.solve();
    if (p === 'flash') return U.flash();
    if (p === 'focus') return U.focus();
    if (p === 'success') return U.success();
    return U.home();
  }

  function render(keepScroll) {
    if (!app) return;
    var sc = keepScroll && app.querySelector('.om-scroll');
    var pos = sc ? sc.scrollTop : 0;
    var sheet = U.sheet();
    app.innerHTML = currentView() + sheet + (U.printLayer ? U.printLayer() : '') + fileInput();
    applyTheme();
    if (pos) {
      var ns = app.querySelector('.om-scroll');
      if (ns) ns.scrollTop = pos;
    }
  }

  /* one file input for the whole app, always in the DOM:
     a label can point at it from any screen, and it is clipped rather than display:none,
     which is the shape iOS Safari will open a picker from */
  function fileInput() {
    return '<input type="file" accept="application/pdf,.pdf,application/x-pdf" id="om-bookfile" class="om-filehide" aria-label="اختار ملف PDF">';
  }

  /* تاريخ المتصفح نفسه: زر الرجوع في أندرويد وإيماءة الرجوع في المتصفح يمشوا في شاشات التطبيق */
  function pushPage(page) {
    try {
      window.history.pushState({ omPage: page }, '', '#' + page);
      realHist++;
    } catch (e) {
      backStack.push(page);
      if (backStack.length > 20) backStack.shift();
    }
  }

  function go(page, opts) {
    opts = opts || {};
    if (opts.replace) {
      try { window.history.replaceState({ omPage: page }, '', '#' + page); } catch (e) {}
    } else if (U.nav.page !== page && !opts.noHist) pushPage(page);
    U.nav.page = page;
    U.nav.sheet = null;
    render();
    if (opts.top !== false) {
      var sc = app.querySelector('.om-scroll');
      if (sc) sc.scrollTop = 0;
    }
  }

  function scrollToStep(n) {
    if (!app) return;
    var el = app.querySelector('#om-step-' + n);
    var sc = app.querySelector('.om-scroll');
    if (!el || !sc) return;
    var top = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
    sc.scrollTop = Math.max(0, top - 8);
  }

  /* ---------------- book upload ---------------- */
  function uploadBook(file) {
    if (!file) return;
    if (!window.OMP) {
      S.state.ui.pdfErr = 'قارئ الـ PDF مش متحمّل.';
      render(true);
      return;
    }
    var nm = String(file.name || '');
    if (!/\.pdf$/i.test(nm) && file.type !== 'application/pdf') {
      S.state.ui.pdfErr = 'ده مش ملف PDF. اختار ملف بينتهي بـ.pdf.';
      render(true);
      return;
    }
    S.state.ui.busy = 'pdf';
    S.state.ui.pdfErr = '';
    S.state.ui.pdfScan = false;
    S.save();
    render(true);
    window.OMP.inspect(file).then(function (info) {
      var w = S.state.wizard;
      w.bookSrc = 'pdf';
      w.pdfName = info.name;
      w.pdfPages = info.pages;
      var all = S.range(1, info.pages);
      return window.OMP.pageTexts(all).then(function (res) {
        var pages = (res || []).map(function (p) {
          return { n: p.n, lines: (p.lines || []).filter(function (l) { return String(l).trim().length > 1; }) };
        });
        var q = window.OMT ? window.OMT.textQuality(pages) : { read: pages.length, lines: 0 };
        S.state.ui.busy = '';
        /* a scan has no text layer: never present that as the book */
        if (!q.read) {
          S.state.ui.pdfErr = 'الملف ده مفيهوش نص مقروء — صفحاته صور أو سكانر، ومفيش كلمة اتقرأت منه.';
          S.state.ui.pdfScan = true;
          S.state.ui.scanPages = info.pages;
          S.state.ui.pdfName = info.name;
          S.save();
          render(true);
          return false;
        }
        setDoc({ name: info.name, src: 'pdf', pages: pages, readable: q.read });
        if (!String(w.title || '').trim()) w.title = 'خطة ' + info.name.replace(/\.pdf$/i, '');
        S.save();
        go('hub');
        return true;
      });
    })['catch'](function () {
      S.state.ui.busy = '';
      S.state.ui.pdfErr = 'مش قادر أقرأ الملف ده. جرّب PDF تاني.';
      S.save();
      render(true);
    });
  }

  /* scanned pages: read them as images through the model, a page at a time */
  function readPagesByVision() {
    var d = S.state.doc;
    if (!window.OMP) return;
    var total = (d && d.pages.length) || S.state.ui.scanPages || 0;
    if (!total) { S.state.ui.pdfErr = 'ارفع ملف PDF الأول.'; render(true); return; }
    if (!S.hasKey()) {
      S.state.ui.pdfErr = 'محتاج مفتاح Gemini من الإعدادات عشان أقرا الصفحات بالصور. أو صوّر الصفحة بالكاميرا وارفعها.';
      render(true);
      return;
    }
    var nums = [];
    for (var i = 1; i <= Math.min(20, total); i++) nums.push(i);
    S.state.ui.busy = 'vision';
    S.state.ui.visionN = 0;
    S.state.ui.visionTotal = nums.length;
    S.state.ui.pdfErr = '';
    render(true);
    var out = [];
    var chain = Promise.resolve();
    nums.forEach(function (n) {
      chain = chain.then(function () {
        return window.OMP.pageImage(n, 1100).then(function (url) {
          return S.askGeminiVision(url).then(function (txt) {
            var lines = String(txt || '').split('\n').map(function (x) { return x.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
            if (lines.length) out.push({ n: n, lines: lines });
          })['catch'](function () {});
        }).then(function () {
          S.state.ui.visionN = (S.state.ui.visionN || 0) + 1;
          render(true);
        })['catch'](function () {
          S.state.ui.visionN = (S.state.ui.visionN || 0) + 1;
          render(true);
        });
      });
    });
    chain.then(function () {
      S.state.ui.busy = '';
      var q = window.OMT ? window.OMT.textQuality(out) : { read: out.length };
      if (!q.read) {
        S.state.ui.pdfErr = 'مقدرتش أطلع نص من الصفحات دي. جرّب صورة أوضح أو ملف تاني.';
        S.save(); render(true);
        return;
      }
      setDoc({ name: (d && d.name) || S.state.ui.pdfName || 'book.pdf', src: 'pdf', pages: out, readable: q.read });
      S.state.ui.pdfScan = false;
      S.save();
      go('hub');
    });
  }

  /* ---------------- the uploaded document ---------------- */
  function setDoc(d) {
    var lines = 0;
    (d.pages || []).forEach(function (p) { lines += (p.lines || []).length; });
    d.lines = lines;
    S.state.doc = d;
    if (window.OMEXTRA) window.OMEXTRA.notify('كتابك جاهز للمذاكرة', '«' + String(d.name || '').replace(/\.pdf$/i, '') + '» جاهز. افتحه وقت ما تحب تبدأ.');
    var w = S.state.wizard;
    w.from = 1;
    w.to = Math.max(1, d.pages.length);
    w.unlearned = false;
    S.state.marks = {};
    S.state.answers = {};
    S.state.scores = [];
    S.state.lesson = null;
    S.state.summary = null;
    S.state.solve = null;
    S.state.flash = null;
    U.setQuiz(null);
    S.save();
  }

  function docFromText(text, name) {
    var raw = String(text || '').replace(/\r/g, '').trim();
    if (!raw) return null;
    var blocks = raw.split(/\n\s*\n+/).map(function (b) { return b.trim(); }).filter(Boolean);
    var pages = [], n = 1;
    blocks.forEach(function (b) {
      var ls = b.split('\n').map(function (l) { return l.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
      for (var i = 0; i < ls.length; i += 8) {
        pages.push({ n: n++, lines: ls.slice(i, i + 8) });
      }
    });
    if (!pages.length) return null;
    return { name: name || 'النص اللي رفعته', src: 'text', pages: pages };
  }

  function navBack() {
    /* قايمة أو شيت مفتوح: أول رجوع بيقفلها */
    if (U.nav.sheet) { U.nav.sheet = null; render(true); return; }
    /* نص الخطة: رجوع خطوة لورا مش خروج من الشاشة */
    if (U.nav.page === 'wizard' && S.state.wizard && S.state.wizard.step > 1) {
      S.state.wizard.step = Math.max(1, S.state.wizard.step - 1);
      S.save(); render(); scrollToStep(S.state.wizard.step);
      return;
    }
    /* جوه كويز أو مراجعة أو امتحان: الرجوع بيخرج للهَب، زي زر الإغلاق بالظبط */
    if (U.nav.page === 'quiz') { act('quiz-exit'); return; }
    if (U.nav.page === 'srs') { act('srs-exit'); return; }
    if (U.nav.page === 'exam') { act('exam-exit'); return; }
    if (realHist > 0) { realHist--; try { window.history.back(); return; } catch (e) {} }
    var prev = backStack.pop();
    if (prev) { U.nav.page = prev; render(); return; }
    U.nav.page = 'home';
    render();
  }

  /* زر الرجوع في الجهاز أو إيماءة المتصفح */
  function onPop(e) {
    var st = (e && e.state) || {};
    if (realHist > 0) realHist--;
    if (U.nav.sheet) {
      /* الرجوع الأول بيقفل الشيت وبيفضل على نفس الشاشة */
      U.nav.sheet = null;
      pushPage(U.nav.page || 'home');
      render();
      return;
    }
    if (U.nav.page === 'quiz') { act('quiz-exit'); return; }
    if (U.nav.page === 'srs') { act('srs-exit'); return; }
    if (U.nav.page === 'exam') { act('exam-exit'); return; }
    U.nav.page = st.omPage || 'home';
    render();
  }

  /* ---------------- plan helpers ---------------- */
  function sessionByIndex(i) {
    var p = S.state.plan;
    if (!p) return null;
    for (var k = 0; k < p.sessions.length; k++) if (p.sessions[k].i === i) return p.sessions[k];
    return null;
  }

  function startSession(i) {
    var s = sessionByIndex(i);
    if (!s) return;
    S.state.timer = { sidx: i, mode: 'focus', len: s.len, endAt: Date.now() + s.len * 60000, paused: false, remain: s.len * 60000 };
    S.save();
    go('timer');
  }

  function startBreak(s) {
    if (!s || !s.gap) return false;
    S.state.timer = { sidx: s.i, mode: 'break', len: s.gap, endAt: Date.now() + s.gap * 60000, paused: false, remain: s.gap * 60000 };
    S.save();
    go('timer');
    return true;
  }

  function finishSession(s) {
    if (!s) return;
    s.done = true;
    s.doneAt = new Date().toISOString();
    S.state.timer = null;
    S.state.growth = S.state.growth || { sessions: 0 };
    S.state.growth.sessions = (S.state.growth.sessions || 0) + 1;
    S.act('focus', s.len || 0);
    pushHist('جلسة ' + s.i, 'تركيز', Math.max(1, (s.to - s.from + 1)));
    S.save();
  }

  function pushHist(t, k, n, mod) {
    var e = { t: t, k: k, n: n || 0, d: S.fmtDateShort(S.todayISO()), mod: mod || '' };
    S.state.hist = (S.state.hist || []).concat([e]).slice(-12);
  }

  /* one shared path for the workspace modules that call the model */
  function aiRun(text, pagesFn, onDone, onErr, maxTokens) {
    Promise.resolve(typeof pagesFn === 'function' ? pagesFn() : pagesFn).then(function (list) {
      return S.askGemini(text, list, maxTokens);
    }).then(function (raw) {
      onDone(S.splitPage(raw));
    })['catch'](function (e) {
      var msg = e && e.message ? e.message : 'حصلت مشكلة';
      if (msg === 'nokey') msg = 'محتاج مفتاح Gemini الأول.';
      else if (msg === 'empty') msg = 'مفيش إجابة رجعت. جرب تاني.';
      else if (msg === 'nomodel') msg = (e && e.friendly) || 'موديل Gemini مش متاح لحسابك دلوقتي. جرّب تحديث الصفحة.';
      onErr(msg);
    });
  }

  /* كل رسالة فشل لازم تبقى عربي بيقول ل محمد يعمل إيه، مش نص من الـ API */
  function aiPlain(msg) {
    var m = String(msg || '');
    if (/[ابتثجحخدذرزسشصضطظعغفقكلمنهوي]/.test(m)) return m;
    if (/API key|permission|403|400|401|invalid|not valid|quota|429|billing|denied/i.test(m)) {
      return 'Google رفض الطلب: المفتاح مش شغال أو مش مسموح له بالموديل. اتأكد من المفتاح في الإعدادات وجرب تاني.';
    }
    if (/nokey/i.test(m)) return 'الشرح الكامل محتاج مفتاح Gemini. افتح الإعدادات وحط المفتاح، وبعدها ارجع هنا.';
    if (/empty/i.test(m)) return 'الموديل رجع إجابة فاضية. جرّب تاني.';
    return 'الموديل ما رجعش شرح دلوقتي. جرّب تاني بعد شوية.';
  }

  function nextAfter(i) {
    var p = S.state.plan;
    if (!p) return null;
    for (var k = 0; k < p.sessions.length; k++) {
      if (p.sessions[k].i === i + 1) return p.sessions[k];
    }
    return null;
  }

  /* المظهر: داكن افتراضيًا، والفاتح بيتفعّل من الإعدادات */
  function applyTheme() {
    if (!app) return;
    var t = (S.state.ui && S.state.ui.theme) || 'داكن';
    app.classList.toggle('is-light', t === 'فاتح');
  }

  /* ---------------- timer tick ---------------- */
  function tick() {
    var t = S.state.timer;
    if (!t || t.paused) return;
    var remain = Math.round((t.endAt - Date.now()) / 1000);
    if (U.nav.page === 'timer' || U.nav.page === 'focus') {
      var el = app && app.querySelector('#om-clock');
      if (el) el.textContent = U.clock(Math.max(0, remain));
      var circle = app && app.querySelector('.om-timer-ring svg circle:last-child');
      if (circle) {
        var total = t.len * 60;
        var pct = Math.max(0, Math.min(100, ((total - remain) / total) * 100));
        var c = 2 * Math.PI * ((258 - 12) / 2);
        circle.setAttribute('stroke-dashoffset', (c * (1 - pct / 100)).toFixed(1));
      }
    }
    if (remain <= 0) endTimer();
  }

  function endTimer() {
    var t = S.state.timer;
    if (!t) return;
    if (t.mode === 'focus') {
      var s = sessionByIndex(t.sidx);
      finishSession(s);
      if (s && s.gap && nextAfter(s.i)) { startBreak(s); return; }
      go('plan');
    } else {
      S.state.timer = null;
      S.state.ui.afterBreak = 1;
      S.save();
      go('plan');
    }
  }

  /* ---------------- ai ---------------- */
  function aiPush(m) {
    S.state.ai.log = (S.state.ai.log || []).concat([m]).slice(-30);
    S.save();
  }

  function aiAsk(text, pages, label) {
    if (S.state.ai.busy) return;
    aiPush({ role: 'me', text: label || text });
    if (!S.hasKey()) {
      aiPush({ role: 'err', text: 'محتاج مفتاح Gemini الأول. افتح الإعدادات وحط المفتاح، وبعدها اسألني تاني.' });
      render();
      return;
    }
    S.state.ai.busy = true;
    render();
    Promise.resolve(typeof pages === 'function' ? pages() : pages).then(function (list) {
      return S.askGemini(text, list);
    }).then(function (raw) {
      var out = S.splitPage(raw);
      S.state.ai.busy = false;
      aiPush({ role: 'ai', text: out.text, page: out.page });
      render();
    }).catch(function (e) {
      S.state.ai.busy = false;
      var msg = e && e.message ? e.message : 'حصلت مشكلة';
      if (msg === 'nokey') msg = 'محتاج مفتاح Gemini الأول.';
      else if (msg === 'empty') msg = 'مفيش إجابة رجعت. جرب تسأل بطريقة تانية.';
      else if (msg === 'nomodel') msg = (e && e.friendly) || 'موديل Gemini مش متاح لحسابك دلوقتي. جرّب تحديث الصفحة.';
      else if (/API key|permission|403|400/i.test(msg)) msg = 'المفتاح مش شغال. اتأكد إنه متسجل صح من الإعدادات.';
      aiPush({ role: 'err', text: msg });
      render();
    });
  }

  /* ---------- pdf pages as ai context ---------- */
  function pdfContext(text) {
    var max = S.pagesMax(S.state.wizard);
    var scan = S.range(1, Math.min(max, 80));
    return window.OMP.pageTexts(scan).then(function (pages) {
      var objs = pages.map(function (p) {
        return { n: p.n, t: p.lines[0] || ('Page ' + p.n), lines: p.lines.slice(0, 40) };
      }).filter(function (p) { return p.lines.length; });
      var words = String(text || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(function (x) { return x.length > 2; });
      objs.forEach(function (p) {
        var hay = p.lines.join(' ').toLowerCase();
        p.score = words.reduce(function (a, x) { return a + (hay.indexOf(x) >= 0 ? 1 : 0); }, 0);
      });
      objs.sort(function (a, b) { return b.score - a.score; });
      var top = objs.filter(function (p) { return p.score > 0; }).slice(0, 4);
      if (!top.length) top = objs.slice(0, 3);
      if (!top.length) throw new Error('nopdftext');
      return top;
    });
  }

  function isPdfBook() { return S.state.wizard.bookSrc === 'pdf' && S.state.wizard.pdfPages > 0; }

  function explainPage(n) {
    if (isPdfBook()) {
      aiAsk('اشرحلي الصفحة ' + n + ' ببساطة، ووضح أهم نقطة فيها.', function () {
        return window.OMP.pageText(n).then(function (p) {
          return [{ n: p.n, t: p.lines[0] || ('Page ' + p.n), lines: p.lines.slice(0, 40) }];
        });
      }, 'اشرحلي صفحة ' + n);
      return;
    }
    var pg = S.pageData(n);
    if (!pg) return;
    aiAsk('اشرحلي الصفحة ' + n + ' ببساطة، ووضح أهم نقطة فيها.',
      [pg].concat(S.relevantPages(pg.t, 2).filter(function (x) { return x.n !== pg.n; })),
      'اشرحلي صفحة ' + n + ': ' + pg.t);
  }

  function summarize() {
    if (isPdfBook()) {
      aiAsk('لخص اللي اتعلمته من الصفحات دي، وركز على النقط المهمة.', function () {
        return pdfContext(S.state.wizard.title || 'body');
      }, 'لخص اللي اتعلمته');
      return;
    }
    var st = S.stats();
    var pages = S.selectedPages(S.state.wizard).map(function (n) { return S.pageData(n); }).filter(Boolean).slice(0, 6);
    var extra = st.weakPages.map(function (n) { return S.pageData(n); }).filter(Boolean);
    var list = pages.concat(extra).slice(0, 8);
    aiAsk('لخص اللي اتعلمته من الصفحات دي، وركز على النقط اللي بغلط فيها كتير.',
      list.length ? list : OM.book.slice(0, 4),
      'لخص اللي اتعلمته');
  }

  /* ---------------- wall file ---------------- */
  function readWallFile(file) {
    if (!file) return;
    var fr = new FileReader();
    fr.onload = function () {
      var img = new Image();
      img.onload = function () {
        var max = 1200;
        var w = img.width, h = img.height;
        if (w > max || h > max) {
          var k = Math.min(max / w, max / h);
          w = Math.round(w * k); h = Math.round(h * k);
        }
        var cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        cv.getContext('2d').drawImage(img, 0, 0, w, h);
        var data = cv.toDataURL('image/jpeg', 0.82);
        S.state.ui.wall = 'custom';
        S.state.ui.wallSrc = data;
        S.save();
        applyWall();
        render(true);
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  }

  /* ---------------- actions ---------------- */
  function act(name, v, el) {
    var w = S.state.wizard;
    if (window.OMEXTRA && window.OMEXTRA.act(name, v, el)) return;
    if (window.OMSET && window.OMSET.act(name, v, el)) return;
    if (window.OMPLAN && window.OMPLAN.act(name, v, el)) return;
    if (window.OMPROG && window.OMPROG.act(name, v, el)) return;
    if (window.OMWEAK && window.OMWEAK.act(name, v, el)) return;
    if (window.OMMOD && window.OMMOD.act(name, v, el)) return;
    if (window.OMBOOK && window.OMBOOK.act(name, v, el)) return;
    if (window.OMSTUDY && window.OMSTUDY.act(name, v, el)) return;

    switch (name) {
      case 'back': navBack(); return;
      case 'go':
        var toPage = v || (el && el.getAttribute && el.getAttribute('data-to'));
        if (toPage) go(toPage);
        return;
      case 'new-plan':
        S.state.wizard = S.defaults().wizard;
        S.save();
        go('wizard');
        return;
      case 'plan-edit':
        if (S.state.plan) {
          var p = S.state.plan;
          S.state.wizard = {
            step: 1, title: p.title, book: p.book, from: p.from, to: p.to,
            bookSrc: p.bookSrc || 'builtin', pdfName: w.pdfName, pdfPages: w.pdfPages,
            unlearned: false, pace: p.pace, hours: w.hours, start: p.start, end: p.end || w.end,
            len: p.len, style: p.style, brk: p.gap || 10, format: p.format, finalReview: p.finalReview
          };
          S.save();
        }
        go('wizard');
        return;
      case 'plan-delete':
        S.state.plan = null;
        S.state.timer = null;
        S.save();
        go('home');
        return;
      case 'wiz-goto':
        if (+v < w.step) { w.step = +v; S.save(); render(); scrollToStep(w.step); }
        return;
      case 'pdf-vision':
        readPagesByVision(); return;
      case 'book-upload':
        var bf = app.querySelector('#om-bookfile');
        if (bf) bf.click();
        return;
      case 'book-clear':
        if (window.OMP) window.OMP.forget();
        w.bookSrc = 'builtin'; w.pdfName = ''; w.pdfPages = 0;
        w.from = 1; w.to = S.pagesMax(w);
        S.save(); render(true); return;
      case 'pick-book':
        U.nav.sheet = { type: 'book' };
        render(true);
        return;
      case 'set-book':
        w.book = v;
        w.bookSrc = 'builtin'; w.pdfName = ''; w.pdfPages = 0;
        w.from = 1; w.to = S.book(v).pages;
        S.save();
        U.nav.sheet = null;
        render(true);
        return;
      case 'sheet-close':
        U.nav.sheet = null;
        render(true);
        return;
      case 'sheet-stop': return;
      case 'toggle:unlearned':
        w.unlearned = !w.unlearned;
        S.save(); render(true); return;
      case 'toggle:finalReview':
        w.finalReview = !w.finalReview;
        S.save(); render(true); return;
      case 'set-pace': w.pace = +v; S.save(); render(true); return;
      case 'pace-inc': w.pace = Math.min(12, w.pace + 1); S.save(); render(true); return;
      case 'pace-dec': w.pace = Math.max(1, w.pace - 1); S.save(); render(true); return;
      case 'set-len': w.len = +v; S.save(); render(true); return;
      case 'set-brk': w.brk = +v; S.save(); render(true); return;
      case 'set-style': w.style = v; S.save(); render(true); return;
      case 'set-format': w.format = v; S.save(); render(true); return;
      case 'hours-inc': w.hours = Math.min(8, w.hours + 1); S.save(); render(true); return;
      case 'hours-dec': w.hours = Math.max(1, w.hours - 1); S.save(); render(true); return;
      case 'wiz-next':
        if (w.step === 1 && !String(w.title || '').trim()) { w.title = 'خطة ' + S.bookInfo(w).title; }
        if (w.step === 2 && !S.selectedPages(w).length) { w.unlearned = false; }
        w.step = Math.min(9, w.step + 1);
        S.save(); render(); scrollToStep(w.step); return;
      case 'wiz-back':
        w.step = Math.max(1, w.step - 1);
        S.save(); render(); scrollToStep(w.step); return;
      case 'gen-plan':
        if (!S.state.doc) { go('import'); return; }
        var plan = S.buildPlan(w);
        if (!plan) return;
        S.state.plan = plan;
        S.state.timer = null;
        S.save();
        history = [];
        go('success');
        return;
      case 'start-session':
        S.state.session = { i: +v };
        S.save();
        go('session');
        return;
      case 'session-go':
        var si = S.state.session ? S.state.session.i : 0;
        var sess0 = sessionByIndex(si) || U.planSession();
        S.state.focus = { page: sess0.from };
        S.state.timer = { sidx: sess0.i, mode: 'focus', len: sess0.len, endAt: Date.now() + sess0.len * 60000, paused: false, remain: sess0.len * 60000 };
        S.save();
        go('focus');
        return;
      case 'timer-pause':
        var t = S.state.timer;
        if (!t) return;
        if (t.paused) {
          t.endAt = Date.now() + t.remain;
          t.paused = false;
        } else {
          t.remain = Math.max(0, t.endAt - Date.now());
          t.paused = true;
        }
        S.save(); render(); return;
      case 'timer-done':
        var s1 = sessionByIndex(S.state.timer ? S.state.timer.sidx : 0);
        finishSession(s1);
        if (s1 && s1.gap && nextAfter(s1.i)) { startBreak(s1); return; }
        go('plan');
        return;
      case 'timer-skip':
        S.state.timer = null;
        S.state.ui.afterBreak = 1;
        S.save();
        go('plan');
        return;
      case 'timer-next':
        var cur = S.state.timer ? sessionByIndex(S.state.timer.sidx) : null;
        S.state.timer = null;
        S.save();
        var nx = cur ? nextAfter(cur.i) : null;
        if (nx) startSession(nx.i); else go('plan');
        return;
      case 'ai-tab': U.aiTab(v); render(); return;
      case 'ai-sugg':
        aiAsk(v, S.relevantPages(v, 4), v);
        return;
      case 'pick-page':
        U.nav.sheet = { type: 'page', data: { sel: U.aiPage() } };
        render(true); return;
      case 'set-page':
        U.aiPage(+v);
        U.nav.sheet = null;
        render(true); return;
      case 'ai-explain-page':
        explainPage(+v); return;
      case 'ai-summary':
        summarize(); return;
      case 'ai-send':
        var box = app.querySelector('#om-ai-input');
        var text = box ? box.value.trim() : '';
        if (!text) return;
        box.value = '';
        if (isPdfBook()) {
          aiAsk(text, function () { return pdfContext(text); }, text);
        } else {
          aiAsk(text, S.relevantPages(text, 4), text);
        }
        return;
      case 'weak-tab': U.weakTab(v); render(true); return;
      case 'quiz-all':
        U.startQuiz({ mode: 'all' });
        render(); return;
      case 'quiz-page':
        U.startQuiz({ mode: 'page', page: +v });
        render(); return;
      case 'learn-page':
        if (S.isLearned(+v)) S.unlearn(+v); else S.markLearned(+v);
        S.save(); render(true); return;
      case 'page-mistakes':
        U.nav.sheet = { type: 'mistakes', data: { n: +v } };
        render(true); return;
      case 'quiz-opt':
        var q = U.quizState();
        if (!q || q.checked) return;
        q.chosen = +v;
        render(true); return;
      case 'quiz-check':
        var q2 = U.quizState();
        if (!q2 || q2.chosen == null) return;
        q2.checked = true;
        var cur2 = q2.list[q2.i];
        var ok = q2.chosen === cur2.correct;
        if (ok) q2.right++; else q2.wrong++;
        var markN = (q2.mode === 'page' && q2.page) ? q2.page : cur2.page;
        S.markPage(markN, ok);
        S.state.answers[cur2.id] = q2.chosen;
        S.save();
        render(true); return;
      case 'quiz-next':
        var q3 = U.quizState();
        if (!q3) return;
        if (q3.i + 1 >= q3.list.length) {
          q3.done = true;
          S.state.scores = (S.state.scores || []).concat([Math.round((q3.right / Math.max(1, q3.right + q3.wrong)) * 100)]);
          if (!q3.saved) {
            var qt = q3.right + q3.wrong;
            q3.saved = true;
            S.addRun({
              type: 'quiz',
              title: q3.mode === 'page' ? 'كويز صفحة ' + S.ar(q3.page) : 'كويز من الكتاب',
              page: q3.mode === 'page' ? q3.page : 0,
              meta: { right: q3.right, wrong: q3.wrong, total: qt, pct: qt ? Math.round((q3.right / qt) * 100) : 0 },
              text: U.quizText()
            });
          }
          S.save();
        } else {
          q3.i++;
          q3.chosen = null;
          q3.checked = false;
        }
        render(); return;
      case 'quiz-exit':
        /* الرجوع من الكويز مش بيرمي إجاباته: بنرجع للهَب والكويز زي ما هو */
        go('hub', { replace: true }); return;
      case 'quiz-close':
        U.setQuiz(null);
        go('hub', { replace: true }); return;
      case 'quiz-again':
        U.startQuiz({ mode: 'all' });
        render(); return;
      case 'quiz-review':
        U.setQuiz(null);
        go('weak'); return;
      case 'map-node':
        U.mapSel(v || null);
        render(true); return;
      case 'node-child':
        var page = 1;
        OM.map.branches.forEach(function (b) {
          b.children.forEach(function (c) { if (c.id === v) page = c.page; });
        });
        U.nav.sheet = { type: 'readpage', data: { n: page } };
        render(true); return;
      case 'save-key': {
        var inp = app.querySelector('[data-bind="aikey"]');
        if (inp) S.setKey(inp.value);
        if (!S.hasKey()) { render(true); return; }
        /* بنسأل جوجل مرة واحدة صغيرة، والرد هو اللي بيقول للمستخدم مفتاحه شغال ولا لأ */
        S.state.ai.checking = true; S.save(); render(true);
        S.checkKey().then(function () { S.state.ai.checking = false; S.save(); render(true); });
        return;
      }
      case 'check-key': {
        if (!S.hasKey()) { render(true); return; }
        S.state.ai.checking = true; S.save(); render(true);
        S.checkKey().then(function () { S.state.ai.checking = false; S.save(); render(true); });
        return;
      }
      case 'toggle-sources':
        S.state.ui.sources = (S.state.ui.sources === 0) ? 1 : 0;
        S.save(); render(true); return;
      case 'toggle-notify': {
        var want = !S.state.ui.notify;
        S.state.ui.notify = want ? 1 : 0;
        S.save();
        if (want && window.Notification) {
          try {
            if (Notification.permission === 'granted') {
              new Notification('أمنية', { body: 'التنبيهات شغالة. هقولك لما جلسة التركيز تخلص.' });
            } else if (Notification.permission !== 'denied') {
              Notification.requestPermission();
            }
          } catch (e) {}
        }
        render(true); return;
      }
      case 'voice-try': {
        var vt = 'ده صوت القراءة في أمنية. لو مش واضح، جرّب صوت تاني من القايمة.';
        if (window.OMSTUDY && OMSTUDY.listen) OMSTUDY.listen(vt);
        return;
      }
      case 'seen-intro':
        S.state.ui.seenIntro = 1;
        S.save(); render(true); return;
      case 'clear-key':
        S.setKey('');
        S.state.ai.checking = false;
        S.save(); render(true); return;
      case 'wall-default':
        S.state.ui.wall = 'default';
        S.save(); applyWall(); render(true); return;
      case 'wall-off':
        S.state.ui.wall = 'off';
        S.save(); applyWall(); render(true); return;
      case 'wall-pick':
        var f = app.querySelector('#om-wallfile');
        if (f) f.click();
        return;
      case 'reset-quiz':
        S.resetQuiz();
        render(true); return;

      /* ---------- AI workspace ---------- */
      case 'hub-open':
        if (!S.state.doc) { go('import'); return; }
        var mod = null;
        (U.hubModules || []).forEach(function (m) { if (m.id === v) mod = m; });
        if (!mod) return;
        if (mod.id === 'lesson') pushHist('شرح تفصيلي', 'شرح', 0, 'lesson');
        S.save();
        go(mod.page);
        return;
      case 'doc-save':
        var pasted = String(S.state.ui.paste || '').trim();
        if (!pasted) { S.state.ui.pdfErr = 'النص فاضي. الزق محتوى الأول.'; render(true); return; }
        if (window.OMT && window.OMT.looksLikeSecret(pasted)) {
          S.state.ui.pdfErr = 'اللي لزقته شكله مفتاح أو كود، مش نص مذاكرة. المفتاح مكانه في الإعدادات، وهنا الزق نص المحاضرة.';
          render(true); return;
        }
        var okLines = window.OMT ? window.OMT.readableLines(pasted.split(/\n+/)) : [pasted];
        var okWords = okLines.join(' ').split(/\s+/).filter(Boolean).length;
        if (okLines.length < 2 && okWords < 8) {
          S.state.ui.pdfErr = 'اللي لزقته مش نص مذاكرة — محتاج جمل كاملة. الزق نص المحاضرة من الكتاب.';
          render(true); return;
        }
        var dt = docFromText(pasted, 'النص اللي رفعته');
        if (!dt) { S.state.ui.pdfErr = 'النص فاضي. الزق محتوى الأول.'; render(true); return; }
        setDoc(dt);
        S.state.ui.pdfErr = '';
        S.state.ui.paste = '';
        S.save();
        go('hub');
        return;
      case 'doc-clear':
        S.state.doc = null;
        S.state.marks = {}; S.state.answers = {}; S.state.scores = [];
        S.state.lesson = null; S.state.summary = null; S.state.solve = null; S.state.flash = null;
        S.state.plan = null;
        S.state.wizard.bookSrc = 'builtin';
        S.state.wizard.pdfName = '';
        S.state.wizard.pdfPages = 0;
        S.state.wizard.from = 1;
        S.state.wizard.to = 1;
        S.state.ui.pdfErr = '';
        U.setQuiz(null);
        if (window.OMP) window.OMP.forget();
        S.save(); render(true); return;
      case 'weak-open':
        U.lessonState().page = +v;
        go('lesson'); return;
      case 'lesson-next':
        var LN = U.lessonState();
        var LNp = U.planSession();
        var psN = S.range(Math.max(1, LNp.from), Math.max(1, LNp.to));
        var idxN = psN.indexOf(LN.page || psN[0]);
        if (idxN >= 0 && idxN + 1 < psN.length) LN.page = psN[idxN + 1];
        S.save(); render(); return;
      case 'hist-open':
        if (!S.state.doc) { go('import'); return; }
        var hm = v || 'lesson';
        if (hm === 'quiz') { go('m-quiz'); if (window.OMMOD) window.OMMOD.run('quiz'); return; }
        if (hm === 'weak') { go('weak'); return; }
        if (hm === 'map') { U.mapSel(null); go('map'); return; }
        go(hm);
        return;
      case 'lesson-page':
        var LP = U.lessonState();
        LP.page = +v;
        S.save(); render(true); return;
      case 'lesson-jump':
        var scj = app.querySelector('.om-scroll');
        if (scj) scj.scrollTop = scj.scrollHeight;
        return;
      case 'lesson-ai':
        var LA = U.lessonState();
        var lpn = LA.page || U.planSession().from;
        var lpd = S.pageData(lpn);
        if (!lpd) return;
        if (!S.hasKey()) { S.state.ai.key = ''; return; }
        LA.busy = true; S.save(); render(true);
        aiRun('دي سطور صفحة من كتاب محمد. اشرح كل سطر بالعربي المصري في سطر واحد قصير وواضح. ' +
          'رجّع كل سطر في سطر لوحده بالشكل ده بالظبط: ENGLISH ||| الشرح بالعربي. من غير أي كلام زيادة.\n\n' +
          lpd.lines.map(function (l) { return l; }).join('\n'),
          [lpd],
          function (out) {
            var map = {};
            String(out.text || '').split('\n').forEach(function (ln) {
              var parts = ln.split('|||');
              if (parts.length < 2) return;
              var en = parts[0].replace(/^[-*\d.\s]+/, '').trim().toLowerCase();
              var ar = parts.slice(1).join('|||').trim();
              if (!en || !ar) return;
              for (var k = 0; k < lpd.lines.length; k++) {
                var src = lpd.lines[k].toLowerCase();
                if (src.indexOf(en.slice(0, 24)) >= 0 || en.indexOf(src.slice(0, 24)) >= 0) { map[String(k)] = ar; break; }
              }
            });
            LA.ai = LA.ai || {};
            LA.ai[lpn] = map;
            LA.busy = false;
            var joined = [];
            Object.keys(map).forEach(function (k) { if (map[k]) joined.push(map[k]); });
            if (joined.length) S.addRun({ type: 'explain', title: (S.pageData(lpn) || {}).t || '', page: lpn, text: joined.join('\n') });
            S.save(); render();
          },
          function (msg) { LA.busy = false; S.save(); render(); }
        );
        return;
      case 'lesson-ask':
        var li = app.querySelector('#om-less-input');
        var lq = li ? li.value.trim() : '';
        if (!lq) return;
        if (li) li.value = '';
        var LQ = U.lessonState();
        if (!S.hasKey()) {
          LQ.qa = (LQ.qa || []).concat([{ q: lq, a: 'محتاج مفتاح Gemini عشان أجاوب على أسئلتك. حطه من الإعدادات.' }]);
          S.save(); render(); return;
        }
        LQ.busy = true; S.save(); render();
        aiRun(lq, S.relevantPages(lq, 3), function (out) {
          LQ.busy = false;
          LQ.qa = (LQ.qa || []).concat([{ q: lq, a: out.text, page: out.page || 0 }]);
          S.save(); render();
        }, function (msg) {
          LQ.busy = false;
          LQ.qa = (LQ.qa || []).concat([{ q: lq, a: msg }]);
          S.save(); render();
        });
        return;

      case 'sum-go':
        var SU = U.sumState();
        SU.err = ''; SU.text = ''; SU.page = 0;
        S.save(); render(true); return;
      case 'sum-ai':
        var SA = U.sumState();
        if (!S.hasKey()) {
          SA.err = 'الملخص بالذكاء محتاج مفتاح Gemini — الملخص العادي شغال.';
          S.save(); render(true); return;
        }
        var sPages = S.range(SA.from, SA.to).map(function (n) { return S.pageData(n); }).filter(Boolean);
        if (!sPages.length) return;
        SA.busy = true; SA.err = ''; S.save(); render(true);
        aiRun('لخص الصفحات دي في 5 نقط قصيرة بالعربي المصري، وفي آخر سطر اكتب رقم الصفحة اللي الكلام منها بالشكل: صفحة N',
          sPages,
          function (out) {
            SA.busy = false; SA.text = out.text; SA.page = out.page;
            if (out.text) S.addRun({ type: 'summary', title: 'صفحات ' + S.ar(SA.from) + '–' + S.ar(SA.to), from: SA.from, to: SA.to, page: out.page || 0, text: out.text });
            S.save(); render();
          },
          function (msg) { SA.busy = false; SA.err = msg; S.save(); render(); });
        return;

      case 'solve-pick':
        var SV0 = U.solveState();
        SV0.term = v; SV0.text = ''; SV0.page = 0; SV0.answer = null; SV0.my = '';
        SV0.q = 'اشرح ' + v + ' زي ما الكتاب قاله.';
        SV0.local = U.bestSentences(v, 3);
        S.save(); render(true); return;
      case 'solve-reveal':
        var SV1 = U.solveState();
        var set1 = (window.OMT ? window.OMT.solveSet() : []);
        set1.forEach(function (x) { if (x.term === SV1.term) { SV1.answer = x.answer; SV1.page = x.page; } });
        if (!SV1.answer) SV1.answer = (SV1.local || []).map(function (x) { return x.l; });
        S.save(); render(true); return;
      case 'solve-go':
        var SV = U.solveState();
        SV.local = U.bestSentences(SV.q, 3);
        SV.err = SV.local.length ? '' : 'مفيش حاجة في الكتاب بتجاوب على السؤال ده. جرّب صيغة تانية.';
        S.save(); render(true); return;
      case 'solve-ai':
        var SA2 = U.solveState();
        if (!S.hasKey() || !String(SA2.q || '').trim()) return;
        var qPages = S.relevantPages(SA2.q, 4);
        if (!qPages.length) qPages = S.range(1, Math.min(4, S.pagesMax(S.state.wizard))).map(function (n) { return S.pageData(n); }).filter(Boolean);
        SA2.busy = true; SA2.err = ''; S.save(); render(true);
        aiRun('جاوب على سؤال محمد من الصفحات دي بإجابة نموذجية قصيرة (٤ سطور كتير)، بالعربي المصري، وفي آخر سطر اكتب رقم الصفحة: صفحة N',
          qPages,
          function (out) { SA2.busy = false; SA2.text = out.text; SA2.page = out.page; S.save(); render(); },
          function (msg) { SA2.busy = false; SA2.err = msg; S.save(); render(); });
        return;

      case 'flash-flip':
        var FF = U.flashState();
        FF.flip = !FF.flip; S.save(); render(true); return;
      case 'flash-right':
        var FR = U.flashState();
        FR.right++; FR.flip = false; FR.i++; saveFlashRun(FR); S.save(); render(); return;
      case 'flash-wrong':
        var FW = U.flashState();
        var wd = U.flashDeck() || [];
        FW.wrong++; FW.flip = false;
        if (wd[FW.i]) FW.again = (FW.again || []).concat([wd[FW.i].front || wd[FW.i].term]);
        FW.i++; saveFlashRun(FW); S.save(); render(); return;
      case 'flash-restart':
        var FS = U.flashState();
        FS.saved = 0;
        if (FS.again && FS.again.length) FS.only = FS.again.slice();
        FS.i = 0; FS.flip = false; FS.right = 0; FS.wrong = 0; FS.again = [];
        S.save(); render(); return;

      case 'focus-open':
        var fo = U.planSession();
        S.state.timer = null;
        S.state.focus = { page: fo.from };
        S.save(); go('focus'); return;
      case 'focus-pause':
        var ft = S.state.timer;
        var fp = U.planSession();
        if (!ft || ft.mode !== 'focus') {
          S.state.timer = { sidx: fp.i, mode: 'focus', len: fp.len, endAt: Date.now() + fp.len * 60000, paused: false, remain: fp.len * 60000 };
        } else if (ft.paused) {
          ft.endAt = Date.now() + ft.remain; ft.paused = false;
        } else {
          ft.remain = Math.max(0, ft.endAt - Date.now()); ft.paused = true;
        }
        S.save(); render(true); return;
      case 'focus-page':
        S.state.focus = { page: +v };
        S.save(); render(true); return;
      case 'focus-finish':
        var fsess = (S.state.timer && S.state.timer.mode === 'focus') ? sessionByIndex(S.state.timer.sidx) : null;
        if (!fsess) fsess = U.planSession();
        finishSession(fsess);
        if (fsess && fsess.gap && nextAfter(fsess.i)) { startBreak(fsess); return; }
        go('plan'); return;

      case 'succ-go':
        go('plan'); return;

      case 'run-open': {
        var ropen = S.getRun(v);
        if (!ropen) return;
        U.runDelAsk(null);
        var rpage = U.openRun(ropen);
        if (rpage) go(rpage);
        return;
      }
      case 'run-del-ask':
        U.runDelAsk(v || null);
        render(true); return;
      case 'run-del':
        S.delRun(v);
        U.runDelAsk(null);
        render(true); return;
      case 'quiz-copy': U.copyQuiz(); return;
      case 'flash-copy': U.copyFlash(); return;
      case 'quiz-pdf': U.printRun('quiz'); return;
      case 'flash-pdf': U.printRun('flash'); return;
      case 'task-add': {
        var tpn = +v || 0;
        S.addTask({ page: tpn, title: tpn ? 'اشرح صفحة ' + S.ar(tpn) : 'مراجعة من الشرح' });
        S.state.ui.taskSaved = 1;
        S.save(); render(true); return;
      }
      case 'task-done': S.doneTask(v); render(true); return;
      case 'task-del': S.delTask(v); render(true); return;
      case 'zoom-in': U.setZoom(U.zoomPct() + 20); render(true); return;
      case 'zoom-out': U.setZoom(U.zoomPct() - 20); render(true); return;
      case 'region-toggle': U.toggleRegion(); render(true); return;
      case 'region-clear': S.state.ui.pcrop = ''; S.state.ui.parr = ''; S.state.ui.parbusy = 0; S.save(); render(true); return;
      case 'region-ask': U.regionAsk(); return;

      /* ---- كارت الشرح (سبعة أقسام) ---- */
      case 'exp-toggle': {
        var secEl = el && el.parentNode;
        if (secEl) {
          var foldedNow = secEl.classList.toggle('om-exp-sec--folded');
          var mEl = el.querySelector('.om-exp-m');
          if (mEl) mEl.textContent = foldedNow ? '+' : '\u2212';
          el.setAttribute('aria-expanded', foldedNow ? 'false' : 'true');
        }
        return;
      }
      case 'exp-fold': {
        var bodyEl = app.querySelector('#om-exp-body');
        if (bodyEl) {
          var foldAll = !bodyEl.getAttribute('data-folded');
          Array.prototype.forEach.call(bodyEl.querySelectorAll('.om-exp-sec'), function (s2) {
            s2.classList.toggle('om-exp-sec--folded', foldAll);
            var mm = s2.querySelector('.om-exp-m');
            if (mm) mm.textContent = foldAll ? '+' : '\u2212';
          });
          if (foldAll) bodyEl.setAttribute('data-folded', '1'); else bodyEl.removeAttribute('data-folded');
          if (el) el.textContent = foldAll ? 'افتح كل الأجزاء' : 'اطوِ كل الأجزاء';
        }
        return;
      }
      case 'exp-tools': {
        var box = el && el.parentNode ? el.parentNode.querySelector('.om-exp-tools-b') : null;
        if (box) {
          var openNow = box.hasAttribute('hidden');
          if (openNow) box.removeAttribute('hidden'); else box.setAttribute('hidden', '');
          var mm2 = el.querySelector('.om-exp-m');
          if (mm2) mm2.textContent = openNow ? '\u2212' : '+';
          el.setAttribute('aria-expanded', openNow ? 'true' : 'false');
        }
        return;
      }
      case 'exp-copy': {
        var cardEl = app.querySelector('.om-exp');
        var txt = cardEl ? cardEl.innerText.replace(/\n{3,}/g, '\n\n').trim() : '';
        if (txt && U.copyText) U.copyText(txt);
        return;
      }
      case 'exp-tab': {
        var wrapEl = app.querySelector('.om-exp');
        if (!wrapEl || !v) return;
        Array.prototype.forEach.call(wrapEl.querySelectorAll('.om-exp-tab'), function (b) {
          b.classList.toggle('om-exp-tab--on', b.getAttribute('data-v') === v);
        });
        Array.prototype.forEach.call(wrapEl.querySelectorAll('.om-exp-view'), function (vw) {
          if (vw.getAttribute('data-view') === v) vw.removeAttribute('hidden');
          else vw.setAttribute('hidden', '');
        });
        var sc = app.querySelector('.om-scroll');
        if (sc) sc.scrollTop = 0;
        return;
      }

      /* ---- الشرح الكامل: برومبت سبعة أقسام من الموديل ---- */
      case 'lesson-full': {
        var LF = U.lessonState();
        var fpn = LF.page || U.planSession().from;
        var fpd = S.pageData(fpn);
        if (!fpd || LF.fullBusy) return;
        var prompt = window.OMEXP_PROMPT ? OMEXP_PROMPT.promptFor('explanation') : '';
        if (!S.hasKey()) {
          LF.fullErr = 'الشرح الكامل محتاج مفتاح Gemini. افتح الإعدادات وحط المفتاح، وبعدها ارجع هنا.';
          S.save(); render(true); return;
        }
        LF.fullBusy = 1; LF.fullErr = '';
        S.state.ai.lastReq = {
          kind: 'explanation',
          page: fpn,
          model: S.state.ai.model || 'gemini-3.5-flash-lite',
          endpoint: 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
          prompt: prompt,
          pages: fpd.lines.join('\n'),
          chars: prompt.length + fpd.lines.join('\n').length,
          at: new Date().toISOString()
        };
        S.save(); render(true);
        aiRun(prompt, [fpd], function (out) {
          LF.fullBusy = 0;
          var txt = String((out && out.text) || '').trim();
          if (!txt) { LF.fullErr = 'الموديل رجع إجابة فاضية. جرّب تاني.'; S.save(); render(true); return; }
          if (!LF.full) LF.full = {};
          LF.full[fpn] = txt;
          LF.fullErr = '';
          S.save(); render(true);
        }, function (msg) {
          LF.fullBusy = 0;
          LF.fullErr = aiPlain(msg);
          S.save(); render(true);
        }, 4000);
        return;
      }

      default:
        return;
    }
  }

  /* ---------------- binding ---------------- */
  function onClick(e) {
    var t = e.target;
    while (t && t !== app && !(t.getAttribute && t.getAttribute('data-a'))) t = t.parentNode;
    if (!t || t === app) return;
    var name = t.getAttribute('data-a');
    /* the markup navigates with data-to; data-v is the general value slot */
    var v = t.getAttribute('data-v');
    if (v == null) v = t.getAttribute('data-to');
    if (name === 'sheet-close' && e.target !== t) return;
    act(name, v, t);
  }

  function onInput(e) {
    var el = e.target;
    if (!el || !el.getAttribute) return;
    var bind = el.getAttribute('data-bind');
    if (!bind) return;
    var w = S.state.wizard;
    if (bind === 'title') { w.title = el.value; }
    else if (bind === 'from') { var mx = S.pagesMax(w); w.from = Math.max(1, Math.min(mx, parseInt(el.value, 10) || 1)); if (w.to < w.from) w.to = w.from; }
    else if (bind === 'to') { var mx2 = S.pagesMax(w); w.to = Math.max(1, Math.min(mx2, parseInt(el.value, 10) || 1)); if (w.from > w.to) w.from = w.to; }
    else if (bind === 'start') { w.start = el.value || '18:00'; }
    else if (bind === 'end') { w.end = el.value || '21:00'; }
    else if (bind === 'extitle') { S.state.ui.exTitle = el.value; }
    else if (bind === 'exdate') { S.state.ui.exDate = el.value; }
    else if (bind === 'remtitle') { S.state.ui.rem.title = el.value; S.save(); }
    else if (bind === 'rembody') { S.state.ui.rem.body = el.value; S.save(); }
    else if (bind === 'remat') { S.state.ui.rem.at = el.value; S.save(); render(true); }
    else if (bind === 'aikey') { S.state.ai.key = S.cleanKey(el.value); S.state.ai.status = null; }
    else if (bind === 'aivoice') { S.state.ai.voice = el.value || ''; }
    else if (bind === 'tutoragree') { if (!S.state.ai) S.state.ai = {}; S.state.ai.tutorAgree = !!el.checked; S.save(); }
    else if (bind === 'subjq') {
      /* الفلترة من غير إعادة رسم، عشان المؤشر ما يطيرش من خانة البحث */
      S.state.ui.subjQ = el.value;
      var qq = String(el.value || '').trim().toLowerCase();
      Array.prototype.forEach.call(app.querySelectorAll('.om-subj[data-name]'), function (c) {
        var nm = String(c.getAttribute('data-name') || '').toLowerCase();
        c.hidden = !!qq && nm.indexOf(qq) < 0;
      });
    }
    else if (bind === 'sumfrom') { var sm = U.sumState(); var mx3 = S.pagesMax(S.state.wizard); sm.from = Math.max(1, Math.min(mx3, parseInt(el.value, 10) || 1)); if (sm.to < sm.from) sm.to = sm.from; }
    else if (bind === 'sumto') { var sm2 = U.sumState(); var mx4 = S.pagesMax(S.state.wizard); sm2.to = Math.max(1, Math.min(mx4, parseInt(el.value, 10) || 1)); if (sm2.from > sm2.to) sm2.from = sm2.to; }
    else if (bind === 'solveq') { U.solveState().q = el.value; }
    else if (bind === 'solveans') { U.solveState().my = el.value; }
    else if (bind === 'docpaste') { S.state.ui.paste = el.value; }
    S.save();
    if (bind === 'title') {
      var btn = app.querySelector('[data-a="wiz-next"]');
      if (btn) btn.disabled = !el.value.trim();
    }
  }

  function onChange(e) {
    var el = e.target;
    if (!el || !el.getAttribute) return;
    var bind = el.getAttribute('data-bind');
    if (bind === 'from' || bind === 'to' || bind === 'start' || bind === 'end') {
      onInput(e);
      var sc = app.querySelector('.om-scroll');
      var pos = sc ? sc.scrollTop : 0;
      render(true);
      var ns = app.querySelector('.om-scroll');
      if (ns) ns.scrollTop = pos;
      return;
    }
    if (el.id === 'om-bookfile') {
      var picked = el.files && el.files[0];
      el.value = '';
      U.nav.sheet = null;
      uploadBook(picked);
      return;
    }
    if (el.id === 'om-wallfile') {
      readWallFile(el.files && el.files[0]);
      return;
    }
    onInput(e);
  }

  function onKey(e) {
    if (e.target && e.target.id === 'om-ai-input' && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      act('ai-send');
    }
    if (e.target && e.target.id === 'om-less-input' && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      act('lesson-ask');
    }
  }

  function saveFlashRun(f) {
    if (!f || f.saved) return;
    var deck = U.flashDeck() || [];
    if (!deck.length || f.i < deck.length) return;
    f.saved = 1;
    S.addRun({
      type: 'flash',
      title: S.ar(deck.length) + ' كارت',
      meta: { right: f.right, wrong: f.wrong, total: deck.length },
      text: deck.map(function (c, i) { return (i + 1) + '. ' + c.front + '  ->  ' + c.back + '   (page ' + c.page + ')'; }).join('\n')
    });
  }

  /* ---------------- reader: zoom + region select ---------------- */
  var drag = null;
  function ptIn(r, x, y) {
    return { x: Math.max(r.left, Math.min(r.right, x)), y: Math.max(r.top, Math.min(r.bottom, y)) };
  }
  function onPtrDown(e) {
    if (!S.state.ui.pregion) return;
    var wrap = e.target && e.target.closest ? e.target.closest('#om-zoomwrap') : null;
    if (!wrap) return;
    var img = wrap.querySelector('#om-zoomimg');
    if (!img) return;
    var r = img.getBoundingClientRect();
    var p = ptIn(r, e.clientX, e.clientY);
    drag = { img: img, r: r, x0: p.x, y0: p.y };
    var m = wrap.querySelector('#om-marq');
    if (m) {
      m.hidden = false;
      m.style.left = (p.x - r.left) + 'px';
      m.style.top = (p.y - r.top) + 'px';
      m.style.width = '0px';
      m.style.height = '0px';
    }
    e.preventDefault();
  }
  function onPtrMove(e) {
    if (!drag) return;
    var wrap = app.querySelector('#om-zoomwrap');
    var m = wrap ? wrap.querySelector('#om-marq') : null;
    if (!m) return;
    var p = ptIn(drag.r, e.clientX, e.clientY);
    m.style.left = (Math.min(drag.x0, p.x) - drag.r.left) + 'px';
    m.style.top = (Math.min(drag.y0, p.y) - drag.r.top) + 'px';
    m.style.width = Math.abs(p.x - drag.x0) + 'px';
    m.style.height = Math.abs(p.y - drag.y0) + 'px';
    e.preventDefault();
  }
  function onPtrUp(e) {
    if (!drag) return;
    var d = drag;
    drag = null;
    var p = ptIn(d.r, e.clientX, e.clientY);
    var w = Math.abs(p.x - d.x0), hgt = Math.abs(p.y - d.y0);
    var wrap = app.querySelector('#om-zoomwrap');
    var m = wrap ? wrap.querySelector('#om-marq') : null;
    if (m) m.hidden = true;
    if (w < 24 || hgt < 24) return;
    var img = d.img;
    var nw = img.naturalWidth || img.width || 0;
    var nh = img.naturalHeight || img.height || 0;
    if (!nw || !nh || !d.r.width || !d.r.height) return;
    var sx = (Math.min(d.x0, p.x) - d.r.left) * (nw / d.r.width);
    var sy = (Math.min(d.y0, p.y) - d.r.top) * (nh / d.r.height);
    var sw = w * (nw / d.r.width);
    var sh = hgt * (nh / d.r.height);
    var cv = document.createElement('canvas');
    var scale = Math.min(2, Math.max(1, 900 / Math.max(1, sw)));
    cv.width = Math.round(sw * scale);
    cv.height = Math.round(sh * scale);
    var ctx = cv.getContext('2d');
    if (!ctx) return;
    try {
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
      S.state.ui.pcrop = cv.toDataURL('image/jpeg', 0.9);
      S.state.ui.parr = '';
      S.state.ui.parbusy = 0;
      S.save();
      render(true);
    } catch (err) {
      S.state.ui.pcrop = '';
      S.save();
      render(true);
    }
  }

  /* ---------------- boot ---------------- */
  function createApp(el, opts) {
    opts = opts || {};
    if (opts.assets) window.__OMNIA_ASSETS = opts.assets;
    rootEl = el;
    S.load();
    el.innerHTML = '<div class="om-app" id="om-app" dir="rtl"></div>';
    app = el.querySelector('.om-app');
    applyWall();
    U.nav.page = 'home';
    /* زر الرجوع في الجهاز وإيماءة المتصفح */
    try { window.history.replaceState({ omPage: 'home' }, '', '#home'); } catch (e) {}
    if (!window.__omPop) {
      window.__omPop = true;
      window.addEventListener('popstate', onPop);
    }
    render();
    app.addEventListener('click', onClick);
    app.addEventListener('input', onInput);
    app.addEventListener('change', onChange);
    app.addEventListener('keydown', onKey);
    app.addEventListener('pointerdown', onPtrDown);
    app.addEventListener('pointermove', onPtrMove);
    app.addEventListener('pointerup', onPtrUp);
    app.addEventListener('pointercancel', onPtrUp);
    if (!ticker) ticker = setInterval(tick, 500);
    /* وقت استخدام التطبيق: دقيقة بدقيقة، والتطبيق ظاهر بس */
    if (!beatTimer) {
      beatTimer = setInterval(function () {
        if (document.visibilityState !== 'visible') return;
        S.act('min', 1);
        if (U.nav.page === 'progress') render(true);
      }, 60000);
    }
    /* مفتاح محفوظ ومش عارفين إذا كان شغال: بنسأل جوجل مرة واحدة صغيرة ونقول له النتيجة */
    if (S.hasKey() && !S.state.ai.status) {
      S.state.ai.checking = true;
      S.checkKey().then(function () { S.state.ai.checking = false; S.save(); render(); });
    }
    return { render: function () { render(); }, go: go, theme: applyTheme };
  }

  window.Omnia = { createApp: createApp, render: function () { render(); }, go: go, act: function (n, v) { act(n, v); }, theme: applyTheme };
  Object.defineProperty(window.Omnia, 'state', { get: function () { return S.state; } });

  function auto() {
    if (window.__OMNIA_NO_AUTO) return;
    var el = document.getElementById('omnia-root');
    if (el) createApp(el, { assets: './assets/' });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', auto);
  else auto();
})();
