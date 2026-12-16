// Service worker: recebe notificações push (mesmo com o site/app fechado)
// e abre o site ao tocar nelas. Não intercepta requisições (sem cache).
self.addEventListener("install", () => self.skipWaiting())
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()))

// Push enviado pelo servidor (lib/push-server.ts). Toda mensagem precisa virar
// uma notificação visível — o iPhone cancela a assinatura se isso não acontecer.
self.addEventListener("push", (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch (e) {
    data = { body: event.data ? event.data.text() : "" }
  }
  const title = data.title || "OrganizaIASD"
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      tag: data.tag,
      renotify: Boolean(data.tag),
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      vibrate: [200, 100, 200],
      data: { url: data.url || "/" },
    }),
  )
})

// O navegador trocou a assinatura (expirou/renovou): salva a nova no servidor.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      const options = event.oldSubscription && event.oldSubscription.options
      const sub = event.newSubscription || (options ? await self.registration.pushManager.subscribe(options) : null)
      if (!sub) return
      await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: sub.toJSON() }),
      })
    })(),
  )
})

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
