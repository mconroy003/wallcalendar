// App-shell cache. Deliberately network-first for everything so the wall
// display never shows stale data -- the cache only kicks in when the network
// is unavailable, which on a kiosk means "the wifi blipped" rather than
// "the user is offline on purpose".

const CACHE = 'wall-calendar-v1'
const SHELL = ['/', '/index.html', '/manifest.webmanifest']

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET') return

  // Never cache API traffic -- Supabase and the weather API must always be live.
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  event.respondWith(
    fetch(request)
      .then(response => {
        const copy = response.clone()
        caches.open(CACHE).then(cache => cache.put(request, copy))
        return response
      })
      .catch(() => caches.match(request).then(hit => hit || caches.match('/index.html')))
  )
})
