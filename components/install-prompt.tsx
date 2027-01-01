"use client"

import { useEffect, useState } from "react"
import { Bell, Ellipsis, EllipsisVertical, Share, SquarePlus, TextAlignStart, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { isIOS, isStandalone } from "@/lib/push-client"

/**
 * Convite para adicionar o site à tela inicial do celular.
 * - Android (Chrome, Edge, Samsung): botão "Instalar" com o pedido nativo do navegador.
 * - Android sem o pedido nativo: instruções pelo menu ⋮.
 * - iPhone/iPad: a Apple não deixa um site abrir esse pedido; mostramos o passo a passo.
 *   No iPhone isso é obrigatório para receber notificações.
 * Aparece na primeira visita (depois da abertura) e volta após 14 dias se dispensado.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>
}

type Platform = "ios" | "android"

const DISMISS_KEY = "install-prompt-dismissed-at"
const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000
const SHOW_DELAY_MS = 2600 // depois da animação de abertura

function recentlyDismissed() {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) || 0)
    return Date.now() - at < SNOOZE_MS
  } catch {
    return false
  }
}

export function InstallPrompt() {
  const [platform, setPlatform] = useState<Platform | null>(null)
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (isStandalone()) return

    const onBeforeInstall = (e: Event) => {
      // Guarda o pedido nativo para disparar no nosso botão.
      e.preventDefault()
      setDeferred(e as BeforeInstallPromptEvent)
    }
    const onInstalled = () => {
      setOpen(false)
      setDeferred(null)
      toast.success("App instalado! Abra pelo ícone na tela inicial.")
    }
    window.addEventListener("beforeinstallprompt", onBeforeInstall)
    window.addEventListener("appinstalled", onInstalled)

    const ios = isIOS()
    const android = /Android/i.test(navigator.userAgent)
    let timer: ReturnType<typeof setTimeout> | undefined
    if ((ios || android) && !recentlyDismissed()) {
      setPlatform(ios ? "ios" : "android")
      timer = setTimeout(() => setOpen(true), SHOW_DELAY_MS)
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall)
      window.removeEventListener("appinstalled", onInstalled)
      if (timer) clearTimeout(timer)
    }
  }, [])

  function dismiss() {
    setOpen(false)
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()))
    } catch {}
  }

  async function install() {
    if (!deferred) return
    await deferred.prompt()
    const { outcome } = await deferred.userChoice
    setDeferred(null)
    if (outcome === "accepted") setOpen(false)
  }

  if (!open || !platform) return null

  return (
    <div
      role="dialog"
      aria-label="Adicionar à tela inicial"
      className="fixed inset-x-0 top-0 z-[60] px-3 pt-[max(0.75rem,env(safe-area-inset-top))] animate-in slide-in-from-top-4 fade-in duration-300"
    >
      <div className="mx-auto max-w-md rounded-2xl border border-border bg-card/95 backdrop-blur shadow-xl p-4">
        <div className="flex items-start gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/icon-192.png" alt="" width={44} height={44} className="rounded-xl shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-sm text-foreground">Adicione o OrganizaIASD à tela inicial</p>
            <p className="text-xs text-muted-foreground mt-0.5 flex items-start gap-1">
              <Bell className="h-3.5 w-3.5 shrink-0 mt-px" />
              {platform === "ios"
                ? "No iPhone, as notificações de comissão só funcionam com o app na Tela de Início."
                : "Abre como app, direto do ícone, em tela cheia."}
            </p>
          </div>
          <button type="button" onClick={dismiss} className="p-1 -m-1 rounded-md text-muted-foreground hover:text-foreground" aria-label="Fechar">
            <X className="h-4 w-4" />
          </button>
        </div>

        {platform === "ios" && (
          <ol className="mt-3 space-y-2 text-sm text-foreground">
            <li className="flex items-center gap-2">
              <Step n={1} />
              <span>
                No Safari, toque em <Share className="inline h-4 w-4 -mt-1 text-primary" aria-label="Compartilhar" /> <b>Compartilhar</b>
                <span className="block text-xs text-muted-foreground">
                  Não aparece? Toque antes em <TextAlignStart className="inline h-3.5 w-3.5" aria-label="menu" />, ao lado do endereço, ou em{" "}
                  <Ellipsis className="inline h-3.5 w-3.5" aria-label="mais" />
                </span>
              </span>
            </li>
            <li className="flex items-center gap-2">
              <Step n={2} />
              <span>
                Escolha <SquarePlus className="inline h-4 w-4 -mt-1 text-primary" aria-hidden /> <b>Adicionar à Tela de Início</b>
                <span className="block text-xs text-muted-foreground">Se não aparecer, toque em Ver Mais ou role a lista</span>
              </span>
            </li>
            <li className="flex items-center gap-2">
              <Step n={3} />
              <span>Abra pelo ícone e toque em <b>Ativar</b> nas notificações</span>
            </li>
          </ol>
        )}

        {platform === "android" && !deferred && (
          <p className="mt-3 text-sm text-foreground">
            Abra o menu <EllipsisVertical className="inline h-4 w-4 -mt-0.5 text-primary" aria-label="menu" /> do navegador e toque em{" "}
            <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.
          </p>
        )}

        <div className="mt-3 flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={dismiss}>
            Agora não
          </Button>
          {platform === "android" && deferred && (
            <Button size="sm" onClick={install}>
              Instalar
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}

function Step({ n }: { n: number }) {
  return (
    <span className="grid place-items-center h-5 w-5 shrink-0 rounded-full bg-primary text-primary-foreground text-[11px] font-bold">{n}</span>
  )
}
