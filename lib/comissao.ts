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

/** Comissão até este número de dias à frente avisa na hora quando é criada ou muda. */
const NOTICE_DAYS = 7

/** Dias até a comissão (0 = hoje), ou null se não é comissão, já passou ou está longe. */
function daysUntil(event: SavedEvent, now: Now) {
  if (!event.is_comissao) return null
  for (let days = 0; days <= NOTICE_DAYS; days++) {
    if (addDays(now.date, days) !== event.event_date) continue
    return days === 0 && event.event_time && event.event_time.slice(0, 5) < now.time ? null : days
  }
  return null
}

/** Antes das 7h, o lembrete deste mesmo dia ainda vai sair (com os dados já atualizados). */
function reminderStillComing(days: number, now: Now) {
  return (REMINDER_DAYS as readonly number[]).includes(days) && Number(now.time.slice(0, 2)) < REMINDER_HOUR
}

/** "hoje" / "amanhã" / "daqui a 3 dias" */
function whenLabel(days: number) {
  return days === 0 ? "hoje" : days === 1 ? "amanhã" : `daqui a ${days} dias`
}

/** "de hoje" / "de amanhã" / "de 30/12" */
function dayLabel(days: number, iso: string) {
  return days <= 1 ? `de ${whenLabel(days)}` : `de ${iso.slice(8, 10)}/${iso.slice(5, 7)}`
}

/**
 * Aviso imediato para comissão dos próximos 7 dias, criada ou alterada. Mais longe que
 * isso devolve null (os lembretes diários cuidam).
 * `previous` é o evento antes da edição: só avisa se mudou algo que importa.
 */
export function soonNotice(event: SavedEvent, now: Now, previous?: SavedEvent | null) {
  const days = daysUntil(event, now)
  if (days === null || reminderStillComing(days, now)) return null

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
  const when = whenLabel(days)
  const intro = when[0].toUpperCase() + when.slice(1) + (days > 1 ? `, ${formatLongDate(event.event_date)},` : "")
  return {
    title: wasComissao ? `⚠️ Mudança na comissão ${dayLabel(days, event.event_date)}` : `⚠️ Comissão ${when}`,
    body: `${lead}${intro} tem comissão${time ? `, às ${time}` : " (horário a definir)"}.\n📍 ${place || "Local a definir"}`,
  }
}

/**
 * Aviso de que uma comissão dos próximos 7 dias não vai mais acontecer nesse dia: foi
 * apagada (`next` null), deixou de ser comissão ou mudou de data. Fora isso, null.
 */
export function calledOffNotice(previous: SavedEvent, next: SavedEvent | null, now: Now) {
  const days = daysUntil(previous, now)
  // Daqui a 7 dias e antes das 7h: ninguém foi avisado ainda.
  if (days === null || (days === NOTICE_DAYS && reminderStillComing(days, now))) return null

  const name = previous.activity.trim()
  const lead = name && name.toLowerCase() !== "comissão" ? `${name}\n` : ""
  const label = dayLabel(days, previous.event_date)
  const was = `A comissão que seria ${days <= 1 ? whenLabel(days) : `${formatLongDate(previous.event_date)},`}`
  if (!next?.is_comissao) {
    return { title: `❌ Comissão ${label} cancelada`, body: `${lead}${was} foi cancelada.` }
  }
  // Mesmo dia = não mudou de data; data passada = correção de registro.
  if (next.event_date === previous.event_date || next.event_date < now.date) return null

  const time = next.event_time ? next.event_time.slice(0, 5) : null
  return {
    title: `📅 Comissão ${label} remarcada`,
    body: `${lead}${was} mudou para ${formatLongDate(next.event_date)}.\n🕐 ${time || "Horário a definir"}\n📍 ${next.event_location?.trim() || "Local a definir"}`,
  }
}
