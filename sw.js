// MCLASS service worker: makes the site installable. It never stores pages, so users always get the newest version.
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function (e) {
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).catch(function () {
      return new Response('<meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:sans-serif;text-align:center;padding:40px"><h2>No internet connection</h2><p>MCLASS needs the internet. Connect and open the app again.</p></body>',
        { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }));
  }
});
