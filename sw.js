/* أمنية — offline shell
   كل بناء بيغيّر اسم الكاش، وبيغيّر روابط الملفات نفسها (؟v=) عشان المتصفح
   ما يفضلش شايل نسخة قديمة تحت نفس الرابط. الـ sw.js بيتقري من الشبكة على طول،
   وفيه skipWaiting، فأول ما تفتح الصفحة بعد أي تحديث بتنزل النسخة الجديدة. */
var V = '30';
var CACHE = 'omnia-v3-' + V;
var FILES = [
  './',
  './index.html',
  './assets/styles.css?v=' + V,
  './assets/omnia-app.js?v=' + V,
  './assets/icon.svg',
  './assets/icon-192.png',
  './assets/fonts/cairo-arabic.woff2',
  './assets/wall-default.webp',
  './assets/wall-default.jpg',
  './assets/vendor/pdf.min.js',
  './assets/vendor/pdf.worker.min.js',
  './manifest.webmanifest'
];

var DBG = false;
function dbg(msg) {
  if (!DBG) return;
  try {
    caches.open(CACHE).then(function (c) {
      return c.match('/__swlog').then(function (r) { return r ? r.text() : ''; }).then(function (t) {
        return c.put('/__swlog', new Response(t + '\n' + msg));
      });
    }).catch(function () {});
  } catch (e) {}
}

self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) {
    return Promise.all(FILES.map(function (f) {
      /* cache:'reload' = متجاهل كاش المتصفح، عشان بايتات قديمة ما تدخلش الكاش الجديد */
      return fetch(new Request(f, { cache: 'reload' })).then(function (res) {
        if (res && res.ok) return cache.put(f, res);
      }).catch(function () {});
    }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    var old = keys.filter(function (k) { return k !== CACHE; });
    dbg('activate old=' + old.join(','));
    return Promise.all(old.map(function (k) { return caches.delete(k); })).then(function () {
      dbg('deleted');
      return self.clients.claim();
    }).then(function () {
      if (!old.length) return;
      /* كان فيه نسخة قديمة فعلًا: أي تاب لسه على باندل قديم نرجّعه على الجديد.
         التاب اللي بيرد إنه على نفس النسخة ما بنلمسوش. */
      return self.clients.matchAll({ type: 'window' }).then(function (list) {
        dbg('clients at activate=' + list.length);
        return Promise.all(list.map(pullForward));
      });
    });
  }));
});

/* بيسأل التاب: انت شغال على أنهي نسخة؟ */
function ping(client, ms) {
  return new Promise(function (resolve) {
    var ch, done = false;
    try { ch = new MessageChannel(); } catch (e) { resolve(null); return; }
    ch.port1.onmessage = function (ev) { if (done) return; done = true; resolve(String(ev.data == null ? '' : ev.data)); };
    try { client.postMessage({ type: 'omnia-version' }, [ch.port2]); } catch (e) { resolve(null); return; }
    setTimeout(function () { if (!done) { done = true; resolve(null); } }, ms || 500);
  });
}

function ask(client) {
  return ping(client, 500).then(function (v) {
    if (v !== null) return v;
    return ping(client, 500);
  });
}

function pullForward(client) {
  return ask(client).then(function (v) {
    dbg('ask1=' + v);
    if (v === V) return;
    /* استنى لحظة: يمكن التاب بيعمل reload دلوقتي، والصفحة اللي هتطلع هي اللي
       محتاجة السؤال. بنسأل كل التابات، واللي مش على النسخة دي بنرجّعه. */
    return new Promise(function (r) { setTimeout(r, 700); }).then(function () { return pullAll(1); });
  });
}

/* بيسأل كل التابات المفتوحة ويرجّع اللي لسه على نسخة قديمة. لو الـ navigate
   نفسه فشل بنجرّب تاني، لأن الصفحة ممكن تكون بتتعمل لها reload في نفس اللحظة. */
function pullAll(attempt) {
  return self.clients.claim().then(function () {
    return self.clients.matchAll({ type: 'window' });
  }).then(function (list) {
    dbg('pullAll attempt=' + attempt + ' clients=' + list.length);
    return Promise.all(list.map(function (c) {
      return ask(c).then(function (v) {
        dbg('ask2=' + v);
        if (v === V) return;
        return c.navigate(c.url).then(function (res) {
          dbg('navigated=' + (res ? 'ok' : 'null'));
        }).catch(function (e) { dbg('nav fail ' + e); throw e; });
      });
    }));
  }).catch(function () {
    if (attempt >= 4) { dbg('gave up'); return; }
    return new Promise(function (r) { setTimeout(r, 900); }).then(function () { return pullAll(attempt + 1); });
  });
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  var url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (req.mode === 'navigate') {
    /* الصفحة نفسها: من الشبكة الأول (no-store عشان كاش المتصفح ما يرجّعش HTML قديم)،
       والكاش بس لو مفيش نت */
    var fresh;
    try { fresh = new Request(req, { cache: 'no-store' }); } catch (e) { fresh = req; }
    event.respondWith(fetch(fresh).then(function (res) {
      var copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put('./index.html', copy); });
      return res;
    }).catch(function () {
      return caches.match('./index.html').then(function (hit) { return hit || caches.match('./'); });
    }));
    return;
  }
  event.respondWith(caches.match(req).then(function (hit) {
    if (hit) return hit;
    return fetch(req).then(function (res) {
      var copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(req, copy); });
      return res;
    });
  }));
});
