"use client"

import React, { useCallback, useEffect, useRef, useState } from "react"
import useSWR from "swr"
import { ClipboardList, Download, Share2, MoreVertical, User, Check, Loader2, Eraser, Plus, Trash2, Pencil, GripVertical, Rows3, Play, Square, RotateCcw, FileText, Clock } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"
import { useRowDrag } from "@/hooks/use-row-drag"
import { notifyChange } from "@/lib/realtime"
import { canShareImages, downloadBlob, exportFileName, renderProgramImage, shareImage, type ExportOptions } from "@/lib/export-program"
import {
  applyStatus,
  blockGroups,
  cascadeTimes,
  diffItems,
  endTimeAt,
  isBlock,
  newBlock,
  reorderBlocks,
  ESCOLA_SABATINA,
  formatDate,
  formatDurationInput,
  formatTimeInput,
  calcNextTime,
  durationDigits,
  normalizeTime,
  reorderItems,
  withSortOrder,
  type ItemField,
  type ItemStatus,
  type Program,
  type ProgramItem,
  type ProgramListItem,
} from "@/lib/program-utils"

const fetcher = async (url: string) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Erro ${res.status}`)
  return res.json()
}

/* ══════════════════════════════════
   Configuração visual de cada aba
   ══════════════════════════════════ */

interface SectionTheme {
  columnColor: string
  rowColors: [string, string]
  borderColor: string
  accent: string
}

interface SectionConfig {
  key: string
  label: string // título da coluna de atividade
  match: (item: ProgramItem) => boolean
  defaultSection: string
  theme: SectionTheme
  mobileTitle?: string
}

interface TabConfig {
  type: "sabado" | "domingo" | "quarta" | "especial"
  headerColor: string
  /** null = usa o título do programa; string = título fixo */
  fixedTitle: string | null
  titleEditable: boolean
  showDate: boolean
  leaderPlaceholder: string
  centeredResponsible: boolean
  /** Colunas Status e Detalhes (programas especiais). */
  tracking?: boolean
  hint: string
  sections: SectionConfig[]
}

const all = () => true

const TAB_CONFIGS: Record<TabConfig["type"], TabConfig> = {
  sabado: {
    type: "sabado",
    headerColor: "#2c3e6b",
    fixedTitle: null,
    titleEditable: false,
    showDate: true,
    leaderPlaceholder: "Definir dirigentes",
    centeredResponsible: true,
    hint: "Toque nos campos para editar. Ao mudar horário ou tempo, os horários seguintes se ajustam.",
    sections: [
      {
        key: "culto",
        label: "Atividade",
        match: (i) => i.section !== ESCOLA_SABATINA,
        defaultSection: "Culto Divino",
        theme: { columnColor: "#3b5998", rowColors: ["#dce3f0", "#e8eef6"], borderColor: "#c5d0e0", accent: "#3b5998" },
      },
      {
        key: "escola",
        label: ESCOLA_SABATINA,
        match: (i) => i.section === ESCOLA_SABATINA,
        defaultSection: ESCOLA_SABATINA,
        mobileTitle: ESCOLA_SABATINA,
        theme: { columnColor: "#5a7a3a", rowColors: ["#d6e4c8", "#e4eeda"], borderColor: "#b8ccaa", accent: "#5a7a3a" },
      },
    ],
  },
  domingo: {
    type: "domingo",
    headerColor: "#5b7fa5",
    fixedTitle: "Programa Domingo",
    titleEditable: false,
    showDate: true,
    leaderPlaceholder: "Definir dirigentes",
    centeredResponsible: false,
    hint: "Todos os campos são editáveis. Limpar afeta somente responsáveis.",
    sections: [
      {
        key: "main",
        label: "Atividade",
        match: all,
        defaultSection: "Domingo",
        theme: { columnColor: "#7a9cc6", rowColors: ["#dce8f4", "#e8f0f8"], borderColor: "#b8ccdd", accent: "#5b7fa5" },
      },
    ],
  },
  quarta: {
    type: "quarta",
    headerColor: "#3a6b4f",
    fixedTitle: "Programa de Quarta-feira",
    titleEditable: false,
    showDate: false,
    leaderPlaceholder: "Definir dirigentes",
    centeredResponsible: false,
    hint: "Todos os campos são editáveis. Limpar afeta somente responsáveis.",
    sections: [
      {
        key: "main",
        label: "Atividade",
        match: all,
        defaultSection: "Quarta",
        theme: { columnColor: "#4d8a65", rowColors: ["#d4e8dc", "#e2f0e8"], borderColor: "#a8ccb8", accent: "#3a6b4f" },
      },
    ],
  },
  especial: {
    type: "especial",
    headerColor: "#6b4f8a",
    fixedTitle: null,
    titleEditable: true,
    showDate: true,
    leaderPlaceholder: "Dirigente",
    centeredResponsible: false,
    tracking: true,
    hint: "Toque no status para iniciar uma parte: a anterior é finalizada sozinha.",
    sections: [
      {
        key: "main",
        label: "Atividade",
        match: all,
        defaultSection: "Especial",
        theme: { columnColor: "#8a65a8", rowColors: ["#e8dff0", "#f0eaf6"], borderColor: "#c4b8d4", accent: "#6b4f8a" },
      },
    ],
  },
}

/** Cores dos blocos dos especiais, na ordem em que aparecem. */
const BLOCK_THEMES: SectionTheme[] = [
  TAB_CONFIGS.especial.sections[0].theme,
  { columnColor: "#5a7a3a", rowColors: ["#d6e4c8", "#e4eeda"], borderColor: "#b8ccaa", accent: "#4c6a2f" },
  { columnColor: "#3b5998", rowColors: ["#dce3f0", "#e8eef6"], borderColor: "#c5d0e0", accent: "#3b5998" },
  { columnColor: "#a8622e", rowColors: ["#f3e2d3", "#f9eee4"], borderColor: "#dec4ae", accent: "#8f5021" },
  { columnColor: "#2f7a80", rowColors: ["#d2e8ea", "#e2f1f2"], borderColor: "#acced1", accent: "#286b70" },
]

/** Cor e listra de cada linha, conforme o bloco em que ela está. */
function blockStyles(items: ProgramItem[]) {
  return blockGroups(items).flatMap((group, g) => {
    const theme = BLOCK_THEMES[g % BLOCK_THEMES.length]
    const offset = isBlock(items[group[0]]) ? 1 : 0
    return group.map((_, i) => ({ theme, group: g, striped: (i - offset) % 2 === 0 }))
  })
}

// Classes literais (o Tailwind precisa enxergar as strings completas).
// A tabela aparece a partir de `md`; com Status e Detalhes ela precisa de mais largura e
// só aparece a partir de `xl` (abaixo disso, cartões).
const LAYOUT_BASIC = {
  row: "md:p-0 md:grid md:grid-cols-[60px_88px_96px_minmax(0,1fr)_minmax(0,260px)_36px] lg:grid-cols-[64px_100px_108px_minmax(0,1fr)_minmax(0,300px)_40px]",
  wide: "hidden md:flex",
  narrow: "flex md:hidden",
}
const LAYOUT_TRACKING = {
  row: "xl:p-0 xl:grid xl:grid-cols-[60px_162px_92px_104px_minmax(0,1.2fr)_minmax(0,0.8fr)_minmax(0,1.1fr)_36px]",
  wide: "hidden xl:flex",
  narrow: "flex xl:hidden",
}
const GRID_CREATE = "lg:p-0 lg:gap-0 lg:grid lg:grid-cols-[40px_100px_100px_minmax(0,1.2fr)_minmax(0,0.8fr)_minmax(0,1.1fr)_40px]"

type TabType = "sabado" | "domingo" | "quarta" | "especiais"

const TAB_LABELS: Record<TabType, string> = {
  sabado: "Sábado",
  domingo: "Domingo",
  quarta: "Quarta",
  especiais: "Especiais",
}

/* ══════════════════════════════════
   Componente principal (abas)
   ══════════════════════════════════ */
export function ProgramView() {
  const [activeTab, setActiveTab] = useState<TabType>("sabado")

  return (
    <div className="p-3 md:p-6 w-full">
      <div className="flex flex-col gap-3">
        <h1 className="text-xl md:text-2xl font-bold text-foreground flex items-center gap-2">
          <ClipboardList className="h-5 w-5 md:h-6 md:w-6 text-primary" />
          Programa do Culto
        </h1>

        <div className="flex border-b border-border overflow-x-auto" role="tablist">
          {(Object.keys(TAB_LABELS) as TabType[]).map((tab) => (
            <button
              key={tab}
              role="tab"
              aria-selected={activeTab === tab}
              onClick={() => setActiveTab(tab)}
              className={cn(
                "px-5 py-2.5 text-sm font-semibold transition-colors relative whitespace-nowrap",
                activeTab === tab ? "text-primary border-b-2 border-primary -mb-px" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {TAB_LABELS[tab]}
            </button>
          ))}
        </div>

        {activeTab === "sabado" && <StandardTab config={TAB_CONFIGS.sabado} showSelector />}
        {activeTab === "domingo" && <StandardTab config={TAB_CONFIGS.domingo} showSelector />}
        {activeTab === "quarta" && <StandardTab config={TAB_CONFIGS.quarta} showSelector={false} />}
        {activeTab === "especiais" && <EspeciaisTab />}
      </div>
    </div>
  )
}

/* ══════════════════════════════════
   Sábado / Domingo / Quarta
   ══════════════════════════════════ */
function StandardTab({ config, showSelector }: { config: TabConfig; showSelector: boolean }) {
  const { data: programs, error } = useSWR<ProgramListItem[]>(`/api/programs?program_type=${config.type}`, fetcher)
  const [selectedId, setSelectedId] = useState("")

  useEffect(() => {
    if (programs?.length && !programs.some((p) => p.id === selectedId)) setSelectedId(programs[0].id)
  }, [programs, selectedId])

  if (error) return <ErrorState />
  if (!programs) return <LoadingState />
  if (programs.length === 0) return <EmptyState text="Nenhum programa cadastrado." />

  return (
    <div className="flex flex-col gap-3">
      {showSelector && programs.length > 1 && (
        <ProgramSelector programs={programs} selectedId={selectedId} onSelect={setSelectedId} />
      )}
      {selectedId && <ProgramEditor programId={selectedId} config={config} />}
    </div>
  )
}

/* ══════════════════════════════════
   Hook com todas as operações de um programa
   ══════════════════════════════════ */
function useProgramEditor(programId: string | null) {
  const key = programId ? `/api/programs?id=${programId}` : null
  const { data: program, error, mutate } = useSWR<Program>(key, fetcher)
  const programRef = useRef(program)
  programRef.current = program

  /** Salva uma nova versão da lista de linhas enviando só a diferença. */
  const commitItems = useCallback(
    async (nextItems: ProgramItem[], successMessage?: string) => {
      const current = programRef.current
      if (!current) return false
      const normalized = withSortOrder(nextItems)
      const diff = diffItems(current.program_items || [], normalized)
      if (!diff.updates.length && !diff.inserts.length && !diff.deletes.length) return true

      // Atualização otimista: a tela muda na hora.
      await mutate({ ...current, program_items: normalized }, { revalidate: false })

      let ok = false
      try {
        const res = await fetch("/api/programs/items", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ program_id: current.id, ...diff }),
        })
        ok = res.ok
        if (res.status === 409) toast.warning("Este programa foi alterado em outro dispositivo. Os dados foram atualizados.")
        else if (!ok) {
          const data = await res.json().catch(() => null)
          toast.error(data?.userMessage ?? "Não foi possível salvar. Tente novamente.")
        } else if (successMessage) toast.success(successMessage)
        if (res.ok || res.status === 409) notifyChange("programs", current.id)
      } catch {
        toast.error("Sem conexão. A alteração não foi salva.")
      }
      await mutate()
      return ok
    },
    [mutate],
  )

  const saveHeader = useCallback(
    async (fields: Partial<Pick<Program, "title" | "program_date" | "leader">>, successMessage: string) => {
      const current = programRef.current
      if (!current) return false
      await mutate({ ...current, ...fields }, { revalidate: false })
      let ok = false
      try {
        const res = await fetch("/api/programs", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: current.id, ...fields }),
        })
        ok = res.ok
        if (ok) {
          toast.success(successMessage)
          notifyChange("programs", current.id)
        } else toast.error("Não foi possível salvar. Tente novamente.")
      } catch {
        toast.error("Sem conexão. A alteração não foi salva.")
      }
      await mutate()
      return ok
    },
    [mutate],
  )

  const items = program?.program_items || []

  const saveCell = (index: number, field: ItemField, value: string) => {
    const next = items.map((item, i) => (i === index ? { ...item, [field]: value } : item))
    const cascaded = field === "time" || field === "duration" ? cascadeTimes(next, index) : next
    return commitItems(cascaded, "Salvo!")
  }

  const blankLine = (section: string, time: string): ProgramItem => ({ section, time, duration: "", activity: "", responsible: "", sort_order: 0 })
  const insertAfter = (index: number, added: ProgramItem[], message: string) =>
    commitItems([...items.slice(0, index + 1), ...added, ...items.slice(index + 1)], message)

  const addRowBelow = (index: number) => {
    const current = items[index]
    if (!isBlock(current)) return insertAfter(index, [blankLine(current.section, calcNextTime(current.time, current.duration))], "Linha adicionada!")
    // Logo abaixo do título: vira a primeira do bloco, no horário em que ele começa.
    const first = items[index + 1]
    const time = (first && !isBlock(first) && first.time) || endTimeAt(items, index)
    return insertAfter(index, [emptySpecialItem(time)], "Linha adicionada!")
  }

  const addRowAtEnd = (section: string) => insertAfter(items.length - 1, [blankLine(section, endTimeAt(items, items.length - 1))], "Linha adicionada!")

  /** As linhas que vierem depois passam a ser do bloco novo; se não houver, ele já nasce com uma vazia. */
  const addBlockBelow = (index: number) => {
    const next = items[index + 1]
    const hasLines = next && !isBlock(next)
    return insertAfter(index, hasLines ? [newBlock()] : [newBlock(), emptySpecialItem(endTimeAt(items, index))], "Bloco adicionado!")
  }

  const deleteRow = (index: number) => {
    const next = items.filter((_, i) => i !== index)
    if (isBlock(items[index])) {
      if (!window.confirm("Excluir este bloco? Só o título é apagado, as linhas continuam no programa.")) return
      return commitItems(next, "Bloco removido!")
    }
    if (!window.confirm("Deseja excluir esta linha?")) return
    // A linha anterior "puxa" as seguintes para preencher o espaço.
    return commitItems(cascadeTimes(next, index - 1), "Linha removida!")
  }

  /** Move uma linha dentro da seção. `positions` = índices das linhas da seção em `items`. */
  const reorderRow = (positions: number[], from: number, to: number) =>
    commitItems(reorderItems(items, positions, from, to), "Ordem alterada!")

  const moveBlock = (from: number, to: number) => commitItems(reorderBlocks(items, from, to), "Ordem alterada!")

  const setStatus = async (index: number, status: ItemStatus) => {
    const before = items
    const next = applyStatus(items, index, status)
    if (!(await commitItems(next))) return
    const name = items[index].activity || "Parte sem nome"
    toast.success(`${name}: ${STATUS_LABELS[status].toLowerCase()}`, {
      action: {
        label: "Desfazer",
        onClick: () => {
          // Devolve só os status que esta ação mudou, sem mexer no que veio depois.
          const changed = new Map(before.filter((item, i) => item.status !== next[i].status).map((item) => [item.id, item.status ?? "aguardando"]))
          const current = programRef.current?.program_items || []
          void commitItems(current.map((item) => (changed.has(item.id) ? { ...item, status: changed.get(item.id) } : item)), "Desfeito!")
        },
      },
    })
  }

  const resetStatus = () => {
    if (!window.confirm("Voltar todas as partes para Aguardando início?")) return
    return commitItems(items.map((item) => ({ ...item, status: "aguardando" as const })), "Status reiniciado!")
  }

  const clearResponsibles = async () => {
    if (!window.confirm("Limpar todos os campos de responsáveis?")) return
    return commitItems(items.map((item) => ({ ...item, responsible: "" })), "Responsáveis limpos!")
  }

  return { program, error, items, mutate, saveCell, addRowBelow, addRowAtEnd, addBlockBelow, deleteRow, reorderRow, moveBlock, setStatus, resetStatus, clearResponsibles, saveHeader }
}

/* ══════════════════════════════════
   Editor de programa (tabela + ações)
   ══════════════════════════════════ */
function ProgramEditor({
  programId,
  config,
  onDeleteProgram,
}: {
  programId: string
  config: TabConfig
  onDeleteProgram?: (program: Program) => void
}) {
  const editor = useProgramEditor(programId)
  const { program, items } = editor
  const [clearing, setClearing] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [shareSupported, setShareSupported] = useState(false)
  const shareBlobRef = useRef<{ key: string; blob: Blob } | null>(null)

  useEffect(() => setShareSupported(canShareImages()), [])

  // No celular, deixa a imagem pronta antes do clique em "WhatsApp":
  // o menu de compartilhar só abre se for chamado imediatamente após o toque.
  const shareKey = program ? JSON.stringify([program.title, program.program_date, program.leader, program.program_items]) : ""
  useEffect(() => {
    if (!shareSupported || !program) return
    const timer = setTimeout(async () => {
      try {
        const blob = await renderProgramImage(buildExportOptions(program, config))
        shareBlobRef.current = { key: shareKey, blob }
      } catch {
        shareBlobRef.current = null
      }
    }, 400)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shareKey, shareSupported])

  if (editor.error) return <ErrorState />
  if (!program) return <LoadingState />

  const title = config.fixedTitle ?? program.title

  const sections = config.sections.map((section) => ({
    section,
    rows: items.map((item, index) => ({ item, index })).filter(({ item }) => section.match(item)),
  }))

  async function handleClear() {
    setClearing(true)
    await editor.clearResponsibles()
    setClearing(false)
  }

  const fileName = exportFileName(config.type, config.showDate ? program.program_date : undefined)

  async function handleExport() {
    if (!program) return
    setExporting(true)
    try {
      downloadBlob(await renderProgramImage(buildExportOptions(program, config)), fileName)
      toast.success("Imagem exportada!")
    } catch {
      toast.error("Erro ao exportar imagem")
    }
    setExporting(false)
  }

  async function handleShare() {
    if (!program) return
    setSharing(true)
    try {
      const cached = shareBlobRef.current
      const blob = cached?.key === shareKey ? cached.blob : await renderProgramImage(buildExportOptions(program, config))
      const result = await shareImage(blob, fileName)
      if (result === "unsupported" || result === "error") {
        downloadBlob(blob, fileName)
        toast.info(
          result === "unsupported" && !window.isSecureContext
            ? "Compartilhar só funciona no site publicado (https). A imagem foi baixada."
            : "Não deu para abrir o compartilhamento. A imagem foi baixada para você anexar no WhatsApp.",
        )
      }
    } catch {
      toast.error("Não foi possível compartilhar a imagem")
    }
    setSharing(false)
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs md:text-sm text-muted-foreground">
          <span className="sm:hidden">Toque para editar. Segure <GripVertical className="inline h-3.5 w-3.5 -mt-0.5" aria-label="a alça" /> e arraste para mudar a ordem.</span>
          <span className="hidden sm:inline">{config.hint}</span>
        </p>
        <div className="grid grid-cols-3 gap-2 sm:flex sm:self-auto sm:flex-wrap [&>button]:px-2 sm:[&>button]:px-3">
          <Button onClick={handleClear} disabled={clearing} size="sm" variant="outline" className="gap-1.5 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive bg-transparent">
            {clearing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eraser className="h-4 w-4" />}
            Limpar
          </Button>
          {config.tracking && items.some((item) => item.status && item.status !== "aguardando") && (
            <Button onClick={editor.resetStatus} size="sm" variant="outline" className="gap-1.5 bg-transparent">
              <RotateCcw className="h-4 w-4" /> Reiniciar
            </Button>
          )}
          {onDeleteProgram && (
            <Button onClick={() => onDeleteProgram(program)} size="sm" variant="outline" className="gap-1.5 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive bg-transparent">
              <Trash2 className="h-4 w-4" /> Excluir
            </Button>
          )}
          <Button onClick={handleExport} disabled={exporting} size="sm" className="gap-1.5">
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            <span className="sm:hidden">Baixar</span>
            <span className="hidden sm:inline">Exportar PNG</span>
          </Button>
          <Button onClick={handleShare} disabled={sharing} size="sm" className="gap-1.5 md:hidden bg-[#25D366] hover:bg-[#1ebe5b] text-white">
            {sharing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
            WhatsApp
          </Button>
        </div>
      </div>

      <div className="w-full rounded-lg border border-border shadow-sm bg-card overflow-hidden has-[[data-dragging]]:overflow-visible">
        <div className="w-full px-3 py-3 text-center text-sm md:text-base font-bold uppercase tracking-wide text-white" style={{ backgroundColor: config.headerColor }}>
          <div className="flex items-center justify-center gap-1 flex-wrap">
            {config.titleEditable ? (
              <HeaderField value={program.title} placeholder="Título" onSave={(v) => editor.saveHeader({ title: v }, "Título salvo!")} />
            ) : (
              <span>{title}</span>
            )}
            {config.showDate && (
              <>
                <span aria-hidden>-</span>
                <HeaderField
                  type="date"
                  value={program.program_date}
                  display={formatDate(program.program_date)}
                  placeholder="Data"
                  onSave={(v) => (v ? editor.saveHeader({ program_date: v }, "Data salva!") : Promise.resolve(false))}
                />
              </>
            )}
            <span aria-hidden>-</span>
            <HeaderField value={program.leader || ""} placeholder={config.leaderPlaceholder} onSave={(v) => editor.saveHeader({ leader: v }, "Dirigente salvo!")} />
          </div>
        </div>

        {sections.map(({ section, rows }, sIdx) =>
          rows.length === 0 && sIdx > 0 ? null : (
            <div key={section.key}>
              <ColumnHeader
                columns={config.tracking ? ["Status", "Horário", "Tempo", section.label, "Responsável", "Detalhes"] : ["Horário", "Tempo", section.label, "Responsável"]}
                grid={config.tracking ? LAYOUT_TRACKING.row : LAYOUT_BASIC.row}
                theme={section.theme}
                mobileTitle={section.mobileTitle}
              />
              <SectionRows
                rows={rows}
                theme={section.theme}
                tracking={!!config.tracking}
                centeredResponsible={config.centeredResponsible}
                editor={editor}
              />
            </div>
          ),
        )}

        {(items.length === 0 || config.type === "especial") && (
          <AddButtons
            accent={config.sections[0].theme.accent}
            onAddRow={() => editor.addRowAtEnd(config.sections[0].defaultSection)}
            onAddBlock={config.tracking ? () => editor.addBlockBelow(items.length - 1) : undefined}
          />
        )}
      </div>
    </div>
  )
}

/** Botões do fim da lista: linha e, nos especiais, bloco. */
function AddButtons({ accent, onAddRow, onAddBlock }: { accent: string; onAddRow: () => void; onAddBlock?: () => void }) {
  const cls = "py-2.5 text-xs font-medium hover:bg-muted active:bg-muted flex items-center justify-center gap-1.5 transition-colors"
  return (
    <div className={cn("grid border-t border-border", onAddBlock && "grid-cols-2 divide-x divide-border")} style={{ color: accent }}>
      <button type="button" onClick={onAddRow} className={cls}>
        <Plus className="h-3.5 w-3.5" /> Adicionar linha
      </button>
      {onAddBlock && (
        <button type="button" onClick={onAddBlock} className={cls}>
          <Rows3 className="h-3.5 w-3.5" /> Adicionar bloco
        </button>
      )}
    </div>
  )
}

function buildExportOptions(program: Program, config: TabConfig): ExportOptions {
  const items = program.program_items || []
  return {
    title: config.fixedTitle ?? program.title,
    subtitle: [config.showDate ? formatDate(program.program_date) : "", program.leader || ""],
    headerColor: config.headerColor,
    showDetails: config.tracking,
    sections: config.tracking ? exportBlocks(items, config.sections[0]) : config.sections.map((section) => ({
      label: section.label,
      columnColor: section.theme.columnColor,
      rowColors: section.theme.rowColors,
      borderColor: section.theme.borderColor,
      items: items.filter(section.match),
    })),
  }
}

/** Na imagem, cada bloco vira uma faixa com o nome, dentro da mesma tabela. */
function exportBlocks(items: ProgramItem[], { label, theme: main }: SectionConfig): ExportOptions["sections"] {
  const styles = blockStyles(items)
  return blockGroups(items).map((group, g) => {
    const theme = styles[group[0]].theme
    const title = items[group[0]]
    return {
      label,
      headColor: main.columnColor,
      columnColor: theme.columnColor,
      rowColors: theme.rowColors,
      borderColor: theme.borderColor,
      band: isBlock(title) ? title.activity || "Bloco" : undefined,
      hideColumns: g > 0,
      items: group.map((i) => items[i]).filter((item) => !isBlock(item)),
    }
  })
}

function ColumnHeader({ columns, grid, theme, mobileTitle }: { columns: string[]; grid: string; theme: SectionTheme; mobileTitle?: string }) {
  const cell = "px-2 py-2 text-left text-xs font-bold uppercase tracking-wider text-white"
  return (
    <>
      <div className={cn("hidden", grid)} style={{ backgroundColor: theme.columnColor }}>
        <div />
        {columns.map((column) => (
          <div key={column} className={cell}>
            {column}
          </div>
        ))}
        <div />
      </div>
      {mobileTitle && (
        <div className="md:hidden w-full px-3 py-2 text-center text-xs font-bold uppercase tracking-wider text-white" style={{ backgroundColor: theme.columnColor }}>
          {mobileTitle}
        </div>
      )}
    </>
  )
}

/** Linhas de uma seção, com a alça para arrastar e mudar a ordem. */
function SectionRows({
  rows,
  theme,
  tracking,
  centeredResponsible,
  editor,
}: {
  rows: { item: ProgramItem; index: number }[]
  theme: SectionTheme
  tracking: boolean
  centeredResponsible: boolean
  editor: ReturnType<typeof useProgramEditor>
}) {
  const positions = rows.map((r) => r.index)
  const list = rows.map((r) => r.item)
  const groups = tracking ? blockGroups(list) : []
  const styles = tracking ? blockStyles(list) : null
  const { containerRef, activeIds, handleProps, blockHandleProps } = useRowDrag(
    rows.map(({ item, index }) => item.id ?? `new-${index}`),
    (from, to) => void editor.reorderRow(positions, from, to),
    // Só existem blocos quando a seção é o programa inteiro, então os grupos daqui são os de `items`.
    tracking ? { groups, onReorder: (from, to) => void editor.moveBlock(from, to) } : undefined,
  )
  // Linha nova ainda sendo salva: espera para não gravá-la duas vezes.
  const saving = rows.some(({ item }) => !item.id)
  // Próxima parte a iniciar: o botão dela ganha destaque.
  const isWaiting = (item: ProgramItem) => !isBlock(item) && (item.status ?? "aguardando") === "aguardando"
  const runningAt = rows.findIndex(({ item }) => item.status === "em_andamento")
  const nextAfter = rows.findIndex(({ item }, i) => i > runningAt && isWaiting(item))
  const nextAt = nextAfter >= 0 ? nextAfter : rows.findIndex(({ item }) => isWaiting(item))

  return (
    <div ref={containerRef} className={cn("flex flex-col relative", activeIds.length > 0 && "select-none")}>
      {rows.map(({ item, index }, i) => {
        const rowTheme = styles?.[i].theme ?? theme
        const active = !!item.id && activeIds.includes(item.id)
        const lead = active && activeIds[0] === item.id
        const key = item.id ?? `new-${index}`

        if (tracking && isBlock(item)) {
          return (
            <BlockRow
              key={key}
              item={item}
              theme={rowTheme}
              dragging={active}
              grip={groups.length > 1 ? <DragHandle light {...(saving ? {} : blockHandleProps(styles![i].group))} disabled={saving} active={active} accent={rowTheme.accent} label={`bloco ${item.activity}`} /> : null}
              onRename={(name) => editor.saveCell(index, "activity", name)}
              onAddBelow={() => editor.addRowBelow(index)}
              onDelete={() => editor.deleteRow(index)}
            />
          )
        }

        return (
          <ItemRow
            key={key}
            item={item}
            theme={rowTheme}
            striped={styles?.[i].striped ?? i % 2 === 0}
            tracking={tracking}
            isNext={i === nextAt}
            centeredResponsible={centeredResponsible}
            dragging={lead}
            carried={active && !lead}
            grip={rows.length > 1 ? <DragHandle {...(saving ? {} : handleProps(i))} disabled={saving} active={lead} accent={rowTheme.accent} label={item.activity} /> : null}
            onSave={(field, value) => editor.saveCell(index, field, value)}
            onAddBelow={() => editor.addRowBelow(index)}
            onAddBlock={tracking ? () => editor.addBlockBelow(index) : undefined}
            onDelete={() => editor.deleteRow(index)}
            onStatus={(status) => void editor.setStatus(index, status)}
          />
        )
      })}
    </div>
  )
}

/** Faixa com o nome do bloco. A alça arrasta o bloco inteiro, com as linhas dele. */
function BlockRow({
  item,
  theme,
  dragging,
  grip,
  onRename,
  onAddBelow,
  onDelete,
}: {
  item: ProgramItem
  theme: SectionTheme
  dragging: boolean
  grip: React.ReactNode
  onRename: (name: string) => Promise<boolean>
  onAddBelow: () => void
  onDelete: () => void
}) {
  const pending = !item.id
  return (
    <div
      data-row
      data-block
      data-dragging={dragging || undefined}
      className={cn(
        "relative flex items-center min-h-11 px-0.5 md:px-2 text-white text-sm font-bold uppercase tracking-wide",
        dragging && "z-30 rounded-t-lg shadow-[0_12px_28px_rgba(15,23,42,0.35)]",
        pending && "opacity-60 pointer-events-none",
      )}
      style={{ backgroundColor: theme.columnColor }}
    >
      <div className="w-9 flex self-stretch py-1">{grip}</div>
      <div className="flex-1 min-w-0 flex justify-center py-1.5">
        <HeaderField value={item.activity} placeholder="Nome do bloco" onSave={onRename} />
      </div>
      <div className="w-9 flex justify-center">
        <RowMenu light kind="bloco" pending={pending} accent={theme.accent} onAddBelow={onAddBelow} onDelete={onDelete} />
      </div>
    </div>
  )
}

/** Alça de arrastar: segurar por um instante solta a linha. */
function DragHandle({ active, accent, label, light, ...props }: { active: boolean; accent: string; label: string; light?: boolean } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "w-7 shrink-0 self-stretch grid place-items-center rounded-md select-none [-webkit-touch-callout:none] transition-colors duration-150 disabled:opacity-30",
        light && "text-white/80 cursor-grab hover:bg-white/15 active:bg-white/25",
        active ? "text-white cursor-grabbing" : !light && "text-gray-500/70 cursor-grab hover:bg-white/50 active:bg-white/70 active:text-gray-700",
      )}
      style={active ? { backgroundColor: accent } : undefined}
      aria-label={`Segure e arraste para mudar a ordem${label ? `: ${label}` : ""}`}
      title="Segure e arraste para mudar a ordem"
    >
      <GripVertical className="h-[18px] w-[18px]" />
    </button>
  )
}

function ItemRow({
  item,
  theme,
  striped,
  tracking,
  isNext,
  centeredResponsible,
  dragging,
  carried,
  grip,
  onSave,
  onAddBelow,
  onAddBlock,
  onDelete,
  onStatus,
}: {
  item: ProgramItem
  theme: SectionTheme
  striped: boolean
  tracking: boolean
  isNext: boolean
  centeredResponsible: boolean
  dragging: boolean
  /** Indo junto com o bloco que está sendo arrastado. */
  carried: boolean
  grip: React.ReactNode
  onSave: (field: ItemField, value: string) => void
  onAddBelow: () => void
  onAddBlock?: () => void
  onDelete: () => void
  onStatus: (status: ItemStatus) => void
}) {
  // Linha recém-criada ainda sem id: aguarda o servidor antes de permitir edição.
  const pending = !item.id
  const layout = tracking ? LAYOUT_TRACKING : LAYOUT_BASIC
  const status = item.status ?? "aguardando"
  const running = tracking && status === "em_andamento"
  const finished = tracking && status === "finalizado"
  const timeCell = <EditableCell value={item.time} onSave={(v) => onSave("time", v)} placeholder="Horário" type="time" disabled={pending} />
  const durationCell = <EditableCell value={item.duration} onSave={(v) => onSave("duration", v)} placeholder="Tempo" type="duration" disabled={pending} />

  return (
    <div
      data-row
      data-dragging={dragging || undefined}
      className={cn(
        "flex flex-col px-2 py-1.5 border-b relative group bg-[var(--row-bg)]",
        // Solta: levanta da lista, com sombra e contorno na cor da seção.
        dragging && "z-30 rounded-lg border-transparent shadow-[0_12px_28px_rgba(15,23,42,0.35)] ring-2",
        layout.row,
        tracking && "transition-colors duration-300 [&>*]:transition-opacity [&>*]:duration-300",
        // Acontecendo agora: linha "acesa", com contorno e brilho.
        running && "z-10 bg-[#bdeccb] ring-2 ring-inset shadow-[0_0_18px_rgba(22,163,74,0.45)]",
        // Já passou: linha apagada, que só volta a ficar nítida para editar.
        finished && "bg-[#e6e6ea] [--fade:0.45] [&>*]:opacity-[var(--fade)] xl:hover:[--fade:1] has-[input]:[--fade:1] has-[textarea]:[--fade:1]",
        carried && "z-30 shadow-[0_12px_28px_rgba(15,23,42,0.35)]",
        pending && "opacity-60",
      )}
      style={{
        "--row-bg": striped ? theme.rowColors[0] : theme.rowColors[1],
        borderColor: theme.borderColor,
        "--tw-ring-color": running ? "#16a34a" : theme.accent,
      } as React.CSSProperties}
    >
      {/* Parte acontecendo agora: faixa na borda da linha. */}
      {running && <span aria-hidden className="absolute inset-y-0 left-0 w-1.5 bg-green-600" />}

      {/* Desktop: arrastar / adicionar */}
      <div className={cn(layout.wide, "items-center justify-center")}>
        {grip}
        <AddBelowButton disabled={pending} accent={theme.accent} onAddBelow={onAddBelow} onAddBlock={onAddBlock} />
      </div>

      {/* Celular: horário/tempo à esquerda, atividade/responsável à direita, ações no menu ⋮ */}
      <div className={cn(layout.narrow, "items-start gap-1.5")}>
        {grip && <div className="-ml-1.5 -mr-1 flex self-stretch">{grip}</div>}
        <div className="w-[68px] shrink-0 flex flex-col">
          <EditableCell variant="plain" value={item.time} onSave={(v) => onSave("time", v)} placeholder="Horário" type="time" disabled={pending} className="font-semibold text-[15px]" />
          <EditableCell variant="plain" value={item.duration} onSave={(v) => onSave("duration", v)} placeholder="Tempo" type="duration" disabled={pending} className="text-xs text-gray-600" />
        </div>
        <div className="flex-1 min-w-0 flex flex-col">
          {running && (
            <span className="px-1.5 pt-1 flex items-center gap-1.5 text-xs font-semibold text-green-800">
              <span className="h-2 w-2 rounded-full bg-green-600 motion-safe:animate-pulse" /> {STATUS_LABELS.em_andamento}
            </span>
          )}
          <EditableCell variant="plain" value={item.activity} onSave={(v) => onSave("activity", v)} placeholder="Atividade" disabled={pending} className={cn("font-medium text-sm leading-snug", running && "font-bold text-base leading-snug")} />
          <EditableCell
            variant="plain"
            value={item.responsible}
            onSave={(v) => onSave("responsible", v)}
            placeholder="Preencher responsável"
            icon={<User className="h-3 w-3 shrink-0 opacity-60" />}
            disabled={pending}
            className="text-[13px] text-gray-700"
            accent={theme.accent}
          />
          {tracking && (
            <EditableCell
              variant="plain"
              multiline
              value={item.details ?? ""}
              onSave={(v) => onSave("details", v)}
              placeholder="Detalhes"
              icon={<FileText className="h-3 w-3 shrink-0 opacity-60 self-start mt-1" />}
              disabled={pending}
              className="text-[13px] text-gray-700"
            />
          )}
        </div>
        <div className="shrink-0 flex flex-col items-center gap-1">
          {tracking && <StatusControl compact highlight={isNext} accent={theme.accent} status={status} disabled={pending} onChange={onStatus} activity={item.activity} />}
          <RowMenu pending={pending} accent={theme.accent} onAddBelow={onAddBelow} onAddBlock={onAddBlock} onDelete={onDelete} />
        </div>
      </div>

      {tracking && (
        <div className={cn(layout.wide, "px-2 py-1 items-center")}>
          <StatusControl status={status} disabled={pending} onChange={onStatus} activity={item.activity} />
        </div>
      )}
      <div className={cn(layout.wide, tracking ? "px-1" : "px-2", "py-1 items-center")}>{timeCell}</div>
      <div className={cn(layout.wide, tracking ? "px-1" : "px-2", "py-1 items-center")}>{durationCell}</div>

      <div className={cn(layout.wide, "px-2 py-1 items-center min-w-0")}>
        <EditableCell value={item.activity} onSave={(v) => onSave("activity", v)} placeholder="Atividade" disabled={pending} />
      </div>

      <div className={cn(layout.wide, "px-2 py-1 items-center min-w-0")}>
        <EditableCell
          value={item.responsible}
          onSave={(v) => onSave("responsible", v)}
          placeholder={centeredResponsible ? "Preencher" : "Responsável"}
          align={centeredResponsible ? "center" : "left"}
          accent={centeredResponsible ? theme.accent : undefined}
          disabled={pending}
        />
      </div>

      {tracking && (
        <div className={cn(layout.wide, "px-2 py-1 items-center min-w-0")}>
          <EditableCell multiline value={item.details ?? ""} onSave={(v) => onSave("details", v)} placeholder="Detalhes" disabled={pending} />
        </div>
      )}

      {/* Desktop: excluir */}
      <div className={cn(layout.wide, "items-center justify-center")}>
        <button type="button" onClick={onDelete} disabled={pending} className="p-1 rounded hover:bg-white/50 text-destructive/70 hover:text-destructive transition-colors md:opacity-0 md:group-hover:opacity-100 focus:opacity-100" title="Excluir linha" aria-label="Excluir linha">
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}

const STATUS_LABELS: Record<ItemStatus, string> = {
  aguardando: "Aguardando início",
  em_andamento: "Em andamento",
  finalizado: "Finalizado",
}

/** Status da parte: um toque em "Aguardando" inicia; nos outros, abre as opções. */
function StatusControl({
  status,
  activity,
  disabled,
  onChange,
  compact,
  highlight,
  accent,
}: {
  status: ItemStatus
  activity: string
  disabled: boolean
  onChange: (status: ItemStatus) => void
  /** Botão redondo só com ícone (cartões das telas menores). */
  compact?: boolean
  highlight?: boolean
  accent?: string
}) {
  const cls = "h-8 px-2.5 rounded-full border text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
  const round = "mt-1 h-10 w-10 rounded-full border-2 grid place-items-center transition active:scale-95 disabled:opacity-50"
  const suffix = activity ? `: ${activity}` : ""

  if (status === "aguardando") {
    return (
      <button type="button" disabled={disabled} onClick={() => onChange("em_andamento")} title="Iniciar" aria-label={`${STATUS_LABELS.aguardando}. Iniciar${suffix}`}
        className={compact ? cn(round, "bg-white/60") : cn(cls, "border-gray-400/60 bg-white/70 text-gray-700 hover:bg-white active:bg-white")}
        style={compact ? { borderColor: accent, color: highlight ? "#fff" : accent, ...(highlight && { backgroundColor: accent }) } : undefined}
      >
        <Play className={cn("fill-current", compact ? "h-4 w-4 translate-x-px" : "h-3 w-3")} /> {!compact && STATUS_LABELS.aguardando}
      </button>
    )
  }

  const running = status === "em_andamento"
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button type="button" disabled={disabled} aria-label={`${STATUS_LABELS[status]}. Mudar status${suffix}`} className={cn(compact ? round : cls, running ? "border-green-700 bg-green-700 text-white" : "border-transparent bg-gray-500/15 text-gray-600")}>
          {compact ? (
            running ? <Square className="h-3.5 w-3.5 fill-current" /> : <Check className="h-5 w-5" />
          ) : (
            <>
              {running ? <span className="h-2 w-2 rounded-full bg-white motion-safe:animate-pulse" /> : <Check className="h-3.5 w-3.5" />}
              {STATUS_LABELS[status]}
            </>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={compact ? "end" : "start"} className="w-56">
        {running ? (
          <DropdownMenuItem onSelect={() => onChange("finalizado")} className="gap-2 py-2.5">
            <Check className="h-4 w-4" /> Finalizar
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onSelect={() => onChange("em_andamento")} className="gap-2 py-2.5">
            <Play className="h-4 w-4" /> Voltar para em andamento
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => onChange("aguardando")} className="gap-2 py-2.5">
          <Clock className="h-4 w-4" /> Voltar para aguardando
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Botão + da linha no computador. Nos especiais, pergunta se é linha ou bloco. */
function AddBelowButton({ disabled, accent, onAddBelow, onAddBlock }: { disabled: boolean; accent: string; onAddBelow: () => void; onAddBlock?: () => void }) {
  const button = (
    <button
      type="button"
      onClick={onAddBlock ? undefined : onAddBelow}
      disabled={disabled}
      className="p-1 rounded hover:bg-white/50 transition-colors"
      style={{ color: accent }}
      title={onAddBlock ? "Adicionar abaixo" : "Adicionar linha abaixo"}
      aria-label={onAddBlock ? "Adicionar abaixo" : "Adicionar linha abaixo"}
    >
      <Plus className="h-4 w-4" />
    </button>
  )
  if (!onAddBlock) return button
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>{button}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-52">
        <AddMenuItems accent={accent} onAddBelow={onAddBelow} onAddBlock={onAddBlock} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function AddMenuItems({ accent, onAddBelow, onAddBlock }: { accent: string; onAddBelow: () => void; onAddBlock?: () => void }) {
  return (
    <>
      <DropdownMenuItem onSelect={onAddBelow} className="gap-2 py-2.5">
        <Plus className="h-4 w-4" style={{ color: accent }} /> Adicionar linha abaixo
      </DropdownMenuItem>
      {onAddBlock && (
        <DropdownMenuItem onSelect={onAddBlock} className="gap-2 py-2.5">
          <Rows3 className="h-4 w-4" style={{ color: accent }} /> Adicionar bloco abaixo
        </DropdownMenuItem>
      )}
    </>
  )
}

/** Menu de ações da linha no celular e do bloco (adicionar, excluir). */
function RowMenu({
  pending,
  accent,
  onAddBelow,
  onAddBlock,
  onDelete,
  kind = "linha",
  light,
}: {
  pending: boolean
  accent: string
  onAddBelow: () => void
  onAddBlock?: () => void
  onDelete: () => void
  kind?: "linha" | "bloco"
  light?: boolean
}) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button type="button" disabled={pending} className={cn("h-9 w-9 shrink-0 grid place-items-center rounded-md disabled:opacity-30", light ? "text-white hover:bg-white/15 active:bg-white/25" : "-mr-1 text-gray-600 active:bg-white/60")} aria-label={`Ações ${kind === "bloco" ? "do bloco" : "da linha"}`}>
          <MoreVertical className="h-[18px] w-[18px]" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <AddMenuItems accent={accent} onAddBelow={onAddBelow} onAddBlock={onAddBlock} />
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onDelete} className="gap-2 py-2.5 text-destructive focus:text-destructive">
          <Trash2 className="h-4 w-4" /> Excluir {kind}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/* ══════════════════════════════════
   Especiais
   ══════════════════════════════════ */
function emptySpecialItem(time = ""): ProgramItem {
  return { section: "Especial", time, duration: "", activity: "", responsible: "", sort_order: 0 }
}

function EspeciaisTab() {
  const config = TAB_CONFIGS.especial
  const { data: programs, error, mutate: mutateList } = useSWR<ProgramListItem[]>("/api/programs?program_type=especial", fetcher)
  const [selectedId, setSelectedId] = useState("")
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    if (creating) return
    if (programs?.length && !programs.some((p) => p.id === selectedId)) setSelectedId(programs[0].id)
  }, [programs, selectedId, creating])

  async function handleDeleteProgram(program: Program) {
    if (!window.confirm("Deseja excluir este programa?")) return
    const res = await fetch(`/api/programs?id=${program.id}`, { method: "DELETE" })
    if (!res.ok) {
      toast.error("Erro ao excluir programa")
      return
    }
    setSelectedId("")
    await mutateList()
    notifyChange("programs", program.id)
    toast.success("Programa excluído!")
  }

  if (error) return <ErrorState />

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {programs?.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => {
              setSelectedId(p.id)
              setCreating(false)
            }}
            className={cn(
              "px-3 py-1.5 rounded-lg border text-sm font-medium transition-colors",
              selectedId === p.id && !creating ? "bg-primary text-primary-foreground border-primary" : "border-border hover:bg-muted text-foreground",
            )}
          >
            {p.title} - {formatDate(p.program_date)}
          </button>
        ))}
        <Button size="sm" variant={creating ? "default" : "outline"} onClick={() => setCreating(true)} className="gap-1.5">
          <Plus className="h-4 w-4" /> Novo programa
        </Button>
      </div>

      {creating ? (
        <CreateSpecialProgram
          config={config}
          onCancel={() => setCreating(false)}
          onCreated={async (id) => {
            setCreating(false)
            setSelectedId(id)
            await mutateList()
            notifyChange("programs", id)
          }}
        />
      ) : !programs ? (
        <LoadingState />
      ) : programs.length === 0 ? (
        <EmptyState text='Nenhum programa especial. Clique em "Novo programa" para criar.' />
      ) : (
        selectedId && <ProgramEditor programId={selectedId} config={config} onDeleteProgram={handleDeleteProgram} />
      )}
    </div>
  )
}

function CreateSpecialProgram({ config, onCancel, onCreated }: { config: TabConfig; onCancel: () => void; onCreated: (id: string) => void }) {
  const theme = config.sections[0].theme
  const [title, setTitle] = useState("")
  const [date, setDate] = useState("")
  const [leader, setLeader] = useState("")
  const [items, setItems] = useState<ProgramItem[]>([emptySpecialItem()])
  const [saving, setSaving] = useState(false)

  function change(idx: number, field: ItemField, raw: string) {
    let value = raw
    if (field === "time") value = formatTimeInput(raw)
    if (field === "duration") value = durationDigits(raw)
    const next = items.map((item, i) => (i === idx ? { ...item, [field]: value } : item))
    setItems(field === "time" || field === "duration" ? cascadeTimes(next, idx) : next)
  }

  function finalize(idx: number, field: "time" | "duration") {
    const item = items[idx]
    const value = field === "time" ? normalizeTime(item.time) : formatDurationInput(item.duration)
    const next = items.map((it, i) => (i === idx ? { ...it, [field]: value } : it))
    setItems(cascadeTimes(next, idx))
  }

  function addBelow(idx: number) {
    const current = items[idx]
    const next = [...items]
    next.splice(idx + 1, 0, emptySpecialItem(calcNextTime(current.time, current.duration)))
    setItems(next)
  }

  function addAtEnd(block: boolean) {
    const line = emptySpecialItem(endTimeAt(items, items.length - 1))
    setItems([...items, ...(block ? [newBlock()] : []), line])
  }

  async function handleCreate() {
    if (!title.trim()) return toast.error("Preencha o título")
    if (!date) return toast.error("Preencha a data")
    setSaving(true)
    try {
      const res = await fetch("/api/programs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: title.trim(), program_date: date, leader, program_type: "especial", items: withSortOrder(items) }),
      })
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.userMessage)
      const data = await res.json()
      toast.success("Programa criado!")
      onCreated(data.id)
    } catch (err) {
      toast.error((err as Error).message || "Erro ao criar programa")
    }
    setSaving(false)
  }

  const styles = blockStyles(items)
  const inputCls = "w-full text-xs md:text-sm py-1.5 px-2 rounded border border-dashed border-gray-300 bg-white/40 text-left outline-none focus:ring-1 focus:ring-purple-400 text-gray-800"

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium text-foreground">
          Título
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex: Culto de Páscoa" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-foreground">
          Data
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-foreground">
          Dirigente
          <Input value={leader} onChange={(e) => setLeader(e.target.value)} placeholder="Nome do dirigente" />
        </label>
      </div>

      <div className="w-full rounded-lg border border-border shadow-sm bg-card overflow-hidden">
        <div className="w-full px-3 py-3 text-center text-sm md:text-base font-bold uppercase tracking-wide text-white" style={{ backgroundColor: config.headerColor }}>
          {title || "Programa especial"}
          {date ? ` - ${formatDate(date)}` : ""}
          {leader ? ` - ${leader}` : ""}
        </div>
        <ColumnHeader columns={["Horário", "Tempo", "Atividade", "Responsável", "Detalhes"]} grid={GRID_CREATE} theme={theme} />
        {items.map((item, idx) => {
          const { theme, striped } = styles[idx]
          const time = <input type="text" inputMode="numeric" value={item.time} onChange={(e) => change(idx, "time", e.target.value)} onBlur={() => finalize(idx, "time")} placeholder="19:00" className={inputCls} aria-label="Horário" />
          const duration = (
            <div className="relative w-full">
              <input type="text" inputMode="numeric" value={durationDigits(item.duration)} onChange={(e) => change(idx, "duration", e.target.value)} onFocus={(e) => e.currentTarget.select()} onBlur={() => finalize(idx, "duration")} placeholder="15" className={cn(inputCls, "pr-9")} aria-label="Tempo em minutos" />
              <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs md:text-sm text-gray-500">min</span>
            </div>
          )
          const remove = items.length > 1 && (
            <button type="button" onClick={() => setItems(items.filter((_, i) => i !== idx))} className="p-1.5 rounded-md text-destructive hover:bg-white/50" aria-label="Excluir linha">
              <Trash2 className="h-4 w-4" />
            </button>
          )
          if (isBlock(item)) {
            return (
              <div key={idx} className="flex items-center gap-2 px-3 py-1.5" style={{ backgroundColor: theme.columnColor }}>
                <input type="text" value={item.activity} onChange={(e) => change(idx, "activity", e.target.value)} placeholder="Nome do bloco" aria-label="Nome do bloco" className="flex-1 min-w-0 text-sm font-bold uppercase text-center text-white placeholder:text-white/60 py-1.5 px-2 rounded border border-dashed border-white/50 bg-white/10 outline-none focus:ring-1 focus:ring-white" />
                <button type="button" onClick={() => setItems(items.filter((_, i) => i !== idx))} className="p-1.5 rounded-md text-white hover:bg-white/15" aria-label="Excluir bloco">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            )
          }
          return (
            <div key={idx} className={cn("flex flex-col gap-2 p-3 border-b", GRID_CREATE)} style={{ backgroundColor: theme.rowColors[striped ? 0 : 1], borderColor: theme.borderColor }}>
              <div className="hidden lg:flex items-center justify-center">
                <button type="button" onClick={() => addBelow(idx)} className="p-1 rounded hover:bg-white/50" style={{ color: theme.accent }} aria-label="Adicionar linha abaixo">
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              <div className="flex items-center justify-between lg:hidden">
                <div className="flex gap-2 items-center flex-1 pr-2">
                  <div className="w-20">{time}</div>
                  <div className="w-20">{duration}</div>
                </div>
                <div className="flex gap-1">
                  <button type="button" onClick={() => addBelow(idx)} className="p-1.5 rounded-md bg-white/50" style={{ color: theme.accent }} aria-label="Adicionar linha abaixo">
                    <Plus className="h-4 w-4" />
                  </button>
                  {remove}
                </div>
              </div>
              <div className="hidden lg:flex px-2 py-1 items-center">{time}</div>
              <div className="hidden lg:flex px-2 py-1 items-center">{duration}</div>
              <div className="lg:px-2 lg:py-1 flex items-center">
                <input type="text" value={item.activity} onChange={(e) => change(idx, "activity", e.target.value)} placeholder="Atividade" className={inputCls} />
              </div>
              <div className="lg:px-2 lg:py-1 flex items-center">
                <input type="text" value={item.responsible} onChange={(e) => change(idx, "responsible", e.target.value)} placeholder="Responsável" className={inputCls} />
              </div>
              <div className="lg:px-2 lg:py-1 flex items-center">
                <textarea rows={1} value={item.details ?? ""} onChange={(e) => change(idx, "details", e.target.value)} placeholder="Detalhes" className={cn(inputCls, "resize-y [field-sizing:content]")} />
              </div>
              <div className="hidden lg:flex items-center justify-center">{remove}</div>
            </div>
          )
        })}
        <AddButtons accent={theme.accent} onAddRow={() => addAtEnd(false)} onAddBlock={() => addAtEnd(true)} />
      </div>

      <div className="flex gap-2">
        <Button onClick={handleCreate} disabled={saving}>
          {saving && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
          Salvar Programa
        </Button>
        <Button variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}

/* ══════════════════════════════════
   Componentes compartilhados
   ══════════════════════════════════ */

function LoadingState() {
  return (
    <div className="text-center py-12 text-muted-foreground">
      <Loader2 className="h-8 w-8 mx-auto mb-3 animate-spin opacity-40" />
      <p>Carregando programa...</p>
    </div>
  )
}

function ErrorState() {
  return <div className="text-center py-12 text-destructive text-sm">Não foi possível carregar o programa. Verifique sua conexão e tente novamente.</div>
}

function EmptyState({ text }: { text: string }) {
  return <div className="text-center py-12 text-muted-foreground text-sm">{text}</div>
}

function ProgramSelector({ programs, selectedId, onSelect }: { programs: ProgramListItem[]; selectedId: string; onSelect: (id: string) => void }) {
  return (
    <div className="flex gap-2 flex-wrap">
      {programs.map((p) => (
        <button
          key={p.id}
          type="button"
          onClick={() => onSelect(p.id)}
          className={cn(
            "px-3 py-1.5 rounded-lg border text-sm font-medium transition-colors",
            selectedId === p.id ? "bg-primary text-primary-foreground border-primary" : "border-border hover:bg-muted text-foreground",
          )}
        >
          {formatDate(p.program_date)}
        </button>
      ))}
    </div>
  )
}

/** Campo editável do cabeçalho colorido (título, data, dirigente). */
function HeaderField({
  value,
  display,
  placeholder,
  type = "text",
  onSave,
}: {
  value: string
  display?: string
  placeholder: string
  type?: "text" | "date"
  onSave: (value: string) => Promise<boolean>
}) {
  const [editing, setEditing] = useState(false)
  const [local, setLocal] = useState(value)
  const [saving, setSaving] = useState(false)

  // Só sincroniza com o servidor quando não está editando (não apaga o que a pessoa está digitando).
  useEffect(() => {
    if (!editing) setLocal(value)
  }, [value, editing])

  async function save() {
    if (saving) return
    if (local === value) {
      setEditing(false)
      return
    }
    setSaving(true)
    const ok = await onSave(local)
    setSaving(false)
    if (ok) setEditing(false)
  }

  if (!editing) {
    return (
      <button type="button" onClick={() => setEditing(true)} className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-white/15 transition-colors border border-dashed border-white/40">
        <span>{display || value || placeholder}</span>
        <Pencil className="h-3 w-3 opacity-70" />
      </button>
    )
  }

  return (
    <span className="flex items-center gap-1">
      <input
        type={type}
        value={local}
        onChange={(e) => setLocal(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") save()
          if (e.key === "Escape") {
            setLocal(value)
            setEditing(false)
          }
        }}
        placeholder={placeholder}
        className={cn("h-7 text-sm px-2 rounded border border-white/40 bg-white/15 text-white placeholder:text-white/50 outline-none normal-case", type === "text" && "w-44 md:w-56")}
        autoFocus
      />
      <button type="button" onClick={save} className="p-1 rounded hover:bg-white/20" disabled={saving} aria-label="Salvar">
        {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
      </button>
    </span>
  )
}

/** Célula editável das linhas do programa. */
function EditableCell({
  value,
  onSave,
  placeholder,
  type,
  align = "left",
  accent,
  disabled,
  variant = "boxed",
  className,
  icon,
  multiline,
}: {
  value: string
  onSave: (v: string) => void
  placeholder: string
  type?: "time" | "duration"
  align?: "left" | "center"
  accent?: string
  disabled?: boolean
  /** "plain": texto simples, sem caixa (usado no celular para ocupar menos espaço). */
  variant?: "boxed" | "plain"
  className?: string
  icon?: React.ReactNode
  /** Texto livre em várias linhas: Enter quebra a linha e o campo salva ao sair. */
  multiline?: boolean
}) {
  const [localValue, setLocalValue] = useState(value)
  const [editing, setEditing] = useState(false)
  const finishedRef = useRef(false)

  // Atualizações de outros dispositivos chegam aqui; não sobrescreve enquanto a pessoa digita.
  useEffect(() => {
    if (!editing) setLocalValue(value)
  }, [value, editing])

  function startEditing() {
    finishedRef.current = false
    // No tempo, edita só o número: "10 min" vira "10".
    setLocalValue(type === "duration" ? durationDigits(value) : value)
    setEditing(true)
  }

  function finish(save: boolean) {
    // Evita salvar duas vezes (Enter/Esc seguidos do blur ao desmontar o input).
    if (finishedRef.current) return
    finishedRef.current = true
    if (save) {
      let finalValue = localValue.trim()
      if (type === "time") finalValue = normalizeTime(finalValue)
      if (type === "duration") finalValue = formatDurationInput(finalValue)
      if (finalValue !== (value || "")) onSave(finalValue)
    } else {
      setLocalValue(value)
    }
    setEditing(false)
  }

  const alignCls = align === "center" ? "text-center justify-center" : "text-left justify-start"
  const borderStyle = accent ? { borderColor: `${accent}66` } : undefined

  if (!editing && variant === "plain") {
    const displayValue = type === "duration" ? formatDurationInput(value) : value
    return (
      <button
        type="button"
        onClick={startEditing}
        disabled={disabled}
        className={cn("w-full text-left rounded px-1.5 py-1 min-h-[28px] flex items-center gap-1.5 text-[#1f2937] active:bg-white/70 disabled:cursor-wait", className)}
      >
        {displayValue ? (
          <>
            {icon}
            <span className={cn("break-words min-w-0", multiline && "whitespace-pre-line", type === "duration" && "whitespace-nowrap")}>{displayValue}</span>
          </>
        ) : (
          <span className="italic flex items-center gap-1 opacity-70" style={accent ? { color: accent } : { color: "#9ca3af" }}>
            <Pencil className="h-3 w-3 shrink-0" />
            {placeholder}
          </span>
        )}
      </button>
    )
  }

  if (!editing) {
    const displayValue = type === "duration" ? formatDurationInput(value) : value
    return (
      <button
        type="button"
        onClick={startEditing}
        disabled={disabled}
        className={cn("w-full text-xs md:text-sm py-1.5 px-2 rounded border border-dashed border-gray-300 hover:bg-white/60 transition-all min-h-[34px] flex items-center gap-1 bg-white/40 text-[#2d3748] disabled:cursor-wait", alignCls)}
        style={borderStyle}
      >
        {displayValue ? (
          <span className="flex items-center gap-1 min-w-0">
            <span className={cn("break-words min-w-0", multiline && "whitespace-pre-line", type === "duration" && "whitespace-nowrap")}>{displayValue}</span>
            <Pencil className="h-3 w-3 opacity-40 shrink-0" />
          </span>
        ) : (
          <span className="text-gray-400 italic flex items-center gap-1">
            <Pencil className="h-3 w-3" />
            {placeholder}
          </span>
        )}
      </button>
    )
  }

  if (multiline) {
    return (
      <textarea
        value={localValue}
        rows={3}
        onChange={(e) => setLocalValue(e.target.value)}
        onBlur={() => finish(true)}
        onKeyDown={(e) => {
          if (e.key === "Escape") finish(false)
        }}
        placeholder={placeholder}
        className="w-full text-xs md:text-sm py-1.5 px-2 rounded border border-gray-400 bg-white outline-none focus:ring-1 focus:ring-blue-400 text-gray-800 resize-y [field-sizing:content] min-h-[4.5rem]"
        autoFocus
      />
    )
  }

  const input = (
    <input
      type="text"
      inputMode={type ? "numeric" : undefined}
      value={localValue}
      onChange={(e) => {
        const raw = e.target.value
        setLocalValue(type === "time" ? formatTimeInput(raw) : type === "duration" ? durationDigits(raw) : raw)
      }}
      onFocus={(e) => type && e.currentTarget.select()}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur()
        if (e.key === "Escape") finish(false)
      }}
      placeholder={type === "duration" ? "0" : placeholder}
      className={cn(
        "w-full text-xs md:text-sm py-1.5 px-2 rounded border border-gray-400 bg-white outline-none focus:ring-1 focus:ring-blue-400 text-gray-800",
        align === "center" ? "text-center" : "text-left",
        type === "duration" && (variant === "plain" ? "pr-8 px-1.5" : "pr-9"),
        variant === "plain" && "px-1.5 py-1",
      )}
      autoFocus
    />
  )

  if (type !== "duration") return input

  // "min" fica fixo ao lado; a pessoa digita só o número.
  return (
    <div className="relative w-full">
      {input}
      <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-xs md:text-sm text-gray-500">min</span>
    </div>
  )
}
