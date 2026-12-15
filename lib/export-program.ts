"use client"

import { formatDurationInput, type ProgramItem } from "@/lib/program-utils"

/**
 * Gera o PNG do programa desenhando direto num <canvas>, a partir dos dados.
 * O resultado é o mesmo no celular e no computador: largura fixa, colunas
 * compactas e texto quebrando em linhas — sem ícones de edição nem botões.
 */

export interface ExportSection {
  label: string // título da coluna "Atividade" (ex.: "Escola Sabatina")
  columnColor: string
  rowColors: [string, string]
  borderColor: string
  items: ProgramItem[]
}

export interface ExportOptions {
  title: string
  subtitle: string[] // ex.: [data, dirigente]
  headerColor: string
  sections: ExportSection[]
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
const TEXT_COLOR = "#1f2937"

function fontFamily() {
  const family = typeof document !== "undefined" ? getComputedStyle(document.body).fontFamily : ""
  return family || "Inter, Arial, sans-serif"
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

function columns(): { time: Layout; duration: Layout; activity: Layout; responsible: Layout } {
  const inner = WIDTH - PAD_X * 2
  const activityW = inner - COL_TIME - COL_DURATION - COL_RESPONSIBLE
  let x = PAD_X
  const time = { x, w: COL_TIME, align: "left" as const }
  x += COL_TIME
  const duration = { x, w: COL_DURATION, align: "left" as const }
  x += COL_DURATION
  const activity = { x, w: activityW, align: "left" as const }
  x += activityW
  const responsible = { x, w: COL_RESPONSIBLE, align: "center" as const }
  return { time, duration, activity, responsible }
}

const CELL_PAD = 10

export async function renderProgramImage(opts: ExportOptions): Promise<Blob> {
  if (typeof document !== "undefined" && document.fonts?.ready) await document.fonts.ready

  const family = fontFamily()
  const measureCanvas = document.createElement("canvas")
  const m = measureCanvas.getContext("2d")!
  const cols = columns()

  const fontTitle = `700 34px ${family}`
  const fontSubtitle = `600 25px ${family}`
  const fontColHeader = `700 19px ${family}`
  const fontCell = `400 ${FONT_SIZE}px ${family}`
  const fontCellStrong = `600 ${FONT_SIZE}px ${family}`

  // ── Medição ──
  m.font = fontTitle
  const titleLines = wrapText(m, opts.title.toUpperCase(), WIDTH - PAD_X * 4)
  m.font = fontSubtitle
  const subtitleText = opts.subtitle.filter(Boolean).join("  •  ")
  const subtitleLines = subtitleText ? wrapText(m, subtitleText, WIDTH - PAD_X * 4) : []
  const headerHeight = 28 + titleLines.length * 42 + (subtitleLines.length ? 6 + subtitleLines.length * 34 : 0) + 24

  const COL_HEADER_H = 46
  m.font = fontCell
  const measured = opts.sections.map((section) => ({
    section,
    rows: section.items.map((item) => {
      const activity = wrapText(m, item.activity || "", cols.activity.w - CELL_PAD * 2)
      const responsible = wrapText(m, item.responsible || "", cols.responsible.w - CELL_PAD * 2)
      const lines = Math.max(activity.length, responsible.length, 1)
      return { item, activity, responsible, height: lines * LINE_HEIGHT + ROW_PAD_Y * 2 }
    }),
  }))

  const bodyHeight = measured.reduce(
    (sum, s) => sum + (s.rows.length ? COL_HEADER_H + s.rows.reduce((a, r) => a + r.height, 0) : 0),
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
    if (!rows.length) continue

    // Cabeçalho das colunas
    ctx.fillStyle = section.columnColor
    ctx.fillRect(0, y, WIDTH, COL_HEADER_H)
    ctx.fillStyle = "#ffffff"
    ctx.font = fontColHeader
    const headerY = y + COL_HEADER_H / 2
    drawText("HORÁRIO", cols.time, headerY)
    drawText("TEMPO", cols.duration, headerY)
    drawText(section.label.toUpperCase(), cols.activity, headerY)
    drawText("RESPONSÁVEL", cols.responsible, headerY)
    y += COL_HEADER_H

    rows.forEach((row, index) => {
      ctx.fillStyle = section.rowColors[index % 2]
      ctx.fillRect(0, y, WIDTH, row.height)
      ctx.fillStyle = section.borderColor
      ctx.fillRect(0, y + row.height - 1, WIDTH, 1)

      ctx.fillStyle = TEXT_COLOR
      const centerY = y + row.height / 2

      ctx.font = fontCellStrong
      drawText(row.item.time || "", cols.time, centerY)
      ctx.font = fontCell
      drawText(formatDurationInput(row.item.duration || ""), cols.duration, centerY)

      const activityTop = centerY - ((row.activity.length - 1) * LINE_HEIGHT) / 2
      row.activity.forEach((line, i) => drawText(line, cols.activity, activityTop + i * LINE_HEIGHT))

      const respTop = centerY - ((row.responsible.length - 1) * LINE_HEIGHT) / 2
      ctx.font = fontCellStrong
      row.responsible.forEach((line, i) => drawText(line, cols.responsible, respTop + i * LINE_HEIGHT))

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
 * Precisa ser chamado direto no clique, com a imagem já pronta (o Safari bloqueia se demorar).
 * Sem suporte a arquivos: baixa a imagem e abre o WhatsApp para a pessoa anexar.
 */
export async function shareToWhatsApp(blob: Blob, filename: string, text: string) {
  const file = new File([blob], filename, { type: "image/png" })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text })
      return "shared" as const
    } catch (err) {
      if ((err as Error)?.name === "AbortError") return "cancelled" as const
    }
  }
  downloadBlob(blob, filename)
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener")
  return "fallback" as const
}

export function exportFileName(type: string, date?: string) {
  return `programa-${type}${date ? `-${date}` : ""}.png`
}
