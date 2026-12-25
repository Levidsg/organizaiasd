import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { sendPushToAll, todayInBrazil } from "@/lib/push-server"
import { addDays, comissaoReminder, eventUrl, REMINDER_DAYS, type ComissaoEvent } from "@/lib/comissao"

/**
 * Lembretes de comissão (agendado em vercel.json → "schedules"): todo dia avisa
 * por push as comissões que são daqui a 7 dias e as de amanhã. Protegido por CRON_SECRET.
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
    .select("*")
    .eq("is_comissao", true)
    .in("event_date", REMINDER_DAYS.map((n) => addDays(today, n)))
    .order("event_date")
    .order("event_time")

  if (error) {
    console.error("[push] daily: erro ao buscar comissões:", error.message)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  const results = []
  for (const event of (data || []) as ComissaoEvent[]) {
    const reminder = comissaoReminder(event, today)
    if (!reminder) continue
    results.push(
      await sendPushToAll({ title: reminder.title, body: reminder.body, tag: `comissao-${event.id}`, url: eventUrl(event.id) }),
    )
  }
  return NextResponse.json({ date: today, events: results.length, results })
}
