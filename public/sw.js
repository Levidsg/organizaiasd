// Service worker mínimo: só exibe notificações e abre o site ao tocar nelas.
// Não intercepta requisições (sem cache), então não muda o funcionamento do site.
self.addEventListener("install", () => self.skipWaiting())
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()))

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || "/"
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      for (const win of windows) {
        if ("focus" in win) return win.focus()
      }
      return self.clients.openWindow(url)
    }),
  )
})
