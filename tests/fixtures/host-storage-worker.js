// Same-origin host worker used only by the isolated storage-deletion audit.
self.addEventListener('install',()=>self.skipWaiting())
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
