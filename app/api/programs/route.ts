import { createClient } from "@/lib/supabase/server"
import { NextResponse } from "next/server"
import { missingColumnsMessage } from "@/lib/program-utils"

const PROGRAM_WITH_ITEMS = "*, program_items(*)"

function fail(context: string, message: string, status = 500) {
  console.error(`[programs] ${context}:`, message)
  const userMessage = missingColumnsMessage(message)
  return NextResponse.json({ error: userMessage ?? message, ...(userMessage && { userMessage }) }, { status })
}

export async function GET(request: Request) {
  try {
    const supabase = await createClient()
    const { searchParams } = new URL(request.url)
    const id = searchParams.get("id")

    if (id) {
      const { data, error } = await supabase
        .from("programs")
        .select(PROGRAM_WITH_ITEMS)
        .eq("id", id)
        .order("sort_order", { referencedTable: "program_items" })
        .single()

      if (error) return fail("GET by id", error.message)
      return NextResponse.json(data)
    }

    const programType = searchParams.get("program_type")
    let query = supabase.from("programs").select("*")
    if (programType) query = query.eq("program_type", programType)

    const { data, error } = await query.order("program_date", { ascending: false })
    if (error) return fail("GET list", error.message)
    return NextResponse.json(data)
  } catch (err) {
    return fail("GET", String(err))
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient()
    const body = await request.json()

    const { data: program, error: programError } = await supabase
      .from("programs")
      .insert({
        title: body.title,
        program_date: body.program_date,
        leader: body.leader,
        program_type: body.program_type || "sabado",
      })
      .select()
      .single()

    if (programError) return fail("POST program", programError.message)

    if (Array.isArray(body.items) && body.items.length > 0) {
      const hasDetails = body.items.some((item: Record<string, unknown>) => item.details)
      const items = body.items.map((item: Record<string, unknown>, index: number) => ({
        program_id: program.id,
        section: item.section || "Culto Divino",
        time: item.time || "",
        duration: item.duration || "",
        activity: item.activity || "",
        responsible: item.responsible || "",
        sort_order: index,
        ...(hasDetails && { details: item.details || "" }),
      }))

      const { error: itemsError } = await supabase.from("program_items").insert(items)
      if (itemsError) {
        // Não deixa um programa vazio para trás.
        await supabase.from("programs").delete().eq("id", program.id)
        return fail("POST items", itemsError.message)
      }
    }

    const { data } = await supabase
      .from("programs")
      .select(PROGRAM_WITH_ITEMS)
      .eq("id", program.id)
      .order("sort_order", { referencedTable: "program_items" })
      .single()

    return NextResponse.json(data)
  } catch (err) {
    return fail("POST", String(err))
  }
}

/** Atualiza só os campos do cabeçalho (título, data, dirigente). As linhas usam PATCH /api/programs/items. */
export async function PUT(request: Request) {
  try {
    const supabase = await createClient()
    const body = await request.json()
    if (!body.id) return fail("PUT", "ID is required", 400)

    const updates: Record<string, unknown> = {}
    for (const field of ["title", "program_date", "leader"] as const) {
      if (typeof body[field] === "string") updates[field] = body[field]
    }
    if (Object.keys(updates).length === 0) return fail("PUT", "Nothing to update", 400)

    const { error } = await supabase.from("programs").update(updates).eq("id", body.id)
    if (error) return fail("PUT", error.message)

    return NextResponse.json({ success: true })
  } catch (err) {
    return fail("PUT", String(err))
  }
}

export async function DELETE(request: Request) {
  try {
    const supabase = await createClient()
    const { searchParams } = new URL(request.url)
    const id = searchParams.get("id")
    if (!id) return fail("DELETE", "ID is required", 400)

    await supabase.from("program_items").delete().eq("program_id", id)
    const { error } = await supabase.from("programs").delete().eq("id", id)
    if (error) return fail("DELETE", error.message)

    return NextResponse.json({ success: true })
  } catch (err) {
    return fail("DELETE", String(err))
  }
}
