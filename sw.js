/* Service worker: network-first for our own files (so updates always reach the
   device when online), and the saved copy when the network is missing or slow. */
const CACHE = 'expense-tracker-v81';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './manifest.it.webmanifest',
  './css/style.css',
  './js/i18n.js',
  './js/i18n-it.js',
  './js/util.js',
  './js/db.js',
  './js/charts.js',
  './js/csv.js',
  './js/detect.js',
  './js/xlsx.js',
  './js/wallet.js',
  './js/notify.js',
  // js/app/: every <script> in index.html must be listed (tests/run.js checks)
  './js/app/core/state.js',
  './js/app/core/navigation.js',
  './js/app/core/sheets.js',
  './js/app/core/icons.js',
  './js/app/core/blocks.js',
  './js/app/privacy.js',
  './js/app/onboarding.js',
  './js/app/budget.js',
  './js/app/plan.js',
  './js/app/refunds.js',
  './js/app/trips.js',
  './js/app/categories.js',
  './js/app/groups.js',
  './js/app/merchants.js',
  './js/app/subscriptions.js',
  './js/app/views/dashboard.js',
  './js/app/views/search.js',
  './js/app/views/stats.js',
  './js/app/views/stats-trends.js',
  './js/app/views/stats-year.js',
  './js/app/views/stats-calendar.js',
  './js/app/views/stats-places.js',
  './js/app/views/transactions.js',
  './js/app/views/tx-sheet.js',
  './js/app/views/accounts.js',
  './js/app/views/settings.js',
  './js/app/data/reminders.js',
  './js/app/data/backup-check.js',
  './js/app/data/autosave.js',
  './js/app/data/encryption.js',
  './js/app/data/backup.js',
  './js/app/data/import-memory.js',
  './js/app/data/statement-import.js',
  './js/app/data/review.js',
  './js/app/data/csv-wizard.js',
  './js/app/data/grid-import.js',
  './js/app/boot.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  // 'reload' as below: a new version must not be put together from the browser's old copies
  const files = ASSETS.map((url) => new Request(url, { cache: 'reload' }));
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(files)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return; // don't touch cross-origin

  /* Network-first: fetch fresh, update the cache, fall back to cache when offline.
     `cache: 'reload'` matters more than it looks — without it this fetch is still
     served by the browser's own HTTP cache, and a host sending `max-age=600` (GitHub
     Pages does) can hand back yesterday's app.js while we believe we went to the
     network. That made a shipped feature invisible on an installed copy. */
  let kept;
  const fresh = fetch(e.request, { cache: 'reload' }).then((res) => {
    if (res && res.ok) {
      const copy = res.clone();
      kept = caches.open(CACHE).then((c) => c.put(e.request, copy));
    }
    return res;
  });
  e.waitUntil(fresh.then(() => kept).catch(() => {}));     // also when it comes too late to be shown
  e.respondWith(answer(e.request, fresh));
});

/* A network that is there but barely moves (a train, a lift) is worse than none: the app
   stayed blank until it gave up. After this long the saved copy is shown. */
const NETWORK_WAIT_MS = 3000;
const SLOW_FOR_MS = 10000;
let slowUntil = 0;           // one late file: the others of the same page don't wait again

async function answer(request, fresh) {
  const saved = await savedCopy(request);
  if (!saved) return fresh.catch(() => Response.error());
  const late = new Promise((done) =>
    setTimeout(done, Date.now() < slowUntil ? 0 : NETWORK_WAIT_MS, null));
  const res = await Promise.race([fresh, late]).catch(() => saved);
  if (!res) slowUntil = Date.now() + SLOW_FOR_MS;
  return res && res.ok ? res : saved;            // an error page (the site is down) isn't the app
}

async function savedCopy(request) {
  return (await caches.match(request, { ignoreSearch: true })) ||
    (request.mode === 'navigate' ? caches.match('./index.html') : undefined);
}
