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
}

const CHANNEL = "organizaiasd-sync"
const EVENT = "changed"

let channel: RealtimeChannel | null = null
let connected = false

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
  connected = false
  createClient().removeChannel(ch).catch(() => {})
}

export function setSyncConnected(value: boolean) {
  connected = value
}

export function isSyncConnected() {
  return connected
}

/** Avisa os outros dispositivos que algo mudou. Nunca lança erro. */
export function notifyChange(scope: SyncScope, id?: string) {
  const ch = getSyncChannel()
  if (!ch || !connected) return
  ch.send({ type: "broadcast", event: EVENT, payload: { scope, id } satisfies SyncMessage }).catch(() => {})
}

export const SYNC_EVENT = EVENT
