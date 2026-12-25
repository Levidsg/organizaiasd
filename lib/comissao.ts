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

/** Hora (de Brasília) do envio diário. Igual ao "schedule" do vercel.json. */
const REMINDER_HOUR = 7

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

export type SavedEvent = ComissaoEvent & { is_comissao: boolean }

/** Data (AAAA-MM-DD) e hora (HH:MM) de Brasília. */
export interface Now {
  date: string
  time: string
}

/**
 * "hoje" / "amanhã" se a comissão está em cima da hora, ou null. Amanhã só conta depois
 * das 7h, quando o lembrete da véspera já saiu; hoje só conta enquanto não passou da hora.
 */
function closeDay(event: SavedEvent, now: Now) {
  if (!event.is_comissao) return null
  if (event.event_date === now.date) return event.event_time && event.event_time.slice(0, 5) < now.time ? null : "hoje"
  if (event.event_date === addDays(now.date, 1)) return Number(now.time.slice(0, 2)) < REMINDER_HOUR ? null : "amanhã"
  return null
}

/**
 * Aviso imediato para comissão de última hora: hoje, ou amanhã quando o lembrete
 * das 7h da véspera já passou. Nos outros casos devolve null (o lembrete diário cuida).
 * `previous` é o evento antes da edição: só avisa se mudou algo que importa.
 */
export function lastMinuteNotice(event: SavedEvent, now: Now, previous?: SavedEvent | null) {
  const day = closeDay(event, now)
  if (!day) return null

  const time = event.event_time ? event.event_time.slice(0, 5) : null
  const place = event.event_location?.trim() || null
  const wasComissao = Boolean(previous?.is_comissao)
  if (previous && wasComissao) {
    const same =
      previous.event_date === event.event_date &&
      (previous.event_time?.slice(0, 5) || null) === time &&
      (previous.event_location?.trim() || null) === place
    if (same) return null
  }

  const name = event.activity.trim()
  const lead = name && name.toLowerCase() !== "comissão" ? `${name}\n` : ""
  return {
    title: wasComissao ? `⚠️ Mudança na comissão de ${day}` : `⚠️ Comissão ${day}`,
    body: `${lead}${day === "hoje" ? "Hoje" : "Amanhã"} tem comissão${time ? `, às ${time}` : " (horário a definir)"}.\n📍 ${place || "Local a definir"}`,
  }
}

/**
 * Aviso de que uma comissão de hoje/amanhã não vai mais acontecer nesse dia: foi
 * apagada (`next` null), deixou de ser comissão ou foi adiada. Fora isso, null.
 */
export function calledOffNotice(previous: SavedEvent, next: SavedEvent | null, now: Now) {
  const day = closeDay(previous, now)
  if (!day) return null

  const name = previous.activity.trim()
  const lead = name && name.toLowerCase() !== "comissão" ? `${name}\n` : ""
  if (!next?.is_comissao) {
    return { title: `❌ Comissão de ${day} cancelada`, body: `${lead}A comissão que seria ${day} foi cancelada.` }
  }
  // Mesmo dia = não foi adiada; data passada = correção de registro.
  if (next.event_date === previous.event_date || next.event_date < now.date) return null

  const time = next.event_time ? next.event_time.slice(0, 5) : null
  return {
    title: `📅 Comissão de ${day} remarcada`,
    body: `${lead}A comissão que seria ${day} mudou para ${formatLongDate(next.event_date)}.\n🕐 ${time || "Horário a definir"}\n📍 ${next.event_location?.trim() || "Local a definir"}`,
  }
}
