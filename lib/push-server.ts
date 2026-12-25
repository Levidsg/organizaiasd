import webpush, { WebPushError } from "web-push"
import { createAdminClient } from "@/lib/supabase/admin"

/**
 * Envio de Web Push (servidor).
 * Variáveis necessárias na Vercel:
 *   NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto: ou https:),
 *   SUPABASE_SERVICE_ROLE_KEY
 */

export interface PushPayload {
  title: string
  body: string
  url?: string
  tag?: string
}

export const TIME_ZONE = "America/Sao_Paulo"

let configured: boolean | null = null

function configure() {
  if (configured !== null) return configured
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const privateKey = process.env.VAPID_PRIVATE_KEY
  const subject = process.env.VAPID_SUBJECT || "https://v0-agendaiasd.vercel.app"
  if (!publicKey || !privateKey) {
    console.warn("[push] VAPID não configurado: notificações push desativadas")
    configured = false
    return false
  }
  webpush.setVapidDetails(subject, publicKey, privateKey)
  configured = true
  return true
}

/**
 * Envia para todas as assinaturas e espera terminar (em função serverless,
 * responder antes faria o envio ser cortado). Remove assinaturas expiradas (404/410).
 */
export async function sendPushToAll(payload: PushPayload) {
  const result = { sent: 0, removed: 0, failed: 0 }
  if (!configure()) return result
  const supabase = createAdminClient()
  if (!supabase) {
    console.warn("[push] SUPABASE_SERVICE_ROLE_KEY ausente: notificações push desativadas")
    return result
  }

  const { data: subs, error } = await supabase.from("push_subscriptions").select("endpoint, p256dh, auth")
  if (error) {
    console.error("[push] erro ao ler assinaturas:", error.message)
    return result
  }

  const body = JSON.stringify(payload)
  const expired: string[] = []

  await Promise.all(
    (subs || []).map(async (sub) => {
      try {
        const res = await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          body,
          { TTL: 60 * 60 * 24, urgency: "high", topic: payload.tag?.slice(0, 32).replace(/[^A-Za-z0-9_-]/g, "") || undefined },
        )
        if (res.statusCode >= 200 && res.statusCode < 300) result.sent++
        else result.failed++
      } catch (err) {
        const status = err instanceof WebPushError ? err.statusCode : 0
        if (status === 404 || status === 410) {
          expired.push(sub.endpoint)
        } else {
          result.failed++
          // 403 = chave VAPID inválida ou subject ruim.
          console.error(`[push] falha ${status} em ${new URL(sub.endpoint).host}:`, err instanceof WebPushError ? err.body : String(err))
        }
      }
    }),
  )

  if (expired.length) {
    await supabase.from("push_subscriptions").delete().in("endpoint", expired)
    result.removed = expired.length
  }
  console.log(`[push] "${payload.title}": ${result.sent} enviadas, ${result.removed} expiradas, ${result.failed} falhas`)
  return result
}

export function todayInBrazil() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(new Date())
}

/** Data e hora de agora no Brasil: { date: "2026-12-25", time: "20:09" } */
export function nowInBrazil() {
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit" }).format(new Date())
  return { date: todayInBrazil(), time }
}
