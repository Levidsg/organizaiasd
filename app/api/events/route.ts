import { createClient } from "@/lib/supabase/server"
import { NextResponse } from "next/server"
import { nowInBrazil, sendPushToAll } from "@/lib/push-server"
import { calledOffNotice, eventUrl, lastMinuteNotice, type SavedEvent } from "@/lib/comissao"

/**
 * Avisa na hora só o que é de última hora (hoje/amanhã), porque o lembrete das 7h já
 * passou: comissão nova, alterada, cancelada (`next` null) ou remarcada.
 * Espera o envio terminar (função serverless) e nunca falha o salvamento.
 */
async function notifyLastMinute(next: SavedEvent | null, previous: SavedEvent | null) {
  try {
    const now = nowInBrazil()
    const notice = (next && lastMinuteNotice(next, now, previous)) || (previous && calledOffNotice(previous, next, now))
    const id = (next || previous)?.id
    if (notice && id) await sendPushToAll({ ...notice, tag: `comissao-${id}`, url: next ? eventUrl(id) : "/" })
  } catch (err) {
    console.error("[push] erro ao avisar comissão de última hora:", err)
  }
}

/** A coluna event_location só existe depois de rodar scripts/004_event_location.sql. */
function saveError(error: { message: string }) {
  const message = error.message.includes("event_location")
    ? "O campo Local ainda não existe no banco. Rode scripts/004_event_location.sql no Supabase."
    : error.message
  return NextResponse.json({ error: message }, { status: 500 })
}

export async function GET(request: Request) {
  try {
    const supabase = await createClient()
    const { searchParams } = new URL(request.url)
    const month = searchParams.get("month")
    const year = searchParams.get("year")
    const departmentId = searchParams.get("department_id")

    // Um evento só (aberto pela notificação). null = não existe mais.
    const id = searchParams.get("id")
    if (id) {
      const { data, error } = await supabase
        .from("events")
        .select("*, departments(id, name, color)")
        .eq("id", id)
        .maybeSingle()
      if (error) {
        console.error("[api] GET event by id error:", error.message, error.code)
        return NextResponse.json({ error: error.message }, { status: 500 })
      }
      return NextResponse.json(data)
    }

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

    const location = typeof body.event_location === "string" ? body.event_location.trim() : ""
    if (location) insertData.event_location = location

    const { data, error } = await supabase
      .from("events")
      .insert(insertData)
      .select("*, departments(id, name, color)")
      .single()

    if (error) {
      console.error("[api] POST events error:", error.message, error.code, error.details, error.hint)
      return saveError(error)
    }
    await notifyLastMinute(data, null)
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

    // Sem o campo = local não mudou: mantém o que está salvo.
    if (typeof body.event_location === "string") updateData.event_location = body.event_location.trim() || null

    // Estado anterior, para só avisar quando data, hora ou local mudam.
    const { data: previous } = await supabase.from("events").select("*").eq("id", body.id).maybeSingle()

    const { data, error } = await supabase
      .from("events")
      .update(updateData)
      .eq("id", body.id)
      .select("*, departments(id, name, color)")
      .single()

    if (error) {
      console.error("[api] PUT events error:", error.message, error.code)
      return saveError(error)
    }
    await notifyLastMinute(data, previous)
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

    // Guarda antes de apagar, para avisar se era uma comissão de hoje ou amanhã.
    const { data: previous } = await supabase.from("events").select("*").eq("id", id).maybeSingle()

    const { error } = await supabase.from("events").delete().eq("id", id)

    if (error) {
      console.error("[api] DELETE events error:", error.message, error.code)
      return NextResponse.json({ error: error.message }, { status: 500 })
    }
    await notifyLastMinute(null, previous)
    return NextResponse.json({ success: true })
  } catch (err) {
    console.error("[api] DELETE events exception:", err)
    return NextResponse.json({ error: "Internal error" }, { status: 500 })
  }
}
