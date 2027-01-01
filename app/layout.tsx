import type React from "react"
import type { Metadata, Viewport } from "next"
import { Inter, Source_Serif_4 } from "next/font/google"
import { Toaster } from "@/components/ui/sonner"
import { RealtimeSync } from "@/components/realtime-sync"
import { ComissaoNotifier } from "@/components/comissao-notifier"
import { InstallPrompt } from "@/components/install-prompt"
import { SplashScreen, splashScript } from "@/components/splash-screen"

import "./globals.css"

const inter = Inter({ subsets: ["latin"], display: "swap" })
/** Letra de boletim impresso: títulos, nome do culto e número do dia. */
const serif = Source_Serif_4({ subsets: ["latin"], display: "swap", variable: "--font-serif" })

export const metadata: Metadata = {
  title: "OrganizaIASD",
  description: "Sistema de agenda e programação de cultos da igreja",
  applicationName: "OrganizaIASD",
  appleWebApp: { capable: true, title: "OrganizaIASD", statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "16x16 32x32 48x48" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
  // iOS antigo ainda lê esta tag para abrir em tela cheia pela Tela de Início.
  other: { "apple-mobile-web-app-capable": "yes" },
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
    <html lang="pt-BR" className={serif.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: splashScript }} />
      </head>
      <body className={`${inter.className} antialiased`}>
        <SplashScreen />
        {children}
        <RealtimeSync />
        <ComissaoNotifier />
        <InstallPrompt />
        <Toaster />
      </body>
    </html>
  )
}
