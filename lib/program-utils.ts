/** Andamento de uma parte (só nos programas especiais). */
export type ItemStatus = "aguardando" | "em_andamento" | "finalizado"

export interface ProgramItem {
  id?: string
  section: string
  time: string
  duration: string
  activity: string
  responsible: string
  sort_order: number
  status?: ItemStatus
  details?: string
}

export interface Program {
  id: string
  title: string
  program_date: string
  leader: string
  program_type: string
  program_items: ProgramItem[]
}

export interface ProgramListItem {
  id: string
  title: string
  program_date: string
  leader: string
  program_type: string
}

export type ItemField = "time" | "duration" | "activity" | "responsible" | "details"

export const ESCOLA_SABATINA = "Escola Sabatina"

/**
 * Nos programas especiais, um bloco é uma linha-título no meio da lista (`activity` = nome).
 * As linhas abaixo pertencem a ele até o próximo bloco.
 */
export const BLOCK_SECTION = "Bloco"

export const isBlock = (item?: ProgramItem) => item?.section === BLOCK_SECTION

export function newBlock(): ProgramItem {
  return { section: BLOCK_SECTION, time: "", duration: "", activity: "", responsible: "", sort_order: 0 }
}

/** Índices de cada bloco (título + linhas). As linhas antes do primeiro título formam o primeiro grupo. */
export function blockGroups(items: ProgramItem[]): number[][] {
  const groups: number[][] = []
  items.forEach((item, i) => {
    if (isBlock(item) || groups.length === 0) groups.push([i])
    else groups[groups.length - 1].push(i)
  })
  return groups
}

/** Máscara de horário enquanto digita: "910" → "9:10", "0910" → "09:10". */
export function formatTimeInput(raw: string): string {
  if (!raw) return ""

  if (raw.includes(":")) {
    const [h, ...rest] = raw.split(":")
    const cleanH = h.replace(/\D/g, "").slice(0, 2)
    const digitsM = rest.join("").replace(/\D/g, "")
    // Digitando "1031" direto, os 3 primeiros viraram "1:03"; o 4º reagrupa em "10:31".
    if (cleanH.length === 1 && digitsM.length === 3) {
      const hour = cleanH + digitsM[0]
      if (Number(hour) <= 23) return `${hour}:${digitsM.slice(1)}`
    }
    return `${cleanH}:${digitsM.slice(0, 2)}`
  }

  const digits = raw.replace(/\D/g, "").slice(0, 4)
  if (digits.length <= 2) return digits
  if (digits.length === 3) return `${digits.slice(0, 1)}:${digits.slice(1)}`
  return `${digits.slice(0, 2)}:${digits.slice(2)}`
}

/** Normaliza um horário final (ao salvar): "9" → "09:00", "9:5" → "09:05". */
export function normalizeTime(raw: string): string {
  const masked = formatTimeInput(raw.trim())
  if (!masked) return ""
  const [hRaw, mRaw = ""] = masked.split(":")
  const h = parseInt(hRaw, 10)
  const m = mRaw === "" ? 0 : parseInt(mRaw, 10)
  if (isNaN(h) || isNaN(m) || h > 23 || m > 59) return masked
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`
}

/** Só os números do tempo ("15 min" → "15"), no máximo 3 dígitos. É o que aparece ao editar. */
export function durationDigits(raw: string): string {
  return (raw || "").replace(/\D/g, "").slice(0, 3)
}

export function formatDurationInput(raw: string): string {
  const digits = durationDigits(raw)
  return digits ? `${digits} min` : ""
}

function parseTime(time: string): number | null {
  const match = time.trim().match(/^(\d{1,2})[h:](\d{2})$/)
  if (!match) return null
  return parseInt(match[1], 10) * 60 + parseInt(match[2], 10)
}

function parseDuration(duration: string): number | null {
  const mins = parseInt(duration.replace(/\D/g, ""), 10)
  return isNaN(mins) ? null : mins
}

function toTime(minutes: number): string {
  const total = ((minutes % 1440) + 1440) % 1440
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`
}

/** Horário de início + duração → horário seguinte ("09:00" + "10 min" → "09:10"). */
export function calcNextTime(time: string, duration: string): string {
  const start = parseTime(time || "")
  const dur = parseDuration(duration || "")
  if (start === null || dur === null) return ""
  return toTime(start + dur)
}

/** Horário em que termina a última linha até `index` (pulando títulos de bloco). */
export function endTimeAt(items: ProgramItem[], index: number): string {
  for (let i = index; i >= 0; i--) if (!isBlock(items[i])) return calcNextTime(items[i].time, items[i].duration)
  return ""
}

/** Linhas da mesma "seção de horário" encadeiam horários entre si (Escola Sabatina tem horário próprio). */
function timeGroup(item: ProgramItem) {
  // O título de um bloco interrompe a cascata: cada bloco tem o seu horário.
  if (isBlock(item)) return "bloco"
  return item.section === ESCOLA_SABATINA ? "escola" : "main"
}

/**
 * Recalcula em cascata os horários a partir da linha `fromIndex`:
 * horário da próxima linha = horário desta + duração desta.
 * Para quando falta horário/duração, quando muda de seção ou quando
 * o horário já está correto (o resto da lista não depende desta mudança).
 */
export function cascadeTimes(items: ProgramItem[], fromIndex: number): ProgramItem[] {
  if (fromIndex < 0) return items
  const result = [...items]
  for (let i = fromIndex; i < result.length - 1; i++) {
    const current = result[i]
    const next = result[i + 1]
    if (timeGroup(current) !== timeGroup(next)) break
    const nextTime = calcNextTime(current.time, current.duration)
    if (!nextTime || nextTime === next.time) break
    result[i + 1] = { ...next, time: nextTime }
  }
  return result
}

/**
 * Move uma linha dentro de um grupo (a seção na tela). `positions` são os índices
 * das linhas do grupo em `items`; `from`/`to` são posições dentro do grupo.
 * O primeiro horário do trecho mexido fica no lugar, a duração acompanha a atividade
 * e os horários seguintes do trecho são recalculados. Fora do trecho nada muda.
 */
export function reorderItems(items: ProgramItem[], positions: number[], from: number, to: number): ProgramItem[] {
  if (from === to || positions[from] === undefined || positions[to] === undefined) return items
  const group = positions.map((i) => items[i])
  if (group.slice(Math.min(from, to), Math.max(from, to) + 1).some(isBlock)) return moveAcrossBlocks(items, positions[from], positions[to])
  const [moved] = group.splice(from, 1)
  group.splice(to, 0, moved)

  const result = [...items]
  const lo = Math.min(from, to)
  const hi = Math.max(from, to)
  for (let i = lo; i <= hi; i++) {
    const slotTime = items[positions[i]].time
    const previous = i > lo ? result[positions[i - 1]] : null
    const time = (previous && calcNextTime(previous.time, previous.duration)) || slotTime
    result[positions[i]] = { ...group[i], time }
  }
  return result
}

/** Leva uma linha para outro bloco: os dois blocos mantêm o horário de início e se reajustam por dentro. */
function moveAcrossBlocks(items: ProgramItem[], from: number, to: number): ProgramItem[] {
  const moved = items[from]
  let rest = items.filter((_, i) => i !== from)

  const wasFirst = from === 0 || isBlock(items[from - 1])
  if (!wasFirst) rest = cascadeTimes(rest, from - 1)
  else if (rest[from] && !isBlock(rest[from])) {
    if (moved.time) rest[from] = { ...rest[from], time: moved.time }
    rest = cascadeTimes(rest, from)
  }

  const isFirst = to === 0 || isBlock(rest[to - 1])
  const next = rest[to] && !isBlock(rest[to]) ? rest[to] : null
  const time = (isFirst && next ? next.time : endTimeAt(rest, to - 1)) || moved.time
  return cascadeTimes([...rest.slice(0, to), { ...moved, time }, ...rest.slice(to)], to)
}

/**
 * Move um bloco inteiro. `from`/`to` são posições em `blockGroups`. O primeiro horário do
 * trecho fica no lugar, cada bloco mantém os horários de dentro e os intervalos entre blocos.
 */
export function reorderBlocks(items: ProgramItem[], from: number, to: number): ProgramItem[] {
  const before = blockGroups(items).map((group) => group.map((i) => items[i]))
  if (from === to || !before[from] || !before[to]) return items
  const lines = (group: ProgramItem[]) => group.filter((item) => !isBlock(item))
  const start = (group: ProgramItem[]) => parseTime(lines(group)[0]?.time || "")
  const end = (group: ProgramItem[]) => parseTime(endTimeAt(group, group.length - 1))

  const lo = Math.min(from, to)
  const hi = Math.max(from, to)
  const starts = before.map(start)
  const gaps = before.map((group, i) => {
    const [e, s] = [end(group), starts[i + 1] ?? null]
    return e !== null && s !== null && s > e ? s - e : 0
  })

  const after = [...before]
  const [moved] = after.splice(from, 1)
  after.splice(to, 0, moved)

  for (let i = lo; i <= hi; i++) {
    // Última linha ainda sem duração: o bloco seguinte começa no horário dela.
    const previousEnd = i > lo ? (end(after[i - 1]) ?? parseTime(lines(after[i - 1]).at(-1)?.time || "")) : null
    const target = previousEnd !== null ? previousEnd + gaps[i - 1] : starts[i]
    const current = start(after[i])
    if (target === null || current === null) continue
    after[i] = after[i].map((item) => {
      const time = parseTime(item.time)
      return time === null ? item : { ...item, time: toTime(time + target - current) }
    })
  }
  // As linhas soltas do começo saíram do topo: ganham um título, senão cairiam no bloco de cima.
  return after.flatMap((group, i) => (i > 0 && !isBlock(group[0]) ? [newBlock(), ...group] : group))
}

/**
 * Muda o andamento de uma parte. Ao iniciar uma, a que estava em andamento é
 * finalizada sozinha, junto com as anteriores que tenham ficado sem iniciar.
 * Reabrir uma já finalizada é voltar atrás: a que estava em andamento depois
 * dela volta a aguardar.
 */
export function applyStatus(items: ProgramItem[], index: number, status: ItemStatus): ProgramItem[] {
  const goingBack = items[index]?.status === "finalizado"
  return items.map((item, i) => {
    if (i === index) return { ...item, status }
    if (status !== "em_andamento" || isBlock(item)) return item
    if (i < index) return item.status === "finalizado" ? item : { ...item, status: "finalizado" }
    if (item.status === "em_andamento") return { ...item, status: goingBack ? "aguardando" : "finalizado" }
    return item
  })
}

export function withSortOrder(items: ProgramItem[]): ProgramItem[] {
  return items.map((item, i) => (item.sort_order === i ? item : { ...item, sort_order: i }))
}

export interface ItemsDiff {
  updates: (Partial<ProgramItem> & { id: string })[]
  inserts: ProgramItem[]
  deletes: string[]
}

const DIFF_FIELDS = ["section", "time", "duration", "activity", "responsible", "sort_order", "status", "details"] as const

/** Diferença mínima entre duas versões da lista: só envia o que mudou (evita sobrescrever edições de outras pessoas). */
export function diffItems(before: ProgramItem[], after: ProgramItem[]): ItemsDiff {
  const beforeById = new Map(before.filter((i) => i.id).map((i) => [i.id!, i]))
  const afterIds = new Set(after.filter((i) => i.id).map((i) => i.id!))

  const updates: ItemsDiff["updates"] = []
  const inserts: ProgramItem[] = []

  for (const item of after) {
    if (!item.id) {
      inserts.push(item)
      continue
    }
    const old = beforeById.get(item.id)
    if (!old) continue
    const changed: Partial<ProgramItem> & { id: string } = { id: item.id }
    let hasChange = false
    for (const field of DIFF_FIELDS) {
      if ((old[field] ?? "") !== (item[field] ?? "")) {
        ;(changed as Record<string, unknown>)[field] = item[field]
        hasChange = true
      }
    }
    if (hasChange) updates.push(changed)
  }

  const deletes = [...beforeById.keys()].filter((id) => !afterIds.has(id))
  return { updates, inserts, deletes }
}

export function formatDate(dateStr: string) {
  if (!dateStr) return ""
  const d = new Date(`${dateStr}T12:00:00`)
  if (isNaN(d.getTime())) return dateStr
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" })
}

/** Aviso claro quando o banco ainda não tem as colunas dos programas especiais. */
export function missingColumnsMessage(dbError: string): string | null {
  return /column/i.test(dbError) && /\b(status|details)\b/.test(dbError)
    ? "Status e Detalhes ainda não existem no banco. Rode scripts/005_special_program_status_details.sql no Supabase."
    : null
}
