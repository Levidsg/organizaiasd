import { createClient } from "@/lib/supabase/server"
import { NextResponse } from "next/server"
import { missingColumnsMessage } from "@/lib/program-utils"

const EDITABLE_FIELDS = ["section", "time", "duration", "activity", "responsible", "sort_order", "status", "details"] as const

function pickFields(item: Record<string, unknown>) {
  const out: Record<string, unknown> = {}
  for (const field of EDITABLE_FIELDS) {
    if (field in item) out[field] = field === "sort_order" ? Number(item[field]) || 0 : String(item[field] ?? "")
  }
  return out
}

function fail(context: string, message: string, status = 500) {
  console.error(`[program_items] ${context}:`, message)
  const userMessage = missingColumnsMessage(message)
  return NextResponse.json({ error: userMessage ?? message, ...(userMessage && { userMessage }) }, { status })
}

/**
 * Aplica só as mudanças enviadas (diff), em vez de apagar e recriar todas as linhas.
 * Assim, duas pessoas editando linhas diferentes ao mesmo tempo não se sobrescrevem.
 *
 * Body: { program_id, updates?: [{ id, ...campos }], inserts?: [item], deletes?: [id] }
 * Responde 409 se alguma linha não existe mais (alguém alterou a estrutura antes).
 */
export async function PATCH(request: Request) {
  try {
    const supabase = await createClient()
    const body = await request.json()
    const programId: string | undefined = body.program_id
    if (!programId) return fail("PATCH", "program_id is required", 400)

    const updates: Record<string, unknown>[] = Array.isArray(body.updates) ? body.updates : []
    const inserts: Record<string, unknown>[] = Array.isArray(body.inserts) ? body.inserts : []
    const deletes: string[] = Array.isArray(body.deletes) ? body.deletes.filter((id: unknown) => typeof id === "string") : []

    // 1) Inserções primeiro: se falharem, nada foi apagado.
    if (inserts.length > 0) {
      const rows = inserts.map((item) => ({
        section: "Culto Divino",
        time: "",
        duration: "",
        activity: "",
        responsible: "",
        sort_order: 0,
        ...pickFields(item),
        program_id: programId,
      }))
      const { error } = await supabase.from("program_items").insert(rows)
      if (error) return fail("insert", error.message)
    }

    // 2) Atualizações campo a campo.
    let conflict = false
    if (updates.length > 0) {
      const results = await Promise.all(
        updates.map((u) => {
          const fields = pickFields(u)
          if (typeof u.id !== "string" || Object.keys(fields).length === 0) return Promise.resolve(null)
          return supabase.from("program_items").update(fields).eq("id", u.id).eq("program_id", programId).select("id")
        }),
      )
      for (const res of results) {
        if (!res) continue
        if (res.error) return fail("update", res.error.message)
        if (!res.data || res.data.length === 0) conflict = true
      }
    }

    // 3) Remoções por último.
    if (deletes.length > 0) {
      const { error } = await supabase.from("program_items").delete().eq("program_id", programId).in("id", deletes)
      if (error) return fail("delete", error.message)
    }

    if (conflict) {
      return NextResponse.json({ error: "conflict" }, { status: 409 })
    }
    return NextResponse.json({ success: true })
  } catch (err) {
    return fail("PATCH", String(err))
  }
}
