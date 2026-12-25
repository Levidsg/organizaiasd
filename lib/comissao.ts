/**
 * Regras e textos dos lembretes de comissão. Usado pelo servidor (push diário)
 * e pelo navegador (alertas dentro do site), para os dois dizerem a mesma coisa.
 */

export interface ComissaoEvent {
  id: string
  activity: string
  event_date: string
  event_time: string | null
  // Ausente enquanto scripts/004_event_location.sql não for rodado no banco.
  event_location?: string | null
}

/** Quantos dias antes da comissão cada lembrete sai. */
export const REMINDER_DAYS = [7, 1] as const

export function addDays(iso: string, days: number) {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** "sexta-feira, 08/01/2027" */
export function formatLongDate(iso: string) {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  })
}

/** Endereço que abre a agenda já com os detalhes do evento. */
export function eventUrl(id: string) {
  return `/?evento=${encodeURIComponent(id)}`
}

/** Texto do lembrete para quem lê em `today`, ou null se hoje não é dia de lembrar. */
export function comissaoReminder(event: ComissaoEvent, today: string) {
  const days = REMINDER_DAYS.find((n) => addDays(today, n) === event.event_date)
  if (!days) return null

  const time = event.event_time ? event.event_time.slice(0, 5) : null
  const place = event.event_location?.trim() || null
  // "Comissão" é o nome padrão; só repete o nome quando ele diz algo a mais.
  const name = event.activity.trim()
  const lead = name && name.toLowerCase() !== "comissão" ? `${name}\n` : ""

  if (days === 1) {
    return {
      days,
      title: "⚠️ Comissão amanhã",
      body: `${lead}Lembrando que amanhã tem comissão${time ? `, às ${time}` : " (horário a definir)"}.\n📍 ${place || "Local a definir"}`,
    }
  }
  return {
    days,
    title: "📅 Comissão semana que vem",
    body: `${lead}Semana que vem, ${formatLongDate(event.event_date)}, vai ter comissão.\n🕐 ${time || "Horário a definir"}\n📍 ${place || "Local a definir"}`,
  }
}
