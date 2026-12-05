const CACHE_NAME = 'uhad-pwa-v3';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

function saveSharedFiles(files, title, text) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('uhad-share', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('inbox')) {
        db.createObjectStore('inbox');
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('inbox', 'readwrite');
      tx.objectStore('inbox').put({
        files: files,
        title: title || '',
        text: text || '',
        ts: Date.now()
      }, 'latest');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
  });
}

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);

  // Handle Web Share Target POST
  if (event.request.method === 'POST' && url.searchParams.get('share') === '1') {
    event.respondWith((async () => {
      try {
        const formData = await event.request.formData();
        const rawFiles = formData.getAll('files');
        const validFiles = [];
        for (const f of rawFiles) {
          if (f && typeof f === 'object' && f.size > 0) {
            validFiles.push(f);
          }
        }
        const title = formData.get('title') || '';
        const text = formData.get('text') || '';
        if (validFiles.length > 0) {
          await saveSharedFiles(validFiles, title, text);
        }
      } catch (err) {
        console.error('Share target error:', err);
      }
      return Response.redirect('./index.html?shared=1', 303);
    })());
    return;
  }

  // Network-first for HTML so updates on GitHub appear fast, fallback to cache
  if (event.request.mode === 'navigate' || url.pathname.endsWith('index.html')) {
    event.respondWith(
      fetch(event.request)
        .then(res => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(c => c.put(event.request, copy));
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Cache-first for static assets
  if (event.request.method === 'GET' && url.origin === self.location.origin) {
    event.respondWith(
      caches.match(event.request).then(cached => {
        return cached || fetch(event.request).then(res => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then(c => c.put(event.request, copy));
          }
          return res;
        });
      })
    );
  }
});
