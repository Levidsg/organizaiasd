import { Church } from "lucide-react"

const WORD = "OrganizaIASD"

/**
 * Animação de abertura — só CSS, sem JavaScript nem bibliotecas.
 * Renderizada no HTML do servidor, aparece antes mesmo do app carregar.
 * Mostrada uma vez por sessão (ver script em app/layout.tsx) e
 * desativada para quem prefere menos movimento.
 */
export function SplashScreen() {
  return (
    <div className="splash" aria-hidden="true">
      <div className="splash-inner">
        <div className="splash-logo">
          <Church className="h-9 w-9" strokeWidth={2.2} />
        </div>
        <div className="splash-word">
          {WORD.split("").map((ch, i) => (
            <span key={i} style={{ "--i": i } as React.CSSProperties}>
              {ch}
            </span>
          ))}
        </div>
        <div className="splash-line" />
        <p className="splash-sub">Agenda · Programa · Departamentos</p>
      </div>
    </div>
  )
}

/** Roda antes da pintura: se a abertura já foi vista nesta sessão, esconde-a. */
export const splashScript = `try{var k="splash-seen";if(sessionStorage.getItem(k)){document.documentElement.classList.add(k)}else{sessionStorage.setItem(k,"1")}}catch(e){}`
