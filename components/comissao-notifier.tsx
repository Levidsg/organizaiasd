"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import useSWR from "swr"
import { toast } from "sonner"
import { ensurePushSubscription, registerServiceWorker } from "@/lib/push-client"
import { comissaoReminder, eventUrl, type ComissaoEvent } from "@/lib/comissao"

/**
 * Lembretes de comissão: 7 dias antes e 1 dia antes (regras e textos em lib/comissao.ts).
 * Agendar uma comissão não avisa ninguém na hora, para não disparar vários avisos
 * quando a agenda do ano é cadastrada de uma vez. Exceção: comissão de última hora
 * (hoje ou amanhã) criada, alterada, remarcada ou cancelada, que o servidor avisa na hora.
 * - Ao entrar no site, pede para ativar as notificações (uma vez por sessão, enquanto não decidido).
 * - Com permissão, assina o Web Push: o servidor manda os lembretes mesmo com o site fechado
 *   (app/api/push/daily). Aí os avisos locais viram só alertas no site, para não repetir.
 * - Sem permissão (ou sem suporte, ex.: iPhone fora da tela inicial), mostra o alerta dentro do site.
 */

const NOTIFIED_KEY = "comissao-notified"
const PROMPTED_KEY = "comissao-notif-prompted"
const ALERTED_KEY = "comissao-alerted"
const RECHECK_MS = 15 * 60 * 1000

const fetcher = async (url: string) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(String(res.status))
  return res.json()
}

function isoDate(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

function readSet(storage: Storage | undefined, key: string): Set<string> {
  try {
    return new Set(JSON.parse(storage?.getItem(key) || "[]"))
  } catch {
    return new Set()
  }
}

function writeSet(storage: Storage | undefined, key: string, set: Set<string>) {
  try {
    // Guarda só os 200 mais recentes para não crescer para sempre.
    storage?.setItem(key, JSON.stringify([...set].slice(-200)))
  } catch {}
}

function notificationsSupported() {
  return typeof window !== "undefined" && "Notification" in window
}

async function showSystemNotification(title: string, body: string, tag: string, url: string) {
  const options: NotificationOptions & { vibrate?: number[] } = {
    body,
    tag,
    icon: "/icon.svg",
    requireInteraction: true,
    vibrate: [200, 100, 200],
    data: { url },
  }
  // No Android, notificações só funcionam pelo service worker.
  if ("serviceWorker" in navigator) {
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
    ])
    if (reg) {
      await reg.showNotification(title, options)
      return
    }
  }
  new Notification(title, options)
}

export function ComissaoNotifier() {
  const router = useRouter()
  const [today, setToday] = useState<string | null>(null)
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("default")
  const [pushActive, setPushActive] = useState(false)
  // Só dispara alertas depois de saber se o push está ativo (evita notificação duplicada).
  const [pushChecked, setPushChecked] = useState(false)

  // Inicialização (só no navegador).
  useEffect(() => {
    setToday(isoDate(new Date()))
    const current = notificationsSupported() ? Notification.permission : "unsupported"
    setPermission(current)
    registerServiceWorker()
    // Já autorizado: confirma a assinatura de push (renova se expirou ou mudou a chave).
    if (current === "granted")
      ensurePushSubscription().then((ok) => {
        setPushActive(ok)
        setPushChecked(true)
      })
    else setPushChecked(true)

    // Atualiza a data de tempos em tempos (para os lembretes saírem no dia certo com a aba aberta).
    const timer = setInterval(() => setToday(isoDate(new Date())), RECHECK_MS)
    return () => clearInterval(timer)
  }, [])

  const requestPermission = useCallback(async () => {
    if (!notificationsSupported()) return
    try {
      const result = await Notification.requestPermission()
      setPermission(result)
      if (result === "granted") {
        toast.success("Notificações de comissão ativadas!")
        setPushActive(await ensurePushSubscription())
      }
      else if (result === "denied") toast.info("Notificações bloqueadas. Dá para ativar depois nas configurações do navegador.")
    } catch {}
  }, [])

  // Ao entrar no site: convida a ativar (depois da animação de abertura).
  useEffect(() => {
    if (permission !== "default") return
    let prompted = false
    try {
      prompted = sessionStorage.getItem(PROMPTED_KEY) === "1"
      sessionStorage.setItem(PROMPTED_KEY, "1")
    } catch {}
    if (prompted) return
    const timer = setTimeout(() => {
      toast("Ativar notificações?", {
        description: "Receba um lembrete 7 dias e 1 dia antes de cada comissão, mesmo com o site fechado.",
        duration: 20000,
        action: { label: "Ativar", onClick: () => void requestPermission() },
        cancel: { label: "Agora não", onClick: () => {} },
      })
    }, 2300)
    return () => clearTimeout(timer)
  }, [permission, requestPermission])

  const { data } = useSWR<ComissaoEvent[]>(today ? `/api/events?comissao=1&from=${today}` : null, fetcher)

  // Dispara as notificações / alertas pendentes.
  useEffect(() => {
    if (!today || !pushChecked || !Array.isArray(data)) return
    const due = data.flatMap((event) => {
      const reminder = comissaoReminder(event, today)
      return reminder ? [{ event, reminder }] : []
    })
    if (due.length === 0) return

    // Com push ativo, o servidor já manda as notificações do sistema; aqui fica só o alerta no site.
    const useSystem = permission === "granted" && !pushActive
    const store = useSystem ? localStorage : sessionStorage
    const storeKey = useSystem ? NOTIFIED_KEY : ALERTED_KEY
    const seen = readSet(store, storeKey)

    for (const { event, reminder } of due) {
      const key = `${event.id}|${event.event_date}|${event.event_time || ""}|${reminder.days}`
      if (seen.has(key)) continue
      seen.add(key)

      const { title, body } = reminder
      const url = eventUrl(event.id)
      const showToast = () =>
        toast.warning(title, {
          description: body,
          descriptionClassName: "whitespace-pre-line",
          duration: 10000,
          action: { label: "Ver", onClick: () => router.push(url) },
        })

      if (useSystem) showSystemNotification(title, body, `comissao-${event.id}`, url).catch(showToast)
      else showToast()
    }
    writeSet(store, storeKey, seen)
  }, [data, today, permission, pushActive, pushChecked, router])

  return null
}
