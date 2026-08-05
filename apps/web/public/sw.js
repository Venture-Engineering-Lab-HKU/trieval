const CLEANUP_MESSAGE = 'trieval-service-worker-cleared'

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys()
      await Promise.all(cacheNames.map((cacheName) => caches.delete(cacheName)))
      await self.clients.claim()

      const clients = await self.clients.matchAll({ type: 'window' })
      clients.forEach((client) => {
        client.postMessage({ type: CLEANUP_MESSAGE })
      })

      await self.registration.unregister()
    })()
  )
})
