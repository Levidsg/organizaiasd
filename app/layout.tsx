import type React from "react"
import type { Metadata, Viewport } from "next"
import { Inter } from "next/font/google"
import { Toaster } from "@/components/ui/sonner"
import { RealtimeSync } from "@/components/realtime-sync"
import { ComissaoNotifier } from "@/components/comissao-notifier"
import { SplashScreen, splashScript } from "@/components/splash-screen"

import "./globals.css"

const inter = Inter({ subsets: ["latin"], display: "swap" })

export const metadata: Metadata = {
  title: "OrganizaIASD",
  description: "Sistema de agenda e programação de cultos da igreja",
}

export const viewport: Viewport = {
  themeColor: "#1f4f8f",
  viewportFit: "cover",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: splashScript }} />
      </head>
      <body className={`${inter.className} antialiased`}>
        <SplashScreen />
        {children}
        <RealtimeSync />
        <ComissaoNotifier />
        <Toaster />
      </body>
    </html>
  )
}
