"use client"

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react"
import { flushSync } from "react-dom"

/** Tempo segurando a alça (toque) até a linha se soltar. */
const HOLD_MS = 180
/** Mexer o dedo mais que isto antes de soltar a linha é rolagem da página, não arrasto. */
const TOUCH_SLOP = 8
const MOUSE_SLOP = 4
/** Faixas no topo e na base da tela em que a página rola sozinha durante o arrasto. */
const EDGE_TOP = 110
const EDGE_BOTTOM = 150
const MAX_SCROLL_SPEED = 12
const SETTLE_MS = 160

type Kind = "row" | "block"

interface Drag {
  kind: Kind
  from: number
  to: number
  /** Elementos de cada grupo que se move junto (uma linha, ou um bloco inteiro). */
  groups: HTMLElement[][]
  tops: number[]
  heights: number[]
  startY: number
  startScroll: number
  y: number
  frame: number
  dropping: boolean
}

/**
 * Reordenar linhas segurando uma alça. As linhas precisam ser filhas diretas do
 * container, com `data-row`. A posição é aplicada direto no DOM para não
 * renderizar a lista inteira a cada movimento do dedo.
 *
 * `handleProps(i)` arrasta a linha i. Com `blocks`, `blockHandleProps(g)` arrasta o
 * grupo g inteiro (`blocks.groups[g]` = índices das linhas dele).
 */
export function useRowDrag(
  ids: string[],
  onReorder: (from: number, to: number) => void,
  blocks?: { groups: number[][]; onReorder: (from: number, to: number) => void },
) {
  const containerRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<Drag | null>(null)
  const cleanupRef = useRef<(() => void) | null>(null)
  const onReorderRef = useRef({ row: onReorder, block: blocks?.onReorder })
  onReorderRef.current = { row: onReorder, block: blocks?.onReorder }
  const [activeIds, setActiveIds] = useState<string[]>([])

  const cancel = useCallback(() => {
    cleanupRef.current?.()
    cleanupRef.current = null
    const drag = dragRef.current
    dragRef.current = null
    if (drag) {
      cancelAnimationFrame(drag.frame)
      for (const row of drag.groups.flat()) row.style.transform = row.style.transition = ""
    }
    setActiveIds([])
  }, [])

  // A lista mudou no meio do arrasto (outra pessoa adicionou/excluiu/moveu): desiste.
  const idsKey = ids.join("|")
  useEffect(() => cancel, [idsKey, cancel])

  // Com a linha solta, o dedo move a linha e não a página. Precisa ser não-passivo
  // e já estar registrado antes do toque começar.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const block = (e: TouchEvent) => {
      if (dragRef.current && e.cancelable) e.preventDefault()
    }
    el.addEventListener("touchmove", block, { passive: false })
    return () => el.removeEventListener("touchmove", block)
  }, [])

  function lift(kind: Kind, index: number, y: number) {
    const container = containerRef.current
    if (!container) return
    // Fecha o teclado e salva o campo que estiver sendo editado.
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()

    const rows = [...container.querySelectorAll<HTMLElement>(":scope > [data-row]")]
    const indexes = kind === "block" ? (blocks?.groups ?? []) : rows.map((_, i) => [i])
    const groups = indexes.map((group) => group.map((i) => rows[i]))
    const drag: Drag = {
      kind,
      from: index,
      to: index,
      groups,
      tops: groups.map((g) => g[0].offsetTop),
      heights: groups.map((g) => g.reduce((sum, row) => sum + row.offsetHeight, 0)),
      startY: y,
      startScroll: window.scrollY,
      y,
      frame: 0,
      dropping: false,
    }
    dragRef.current = drag
    groups.forEach((group, i) => {
      if (i !== index) for (const row of group) row.style.transition = `transform ${SETTLE_MS}ms ease`
    })
    setActiveIds(indexes[index].map((i) => ids[i]))
    navigator.vibrate?.(12)

    const tick = () => {
      if (dragRef.current !== drag || drag.dropping) return
      const fromBottom = window.innerHeight - drag.y
      if (drag.y < EDGE_TOP) window.scrollBy(0, -MAX_SCROLL_SPEED * Math.min(1, (EDGE_TOP - drag.y) / 60))
      else if (fromBottom < EDGE_BOTTOM) window.scrollBy(0, MAX_SCROLL_SPEED * Math.min(1, (EDGE_BOTTOM - fromBottom) / 60))
      place(drag)
      drag.frame = requestAnimationFrame(tick)
    }
    drag.frame = requestAnimationFrame(tick)
  }

  function place(drag: Drag) {
    const { from, groups, tops, heights } = drag
    const last = groups.length - 1
    // Não sai da própria seção.
    const min = tops[0] - tops[from] - 10
    const max = tops[last] + heights[last] - heights[from] - tops[from] + 10
    const dy = Math.max(min, Math.min(max, drag.y - drag.startY + window.scrollY - drag.startScroll))

    // Troca de lugar quando a borda da linha passa do meio da vizinha.
    const top = tops[from] + dy
    const bottom = top + heights[from]
    let to = from
    while (to < last && bottom > tops[to + 1] + heights[to + 1] / 2) to++
    while (to > 0 && top < tops[to - 1] + heights[to - 1] / 2) to--
    drag.to = to

    groups.forEach((group, i) => {
      let transform = ""
      if (i === from) transform = `translateY(${dy}px)${group.length === 1 ? " scale(1.02)" : ""}`
      else if (i > from && i <= to) transform = `translateY(${-heights[from]}px)`
      else if (i < from && i >= to) transform = `translateY(${heights[from]}px)`
      for (const row of group) row.style.transform = transform
    })
  }

  function drop() {
    const drag = dragRef.current
    if (!drag || drag.dropping) return
    drag.dropping = true
    cancelAnimationFrame(drag.frame)
    const { kind, from, to, groups, tops, heights } = drag
    // Encaixa a linha no lugar e só então troca a ordem de verdade.
    const target = to > from ? tops[to] + heights[to] - heights[from] : tops[to]
    for (const row of groups[from]) {
      row.style.transition = `transform ${SETTLE_MS}ms ease`
      row.style.transform = `translateY(${target - tops[from]}px)`
    }
    setTimeout(() => {
      if (dragRef.current !== drag) return
      flushSync(() => {
        if (to !== from) onReorderRef.current[kind]?.(from, to)
        cancel()
      })
    }, SETTLE_MS)
  }

  function propsFor(kind: Kind, index: number, count: number) {
    return {
      onPointerDown: (e: ReactPointerEvent) => {
        if (e.button !== 0 || !e.isPrimary || dragRef.current) return
        cleanupRef.current?.()
        const { pointerId, clientX, clientY } = e
        const touch = e.pointerType !== "mouse"
        const slop = touch ? TOUCH_SLOP : MOUSE_SLOP
        if (!touch) e.preventDefault()

        const timer = touch ? setTimeout(() => lift(kind, index, clientY), HOLD_MS) : undefined
        const move = (ev: PointerEvent) => {
          if (ev.pointerId !== pointerId) return
          if (dragRef.current) {
            dragRef.current.y = ev.clientY
            return
          }
          if (Math.hypot(ev.clientX - clientX, ev.clientY - clientY) < slop) return
          if (touch) stop()
          else lift(kind, index, ev.clientY)
        }
        const end = (ev: PointerEvent) => {
          if (ev.pointerId !== pointerId) return
          stop()
          if (ev.type === "pointercancel") cancel()
          else drop()
        }
        const stop = () => {
          clearTimeout(timer)
          window.removeEventListener("pointermove", move)
          window.removeEventListener("pointerup", end)
          window.removeEventListener("pointercancel", end)
          cleanupRef.current = null
        }
        window.addEventListener("pointermove", move)
        window.addEventListener("pointerup", end)
        window.addEventListener("pointercancel", end)
        cleanupRef.current = stop
      },
      // Segurar o dedo não deve abrir o menu do navegador.
      onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
      // Teclado: setas movem a linha.
      onKeyDown: (e: KeyboardEvent) => {
        const to = e.key === "ArrowUp" ? index - 1 : e.key === "ArrowDown" ? index + 1 : -1
        if (to < 0 || to >= count) return
        e.preventDefault()
        const handle = e.currentTarget as HTMLElement
        onReorderRef.current[kind]?.(index, to)
        requestAnimationFrame(() => handle.focus())
      },
    }
  }

  return {
    containerRef,
    activeIds,
    handleProps: (index: number) => propsFor("row", index, ids.length),
    blockHandleProps: (group: number) => propsFor("block", group, blocks?.groups.length ?? 0),
  }
}
