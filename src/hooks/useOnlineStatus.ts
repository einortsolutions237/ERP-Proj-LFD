'use client'
import { useSyncExternalStore } from 'react'

function subscribe(onChange: () => void): () => void {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

// The server snapshot is `true` to avoid a hydration mismatch (the server has
// no concept of "online" — it always renders as if connected); the client
// snapshot reads navigator.onLine immediately after hydration, before the user
// can interact with anything, and re-reads on every online/offline event.
// useSyncExternalStore is the canonical way to subscribe to a browser source
// like this without a setState-in-effect.
export function useOnlineStatus(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true
  )
}
