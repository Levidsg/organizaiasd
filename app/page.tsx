"use client"

import { Suspense } from "react"
import { AppShell } from "@/components/app-shell"
import { AgendaView } from "@/components/agenda-view"

export default function AgendaPage() {
  return (
    <AppShell>
      {/* AgendaView lê ?evento= da URL (useSearchParams precisa de Suspense) */}
      <Suspense>
        <AgendaView />
      </Suspense>
    </AppShell>
  )
}
