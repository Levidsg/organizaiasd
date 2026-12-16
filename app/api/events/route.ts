import { createClient } from "@/lib/supabase/server"
import { NextResponse } from "next/server"
import { comissaoBody, sendPushToAll, todayInBrazil } from "@/lib/push-server"

interface ComissaoFields {
  id: string
  activity: string
  event_date: string
  event_time: string | null
}

/** Push para todos os aparelhos. Espera o envio terminar (função serverless). Nunca falha a requisição. */
async function notifyComissao(event: ComissaoFields, title: string) {
  if (event.event_date < todayInBrazil()) return
  try {
    await sendPushToAll({ title, body: comissaoBody(event.activity, event.event_date, event.event_time), tag: `comissao-${event.id}`, url: "/" })
  } catch (err) {
    console.error("[push] erro ao notificar comissão:", err)
  }
}

export async function GET(request: Request) {
  try {
    const supabase = await createClient()
    const { searchParams } = new URL(request.url)
    const month = searchParams.get("month")
    const year = searchParams.get("year")
    const departmentId = searchParams.get("department_id")

    let query = supabase
      .from("events")
      .select("*, departments(id, name, color)")
      .order("event_date")

    if (month && month !== "all") query = query.eq("month", parseInt(month))
    if (year && year !== "" && !isNaN(parseInt(year))) query = query.eq("year", parseInt(year))
    if (departmentId && departmentId !== "all") query = query.eq("department_id", departmentId)
    // Comissões a partir de uma data (usado pelas notificações).
    if (searchParams.get("comissao") === "1") query = query.eq("is_comissao", true)
    const from = searchParams.get("from")
    if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) query = query.gte("event_date", from)

    const { data, error } = await query

    if (error) {
      console.error("[api] GET events error:", error.message, error.code)
      return NextResponse.json({ error: error.message }, { status: 500 })
    }
    return NextResponse.json(data)
  } catch (err) {
    console.error("[api] GET events exception:", err)
    return NextResponse.json({ error: "Internal error" }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient()
    const body = await request.json()

    const eventDate = new Date(body.event_date + "T12:00:00")
    const month = eventDate.getMonth() + 1
    const year = eventDate.getFullYear()

    const insertData: Record<string, unknown> = {
      event_date: body.event_date,
      activity: body.activity,
      event_time: body.event_time || null,
      month,
      year,
    }

    if (body.department_id && body.department_id !== "" && body.department_id !== "none") {
      insertData.department_id = body.department_id
    }

    if (body.is_comissao) {
      insertData.is_comissao = true
    }

    const { data, error } = await supabase
      .from("events")
      .insert(insertData)
      .select("*, departments(id, name, color)")
      .single()

    if (error) {
      console.error("[api] POST events error:", error.message, error.code, error.details, error.hint)
      return NextResponse.json({ error: error.message }, { status: 500 })
    }
    if (data?.is_comissao) await notifyComissao(data, "⚠️ Nova comissão agendada")
    return NextResponse.json(data)
  } catch (err) {
    console.error("[api] POST events exception:", err)
    return NextResponse.json({ error: "Internal error" }, { status: 500 })
  }
}

export async function PUT(request: Request) {
  try {
    const supabase = await createClient()
    const body = await request.json()

    const eventDate = new Date(body.event_date + "T12:00:00")
    const month = eventDate.getMonth() + 1
    const year = eventDate.getFullYear()

    const updateData: Record<string, unknown> = {
      event_date: body.event_date,
      activity: body.activity,
      event_time: body.event_time || null,
      month,
      year,
    }

    if (body.department_id && body.department_id !== "" && body.department_id !== "none") {
      updateData.department_id = body.department_id
    } else {
      updateData.department_id = null
    }

    updateData.is_comissao = body.is_comissao || false

    // Estado anterior, para só notificar quando a comissão é nova ou muda de data/hora.
    const { data: previous } = await supabase
      .from("events")
      .select("is_comissao, event_date, event_time")
      .eq("id", body.id)
      .maybeSingle()

    const { data, error } = await supabase
      .from("events")
      .update(updateData)
      .eq("id", body.id)
      .select("*, departments(id, name, color)")
      .single()

    if (error) {
      console.error("[api] PUT events error:", error.message, error.code)
      return NextResponse.json({ error: error.message }, { status: 500 })
    }
    if (data?.is_comissao) {
      if (!previous?.is_comissao) await notifyComissao(data, "⚠️ Nova comissão agendada")
      else if (previous.event_date !== data.event_date || (previous.event_time || null) !== (data.event_time || null))
        await notifyComissao(data, "⚠️ Comissão remarcada")
    }
    return NextResponse.json(data)
  } catch (err) {
    console.error("[api] PUT events exception:", err)
    return NextResponse.json({ error: "Internal error" }, { status: 500 })
  }
}

export async function DELETE(request: Request) {
  try {
    const supabase = await createClient()
    const { searchParams } = new URL(request.url)
    const id = searchParams.get("id")

    if (!id) return NextResponse.json({ error: "ID is required" }, { status: 400 })

    const { error } = await supabase.from("events").delete().eq("id", id)

    if (error) {
      console.error("[api] DELETE events error:", error.message, error.code)
      return NextResponse.json({ error: error.message }, { status: 500 })
    }
    return NextResponse.json({ success: true })
  } catch (err) {
    console.error("[api] DELETE events exception:", err)
    return NextResponse.json({ error: "Internal error" }, { status: 500 })
  }
}
