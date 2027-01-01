"use client"

import { formatDurationInput, type ProgramItem } from "@/lib/program-utils"

/**
 * Gera o PNG do programa desenhando direto num <canvas>, a partir dos dados.
 * O resultado é o mesmo no celular e no computador: largura fixa, colunas
 * compactas e texto quebrando em linhas — sem ícones de edição nem botões.
 */

export interface ExportSection {
  label: string // título da coluna "Atividade"
  /** Cor da faixa com o nome da seção ou do bloco. */
  accent: string
  items: ProgramItem[]
  /** Faixa com o nome da seção ou do bloco. */
  band?: string
  /** Continuação da mesma tabela: não repete os títulos das colunas. */
  hideColumns?: boolean
}

export interface ExportOptions {
  title: string
  subtitle: string[] // ex.: [data, dirigente]
  headerColor: string
  sections: ExportSection[]
  /** Coluna "Detalhes" (programas especiais); só sai na imagem se algum estiver preenchido. */
  showDetails?: boolean
}

const WIDTH = 1000
const PAD_X = 22
const SCALE = 2
const FONT_SIZE = 25
const LINE_HEIGHT = 32
const ROW_PAD_Y = 13
const COL_TIME = 104
const COL_DURATION = 104
const COL_RESPONSIBLE = 290
// Com a coluna Detalhes, Responsável fica mais estreita.
const COL_RESPONSIBLE_NARROW = 200
const COL_DETAILS = 285
const TEXT_COLOR = "#20242c"
const MUTED_COLOR = "#646973"
const LINE_COLOR = "#e5e3e0"
const STRIPE_COLOR = "#f4f4f2"

function fontFamily() {
  const family = typeof document !== "undefined" ? getComputedStyle(document.body).fontFamily : ""
  return family || "Inter, Arial, sans-serif"
}

/** Letra dos títulos (a mesma da tela, definida em app/layout.tsx). */
function titleFamily() {
  const family = typeof document !== "undefined" ? getComputedStyle(document.documentElement).getPropertyValue("--font-serif").trim() : ""
  return family ? `${family}, Georgia, serif` : "Georgia, serif"
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return [""]
  const lines: string[] = []
  let line = ""

  const pushLongWord = (word: string) => {
    // Palavra maior que a coluna: quebra por caracteres.
    let chunk = ""
    for (const ch of word) {
      if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
        lines.push(chunk)
        chunk = ch
      } else chunk += ch
    }
    return chunk
  }

  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate
      continue
    }
    if (line) lines.push(line)
    line = ctx.measureText(word).width > maxWidth ? pushLongWord(word) : word
  }
  if (line) lines.push(line)
  return lines
}

interface Layout {
  x: number
  w: number
  align: CanvasTextAlign
}

function columns(withDetails: boolean): { time: Layout; duration: Layout; activity: Layout; responsible: Layout; details: Layout } {
  const inner = WIDTH - PAD_X * 2
  const responsibleW = withDetails ? COL_RESPONSIBLE_NARROW : COL_RESPONSIBLE
  const detailsW = withDetails ? COL_DETAILS : 0
  const activityW = inner - COL_TIME - COL_DURATION - responsibleW - detailsW
  let x = PAD_X
  const time = { x, w: COL_TIME, align: "left" as const }
  x += COL_TIME
  const duration = { x, w: COL_DURATION, align: "left" as const }
  x += COL_DURATION
  const activity = { x, w: activityW, align: "left" as const }
  x += activityW
  const responsible = { x, w: responsibleW, align: "left" as const }
  x += responsibleW
  const details = { x, w: detailsW, align: "left" as const }
  return { time, duration, activity, responsible, details }
}

const CELL_PAD = 10

export async function renderProgramImage(opts: ExportOptions): Promise<Blob> {
  const family = fontFamily()
  const serif = titleFamily()
  // O canvas não espera a letra carregar: pede antes de medir e desenhar.
  await Promise.all([`600 38px ${serif}`, `400 25px ${family}`, `500 25px ${family}`].map((font) => document.fonts.load(font))).catch(() => {})
  await document.fonts.ready

  const measureCanvas = document.createElement("canvas")
  const m = measureCanvas.getContext("2d")!
  const withDetails = !!opts.showDetails && opts.sections.some((s) => s.items.some((i) => i.details?.trim()))
  const cols = columns(withDetails)

  const fontTitle = `600 38px ${serif}`
  const fontSubtitle = `400 25px ${family}`
  const fontColHeader = `500 20px ${family}`
  const fontBand = `600 26px ${serif}`
  const fontCell = `400 ${FONT_SIZE}px ${family}`
  const fontCellStrong = `500 ${FONT_SIZE}px ${family}`

  // ── Medição ──
  m.font = fontTitle
  const titleLines = wrapText(m, opts.title, WIDTH - PAD_X * 4)
  m.font = fontSubtitle
  const subtitleText = opts.subtitle.filter(Boolean).join("  ·  ")
  const subtitleLines = subtitleText ? wrapText(m, subtitleText, WIDTH - PAD_X * 4) : []
  const headerHeight = 28 + titleLines.length * 42 + (subtitleLines.length ? 6 + subtitleLines.length * 34 : 0) + 24

  const COL_HEADER_H = 46
  const BAND_H = 50
  const isEmpty = (section: ExportSection) => section.items.length === 0 && section.band === undefined
  m.font = fontCell
  const measured = opts.sections.map((section) => ({
    section,
    rows: section.items.map((item) => {
      const activity = wrapText(m, item.activity || "", cols.activity.w - CELL_PAD * 2)
      const responsible = wrapText(m, item.responsible || "", cols.responsible.w - CELL_PAD * 2)
      const details = withDetails
        ? (item.details || "").trim().split("\n").flatMap((line) => wrapText(m, line, cols.details.w - CELL_PAD * 2))
        : []
      const lines = Math.max(activity.length, responsible.length, details.length, 1)
      return { item, activity, responsible, details, height: lines * LINE_HEIGHT + ROW_PAD_Y * 2 }
    }),
  }))

  const bodyHeight = measured.reduce(
    (sum, s) =>
      sum +
      (isEmpty(s.section)
        ? 0
        : (s.section.hideColumns ? 0 : COL_HEADER_H) + (s.section.band !== undefined ? BAND_H : 0) + s.rows.reduce((a, r) => a + r.height, 0)),
    0,
  )
  const height = headerHeight + bodyHeight

  // ── Desenho ──
  const canvas = document.createElement("canvas")
  canvas.width = WIDTH * SCALE
  canvas.height = height * SCALE
  const ctx = canvas.getContext("2d")!
  ctx.scale(SCALE, SCALE)
  ctx.textBaseline = "middle"

  ctx.fillStyle = "#ffffff"
  ctx.fillRect(0, 0, WIDTH, height)

  // Cabeçalho
  ctx.fillStyle = opts.headerColor
  ctx.fillRect(0, 0, WIDTH, headerHeight)
  ctx.fillStyle = "#ffffff"
  ctx.textAlign = "center"
  let y = 28
  ctx.font = fontTitle
  for (const line of titleLines) {
    ctx.fillText(line, WIDTH / 2, y + 21)
    y += 42
  }
  if (subtitleLines.length) {
    y += 6
    ctx.font = fontSubtitle
    ctx.fillStyle = "rgba(255,255,255,0.92)"
    for (const line of subtitleLines) {
      ctx.fillText(line, WIDTH / 2, y + 17)
      y += 34
    }
  }
  y = headerHeight

  const drawText = (text: string, col: Layout, lineY: number) => {
    ctx.textAlign = col.align
    const x = col.align === "center" ? col.x + col.w / 2 : col.x + CELL_PAD
    ctx.fillText(text, x, lineY)
  }

  for (const { section, rows } of measured) {
    if (isEmpty(section)) continue

    if (!section.hideColumns) {
      // Cabeçalho das colunas
      ctx.fillStyle = LINE_COLOR
      ctx.fillRect(0, y + COL_HEADER_H - 1, WIDTH, 1)
      ctx.fillStyle = MUTED_COLOR
      ctx.font = fontColHeader
      const headerY = y + COL_HEADER_H / 2
      drawText("Horário", cols.time, headerY)
      drawText("Tempo", cols.duration, headerY)
      drawText(section.label, cols.activity, headerY)
      drawText("Responsável", cols.responsible, headerY)
      if (withDetails) drawText("Detalhes", cols.details, headerY)
      y += COL_HEADER_H
    }

    if (section.band !== undefined) {
      ctx.globalAlpha = 0.09
      ctx.fillStyle = section.accent
      ctx.fillRect(0, y, WIDTH, BAND_H)
      ctx.globalAlpha = 1
      ctx.font = fontBand
      ctx.textAlign = "left"
      ctx.fillText(section.band, PAD_X + CELL_PAD, y + BAND_H / 2 + 1, WIDTH - (PAD_X + CELL_PAD) * 2)
      y += BAND_H
    }

    rows.forEach((row, index) => {
      if (index % 2 === 1) {
        ctx.fillStyle = STRIPE_COLOR
        ctx.fillRect(0, y, WIDTH, row.height)
      }
      ctx.fillStyle = LINE_COLOR
      ctx.fillRect(0, y + row.height - 1, WIDTH, 1)

      ctx.fillStyle = TEXT_COLOR
      const centerY = y + row.height / 2

      ctx.font = fontCellStrong
      drawText(row.item.time || "", cols.time, centerY)
      ctx.font = fontCell
      ctx.fillStyle = MUTED_COLOR
      drawText(formatDurationInput(row.item.duration || ""), cols.duration, centerY)
      ctx.fillStyle = TEXT_COLOR
      ctx.font = fontCellStrong

      const activityTop = centerY - ((row.activity.length - 1) * LINE_HEIGHT) / 2
      row.activity.forEach((line, i) => drawText(line, cols.activity, activityTop + i * LINE_HEIGHT))

      const respTop = centerY - ((row.responsible.length - 1) * LINE_HEIGHT) / 2
      ctx.font = fontCell
      row.responsible.forEach((line, i) => drawText(line, cols.responsible, respTop + i * LINE_HEIGHT))

      const detailsTop = centerY - ((row.details.length - 1) * LINE_HEIGHT) / 2
      ctx.font = fontCell
      row.details.forEach((line, i) => drawText(line, cols.details, detailsTop + i * LINE_HEIGHT))

      y += row.height
    })
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("toBlob failed"))), "image/png")
  })
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.download = filename
  link.href = url
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** O aparelho consegue compartilhar arquivos de imagem (menu nativo com WhatsApp)? */
export function canShareImages() {
  if (typeof navigator === "undefined" || !navigator.canShare) return false
  try {
    const probe = new File([new Blob([""], { type: "image/png" })], "teste.png", { type: "image/png" })
    return navigator.canShare({ files: [probe] })
  } catch {
    return false
  }
}

/**
 * Abre o menu de compartilhar do celular com a imagem anexada (o WhatsApp aparece nele).
 * Precisa ser chamado direto no toque, com a imagem já pronta (o Safari bloqueia se demorar).
 * Envia só o arquivo: no iPhone, mandar texto junto faz o WhatsApp descartar a imagem.
 * Só funciona em HTTPS (no http://IP-da-rede o navegador não oferece o compartilhamento).
 */
export async function shareImage(blob: Blob, filename: string) {
  const file = new File([blob], filename, { type: "image/png" })
  if (!navigator.canShare?.({ files: [file] })) return "unsupported" as const
  try {
    await navigator.share({ files: [file] })
    return "shared" as const
  } catch (err) {
    return (err as Error)?.name === "AbortError" ? ("cancelled" as const) : ("error" as const)
  }
}

export function exportFileName(type: string, date?: string) {
  return `programa-${type}${date ? `-${date}` : ""}.png`
}
