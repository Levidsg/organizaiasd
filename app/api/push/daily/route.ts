import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { comissaoBody, sendPushToAll, todayInBrazil } from "@/lib/push-server"

/**
 * Lembrete diário (agendado em vercel.json → "schedules"): avisa por push
 * as comissões do dia. Protegido por CRON_SECRET.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new NextResponse("Unauthorized", { status: 401 })
  }

  const today = todayInBrazil()
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("events")
    .select("id, activity, event_date, event_time")
    .eq("is_comissao", true)
    .eq("event_date", today)
    .order("event_time")

  if (error) {
    console.error("[push] daily: erro ao buscar comissões:", error.message)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  const results = []
  for (const event of data || []) {
    results.push(
      await sendPushToAll({
        title: "⚠️ Comissão hoje",
        body: comissaoBody(event.activity, event.event_date, event.event_time),
        tag: `comissao-${event.id}`,
        url: "/",
      }),
    )
  }
  return NextResponse.json({ date: today, events: data?.length || 0, results })
}
