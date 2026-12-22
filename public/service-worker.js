const BUILD_VERSION = new URL(self.location.href).searchParams.get('v') || '20261222-265';
const CACHE_NAME = 'hansalmae-supabase-build-' + BUILD_VERSION;
const versioned = function (path) {
  return path + '?v=' + encodeURIComponent(BUILD_VERSION);
};

const REQUIRED_ASSETS = [
  versioned('./winter-snow.js'),
  versioned('./teacher-enrollment.js'),
  versioned('./teacher-records.js'),
  versioned('./teacher-records.css'),
  versioned('./battle-audio.js'),
  versioned('./word-audio.js'),
  versioned('./word-audio.css'),
  versioned('./flashcards.js'),
  versioned('./flashcards.css'),
  './fonts/battle-jua.css',
  './images/battle/wood-deck-v1.svg',
  './images/battle/wood-scoreboard-v1.svg',
  './images/battle/farm-arena-v1.svg',
  './images/battle/citadel-v1.webp',
  './images/battle/festival.webp',
  './images/battle/awards.webp',
  './images/reactions/hansalmae-reactions-v1.webp',
  versioned('./battle-rooms.js'),
  versioned('./battle-rooms.css'),
  versioned('./home-refresh.css'),
  versioned('./teacher-workspace.css'),
  versioned('./login-polish.css'),
  versioned('./login-polish.js'),
  versioned('./signup-polish.css'),
  versioned('./tablet-layout.css'),
  versioned('./desktop-layout.css'),
  versioned('./wide-bottom-nav.css'),
  versioned('./signup-polish.js'),
  './icon-chick-180.png',
  './icon-chick-192.png',
  './icon-chick-512.png',
  './icon-chick-maskable-512.png',
  './favicon-chick-32.png',
  versioned('./favicon-chick-32.png'),
  versioned('./manifest.json'),
  versioned('./ios-page-scroll.js'),
  versioned('./teacher-exam-navigation.js'),
  versioned('./exam-visuals.css'),
  versioned('./battle-chat.js'),
  versioned('./friend-battle.js'),
  versioned('./friend-battle.css'),
  versioned('./app-dialogs.js'),
  versioned('./app-dialogs.css'),
  versioned('./personal-dialogs.js'),
  './',
  './index.html',
  versioned('./test-setup.js'),
  versioned('./wrong-review.js'),
  versioned('./wrong-review.css'),
  versioned('./test-setup.css'),
  versioned('./vocab-polish.css'),
  versioned('./student-ui.css'),
  './design-v1.css',
  './design-v2-mobile-nav.css',
  './design-v3-test-rewards.css',
  './ui-icons.css',
  versioned('./ui-icons.js'),
  './teacher-modern.css',
  './fonts/PretendardVariable.woff2',
  './manifest.json',
  versioned('./config.js'),
  versioned('./quiz-choices.js'),
  versioned('./school-runtime.js'),
  versioned('./app-update.js'),
  versioned('./school-vocab.js'),
  versioned('./school-vocab-student-page.js'),
  versioned('./school-vocab-free-test-ui.js'),
  versioned('./school-vocab-free-test-match.js'),
  versioned('./school-vocab-selection-fix.js'),
  versioned('./school-vocab-nav-close-fix.js'),
  versioned('./school-vocab-student-polish.js'),
  versioned('./school-vocab-custom-icon.js'),
  versioned('./learning-shortcut-stable-layout.js'),
  versioned('./school-vocab-shortcut-status.js'),
  versioned('./word-cover.js'),
  versioned('./school-content-student.js')
];

const OPTIONAL_ASSETS = [
  './images/battle-faceoff-cien-v3.webp',
  './teacher.html',
  versioned('./school-vocab-ui-patch.js'),
  versioned('./teacher-school-vocab-search-fix.js'),
  versioned('./teacher-school-vocab-tab-fix.js'),
  versioned('./teacher-school-vocab-edit-fix.js'),
  versioned('./teacher-school-vocab-exam-polish.js'),
  versioned('./school-content-teacher.js'),
  versioned('./teacher-settings.js'),
  versioned('./teacher-settings.css'),
  './images/emblems/title-chick.webp',
  './images/emblems/event-christmas.webp',
  './images/emblems/title-collector.webp',
  './images/emblems/title-predator.webp',
  './images/emblems/title-holic.webp',
  './images/emblems/title-slayer.webp',
  './images/emblems/title-madman.webp',
  './images/emblems/title-dictionary.webp',
  './images/emblems/achievement-king.webp',
  './images/emblems/achievement-success.webp',
  './images/emblems/achievement-madness-max.webp',
  './images/emblems/achievement-conqueror.webp',
  './images/emblems/achievement-teacher-blessing.webp',
  './images/emblems/achievement-reborn.webp',
  './images/emblems/achievement-vocab-trainer.webp',
  './images/emblems/achievement-wrong-hunter.webp'
];

self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(CACHE_NAME).then(function (cache) {
    return cache.addAll(REQUIRED_ASSETS.map(function (asset) { return new Request(asset, { cache: 'reload' }); })).then(function () {
      return Promise.all(OPTIONAL_ASSETS.map(function (asset) {
        // Refresh replaced artwork instead of copying an old HTTP-cache response.
        const request = asset.startsWith('./images/emblems/') ? new Request(asset, { cache: 'reload' }) : asset;
        return cache.add(request).catch(function () { return null; });
      }));
    });
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (key) { return key !== CACHE_NAME; })
      .map(function (key) { return caches.delete(key); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('push', function (event) {
  let data = {};
  try { data = event.data ? event.data.json() : {}; }
  catch (_error) { data = { body: event.data ? event.data.text() : '' }; }
  event.waitUntil(self.registration.showNotification(data.title || '시엔보카', {
    body: data.body || '새로운 알림이 도착했습니다.',
    icon: './icon-chick-192.png',
    badge: './icon-chick-192.png',
    tag: data.tag || 'hansalmae-notification',
    renotify: true,
    vibrate: [180, 80, 180],
    data: { url: data.url || './?push=teacher-exams', examId: data.examId || '' }
  }));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || './?push=teacher-exams', self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
    for (const client of clientList) {
      if ('focus' in client) {
        client.postMessage({ type: 'OPEN_TEACHER_EXAMS' });
        return client.focus();
      }
    }
    return self.clients.openWindow(target);
  }));
});

self.addEventListener('fetch', function (event) {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Already open tabs may request a PNG after this worker takes control.
  if (url.origin === self.location.origin && /\/images\/emblems\/[\w-]+\.png$/.test(url.pathname)) {
    url.pathname = url.pathname.replace(/\.png$/, '.webp');
    event.respondWith(caches.match(url.href).then(hit => hit || fetch(url.href)));
    return;
  }
  if (url.hostname.endsWith('.supabase.co')) return;
  const acceptsHtml = request.mode === 'navigate' || (request.headers.get('accept') || '').includes('text/html');
  if (acceptsHtml) {
    event.respondWith(fetch(request, { cache: 'no-store' }).then(function (response) {
      if (!response || !response.ok) throw new Error('HTML 응답 오류: ' + (response ? response.status : 'NO_RESPONSE'));
      const copy = response.clone();
      caches.open(CACHE_NAME).then(function (cache) { cache.put(request, copy); });
      return response;
    }).catch(function () {
      return caches.match(request).then(function (cached) {
        if (cached) return cached;
        return url.pathname.endsWith('/teacher.html') ? caches.match('./teacher.html') : caches.match('./index.html');
      });
    }));
    return;
  }

  const isCodeAsset = request.destination === 'script' ||
    request.destination === 'style' ||
    /\.(?:js|css)$/i.test(url.pathname);
  if (isCodeAsset) {
    event.respondWith(fetch(request, { cache: 'no-store' }).then(function (response) {
      if (!response || !response.ok) throw new Error('코드 파일 응답 오류: ' + (response ? response.status : 'NO_RESPONSE'));
      const copy = response.clone();
      caches.open(CACHE_NAME).then(function (cache) { cache.put(request, copy); });
      return response;
    }).catch(function () {
      return caches.match(request);
    }));
    return;
  }

  event.respondWith(caches.match(request).then(function (cached) {
    const networkRequest = fetch(request).then(function (response) {
      if (response && response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(function (cache) { cache.put(request, copy); });
      }
      return response;
    }).catch(function () { return cached; });
    return cached || networkRequest;
  }));
});
