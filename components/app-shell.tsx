"use client"

import React from "react"

import { AppSidebar, MobileNav } from "@/components/app-sidebar"

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen bg-background">
      <AppSidebar />
      <main className="flex-1 pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0 overflow-x-hidden">
        {children}
      </main>
      <MobileNav />
    </div>
  )
}
