"use client"

import type { RealtimeChannel } from "@supabase/supabase-js"
import { createClient } from "@/lib/supabase/client"

/**
 * Sincronização entre dispositivos via Supabase Realtime (Broadcast).
 * Não precisa de nenhuma configuração no banco: quem salva algo avisa
 * no canal, e os outros dispositivos recarregam os dados (SWR).
 */

export type SyncScope = "programs" | "events" | "departments"

export interface SyncMessage {
  scope: SyncScope
  id?: string
  from?: string
}

const CHANNEL = "organizaiasd-sync"
const EVENT = "changed"
/** Identifica esta aba, para ignorar os próprios avisos. */
const DEVICE = Math.random().toString(36).slice(2)

let channel: RealtimeChannel | null = null

export function getSyncChannel(): RealtimeChannel | null {
  if (channel) return channel
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return null
  try {
    channel = createClient().channel(CHANNEL, { config: { broadcast: { self: false } } })
  } catch {
    channel = null
  }
  return channel
}

export function disposeSyncChannel() {
  if (!channel) return
  const ch = channel
  channel = null
  createClient().removeChannel(ch).catch(() => {})
}

/**
 * Avisa os outros dispositivos que algo mudou. Nunca lança erro.
 * Vai por HTTP, e não pelo WebSocket: quando o celular volta do segundo plano a
 * conexão está caída (às vezes sem o navegador saber) e o aviso se perderia.
 */
export function notifyChange(scope: SyncScope, id?: string) {
  const ch = getSyncChannel()
  if (!ch) return
  const payload: SyncMessage = { scope, id, from: DEVICE }
  ch.httpSend(EVENT, payload).catch(() => ch.send({ type: "broadcast", event: EVENT, payload }).catch(() => {}))
}

/** Aviso que este próprio aparelho mandou (por HTTP ele também volta para quem enviou). */
export function isOwnMessage(msg: SyncMessage) {
  return msg.from === DEVICE
}

/**
 * Confere se a conexão ainda está viva: sem resposta em alguns segundos, reconecta.
 * O segundo sendHeartbeat derruba a conexão quando o primeiro ficou sem resposta.
 */
export function checkSyncConnection() {
  const { realtime } = createClient()
  if (!realtime.isConnected()) return
  const answered = () => !realtime.pendingHeartbeatRef
  if (answered()) realtime.sendHeartbeat()
  setTimeout(() => {
    if (!answered()) realtime.sendHeartbeat()
  }, 3000)
}

export const SYNC_EVENT = EVENT
