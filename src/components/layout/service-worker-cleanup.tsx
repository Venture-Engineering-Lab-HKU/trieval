'use client'

import { useEffect } from 'react'

const CLEANUP_MESSAGE = 'trieval-service-worker-cleared'
const RELOAD_FLAG = 'trieval-sw-cleanup-reloaded'

async function clearOriginCaches() {
  if (!('caches' in window)) return

  const cacheNames = await caches.keys()
  await Promise.all(cacheNames.map((cacheName) => caches.delete(cacheName)))
}

function reloadOnce() {
  if (sessionStorage.getItem(RELOAD_FLAG)) return

  sessionStorage.setItem(RELOAD_FLAG, 'true')
  window.location.reload()
}

export function ServiceWorkerCleanup() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return

    const handleMessage = (event: MessageEvent) => {
      if (event.data?.type === CLEANUP_MESSAGE) {
        reloadOnce()
      }
    }

    const cleanup = async () => {
      try {
        const registrations = await navigator.serviceWorker.getRegistrations()
        if (!registrations.length) {
          await clearOriginCaches()
          return
        }

        await Promise.all(registrations.map((registration) => registration.update().catch(() => undefined)))
        await Promise.all(registrations.map((registration) => registration.unregister().catch(() => undefined)))
        await clearOriginCaches()
        reloadOnce()
      } catch (error) {
        console.warn('Service worker cleanup failed:', error)
      }
    }

    navigator.serviceWorker.addEventListener('message', handleMessage)
    void cleanup()

    return () => {
      navigator.serviceWorker.removeEventListener('message', handleMessage)
    }
  }, [])

  return null
}
