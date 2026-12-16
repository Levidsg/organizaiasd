import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"

/** Salva (ou atualiza) a assinatura de push deste aparelho. */
export async function POST(request: Request) {
  try {
    const supabase = createAdminClient()
    if (!supabase) return NextResponse.json({ error: "push not configured" }, { status: 503 })

    const body = await request.json()
    const sub = body?.subscription
    const endpoint: unknown = sub?.endpoint
    const p256dh: unknown = sub?.keys?.p256dh
    const auth: unknown = sub?.keys?.auth
    if (typeof endpoint !== "string" || !endpoint.startsWith("https://") || typeof p256dh !== "string" || typeof auth !== "string") {
      return NextResponse.json({ error: "invalid subscription" }, { status: 400 })
    }

    const { error } = await supabase.from("push_subscriptions").upsert(
      {
        endpoint,
        p256dh,
        auth,
        user_agent: request.headers.get("user-agent")?.slice(0, 300) || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "endpoint" },
    )
    if (error) {
      console.error("[push] erro ao salvar assinatura:", error.message)
      return NextResponse.json({ error: error.message }, { status: 500 })
    }
    return NextResponse.json({ success: true })
  } catch (err) {
    console.error("[push] subscribe exception:", err)
    return NextResponse.json({ error: "Internal error" }, { status: 500 })
  }
}

/** Remove a assinatura (quando o usuário desativa). */
export async function DELETE(request: Request) {
  try {
    const supabase = createAdminClient()
    if (!supabase) return NextResponse.json({ success: true })
    const { endpoint } = await request.json()
    if (typeof endpoint === "string") await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint)
    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ error: "Internal error" }, { status: 500 })
  }
}
