"use client"

/**
 * Assinatura de Web Push no navegador. Com ela o servidor consegue mandar
 * notificações mesmo com o site fechado:
 * - Android / computador: funciona direto no navegador (Chrome, Edge, Firefox), sem instalar.
 * - iPhone / iPad: a Apple só libera notificações para o site adicionado à Tela de Início.
 */

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || ""

export function isStandalone() {
  if (typeof window === "undefined") return false
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true
}

export function isIOS() {
  if (typeof navigator === "undefined") return false
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
}

export function pushSupported() {
  return Boolean(PUBLIC_KEY) && typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window
}

function base64UrlToUint8Array(base64Url: string) {
  const padding = "=".repeat((4 - (base64Url.length % 4)) % 4)
  const base64 = (base64Url + padding).replace(/-/g, "+").replace(/_/g, "/")
  const raw = atob(base64)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array) {
  if (!a) return false
  const view = new Uint8Array(a)
  return view.length === b.length && view.every((v, i) => v === b[i])
}

export async function registerServiceWorker() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null
  try {
    return await navigator.serviceWorker.register("/sw.js")
  } catch {
    return null
  }
}

/** Garante que este aparelho está assinado e salvo no servidor. Requer permissão já concedida. */
export async function ensurePushSubscription(): Promise<boolean> {
  if (!pushSupported() || Notification.permission !== "granted") return false
  try {
    await registerServiceWorker()
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000)),
    ])
    if (!reg) return false
    const key = base64UrlToUint8Array(PUBLIC_KEY)
    let sub = await reg.pushManager.getSubscription()
    // Chave VAPID trocou no servidor: assina de novo, senão o envio dá 403.
    if (sub && !sameKey(sub.options.applicationServerKey, key)) {
      await sub.unsubscribe().catch(() => {})
      sub = null
    }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
    const res = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subscription: sub.toJSON() }),
    })
    return res.ok
  } catch (err) {
    console.warn("[push] não foi possível assinar:", err)
    return false
  }
}
