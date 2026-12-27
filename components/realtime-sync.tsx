"use client"

import { useEffect } from "react"
import { mutate } from "swr"
import { checkSyncConnection, disposeSyncChannel, getSyncChannel, isOwnMessage, SYNC_EVENT, type SyncMessage, type SyncScope } from "@/lib/realtime"

const SCOPE_KEYS: Record<SyncScope, string[]> = {
  programs: ["/api/programs"],
  events: ["/api/events"],
  departments: ["/api/departments", "/api/events"],
}

function revalidate(prefixes: string[]) {
  return mutate((key) => typeof key === "string" && prefixes.some((p) => key.startsWith(p)))
}

const ALL_KEYS = ["/api/programs", "/api/events", "/api/departments"]
const FALLBACK_POLL_MS = 20_000

/**
 * Mantém os dados atualizados entre dispositivos.
 * - Conectado ao Realtime: recarrega assim que alguém salva algo.
 * - Ao voltar do segundo plano: recarrega tudo e confere se a conexão não caiu.
 * - Sem Realtime (rede bloqueada, etc.): recarrega a cada 20s enquanto a aba está visível.
 */
export function RealtimeSync() {
  useEffect(() => {
    let pollTimer: ReturnType<typeof setInterval> | null = null
    let wasConnected = false
    let disposed = false

    const startPolling = () => {
      if (pollTimer) return
      pollTimer = setInterval(() => {
        if (document.visibilityState === "visible") revalidate(ALL_KEYS)
      }, FALLBACK_POLL_MS)
    }
    const stopPolling = () => {
      if (pollTimer) clearInterval(pollTimer)
      pollTimer = null
    }

    const channel = getSyncChannel()
    if (!channel) {
      startPolling()
      return stopPolling
    }

    channel
      .on("broadcast", { event: SYNC_EVENT }, ({ payload }) => {
        const msg = payload as SyncMessage
        const keys = SCOPE_KEYS[msg?.scope]
        if (keys && !isOwnMessage(msg)) revalidate(keys)
      })
      .subscribe((status) => {
        if (disposed) return
        if (status === "SUBSCRIBED") {
          stopPolling()
          // Ao reconectar, busca o que pode ter mudado enquanto estava offline.
          if (wasConnected) revalidate(ALL_KEYS)
          wasConnected = true
        } else {
          startPolling()
        }
      })

    // Até conectar, mantém o polling como rede de segurança.
    startPolling()

    const onVisible = () => {
      if (document.visibilityState !== "visible") return
      revalidate(ALL_KEYS)
      checkSyncConnection()
    }
    document.addEventListener("visibilitychange", onVisible)

    return () => {
      disposed = true
      document.removeEventListener("visibilitychange", onVisible)
      stopPolling()
      disposeSyncChannel()
    }
  }, [])

  return null
}
